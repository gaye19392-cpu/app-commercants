import { router, useFocusEffect } from "expo-router";
import { BellRing, Minus, PackageCheck, Plus, Share2, Truck } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Alert, Linking, Share, View } from "react-native";

import { AppText, BrandIcon, Button, Card, EmptyState, ListRow, Notice, ProductVisual, Screen, Tap } from "@/components";
import { useRestock } from "@/data/restock";
import { ALERT_DAYS, WINDOW_DAYS, groupBySupplier, restockCost, restockMessage, type RestockGroup, type RestockLine } from "@/domain/restock";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { RESTOCK_HOUR, refreshRestockReminder } from "@/lib/restockReminder";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

/** Numéro pour wa.me : chiffres seulement, indicatif du Sénégal ajouté aux numéros locaux. */
const waPhone = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 9 ? `221${digits}` : digits;
};

/**
 * Réassort : les produits à racheter (ventes des 14 derniers jours), groupés par fournisseur,
 * avec la quantité conseillée (modifiable) et un message prêt pour WhatsApp.
 */
export default function RestockScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const shop = useSession((s) => s.shop!);
  const { lines, suppliers } = useRestock(shop.id);
  const groups = groupBySupplier(lines, suppliers);
  // Quantités changées à l'écran (sinon : la quantité conseillée).
  const [qtys, setQtys] = useState<Record<string, number>>({});
  const reminder = useSettings((s) => s.restockReminder);
  useFocusEffect(useCallback(() => void refreshRestockReminder(), []));

  const setQty = (id: string, qty: number) => setQtys((q) => ({ ...q, [id]: Math.max(qty, 0) }));
  const total = restockCost(lines, qtys);

  const send = async (group: RestockGroup) => {
    const message = restockMessage(shop.name, group.supplier?.name ?? null, group.lines, qtys);
    haptic.tap();
    const phone = group.supplier?.phone;
    const url = phone ? `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(message)}` : `whatsapp://send?text=${encodeURIComponent(message)}`;
    try {
      await Linking.openURL(url);
    } catch {
      await Share.share({ message }).catch(() => undefined);
    }
  };

  const toggleReminder = async (on: boolean) => {
    useSettings.getState().setRestockReminder(on);
    const result = await refreshRestockReminder(on);
    if (on && result === "enabled") haptic.success();
    if (on && result === "denied") {
      useSettings.getState().setRestockReminder(false);
      Alert.alert(t("restock.reminder"), t("staff.reminder_denied"));
    }
  };

  return (
    <Screen title={t("restock.title")} back speech={t("restock.speech", { count: lines.length })}>
      {lines.length === 0 ? (
        <EmptyState icon={PackageCheck} title={t("restock.empty")} text={t("restock.empty_text", { days: ALERT_DAYS })} />
      ) : (
        <Card tone="primary" testID="restock-total" style={{ gap: 4 }}>
          <AppText variant="bodyMd" color="onPrimary">{t("restock.to_buy", { count: lines.length })}</AppText>
          <AppText variant="amountXl" color="onPrimary">{formatAmount(total)}</AppText>
          <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.85 }}>{t("restock.total_hint", { days: WINDOW_DAYS })}</AppText>
        </Card>
      )}

      {groups.map((group) => (
        <Card key={group.supplier?.id ?? "none"} testID={`restock-group-${group.supplier?.id ?? "none"}`} style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft }}>
              <Truck size={20} color={theme.colors.text} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyLg" numberOfLines={1} style={{ fontFamily: "Inter_700Bold" }}>
                {group.supplier?.name ?? t("restock.no_supplier")}
              </AppText>
              <AppText variant="bodySm" color="textSecondary">
                {t("restock.group_cost", { count: group.lines.length, amount: formatAmount(restockCost(group.lines, qtys)) })}
              </AppText>
            </View>
          </View>
          {group.lines.map((line) => (
            <RestockRow key={line.productId} line={line} qty={qtys[line.productId] ?? line.qty} onQty={(q) => setQty(line.productId, q)} />
          ))}
          {group.supplier ? null : <Notice>{t("restock.no_supplier_hint")}</Notice>}
          <Button
            testID={`restock-send-${group.supplier?.id ?? "none"}`}
            variant={group.supplier?.phone ? "primary" : "secondary"}
            size="md"
            icon={group.supplier?.phone ? undefined : Share2}
            leading={group.supplier?.phone ? <BrandIcon brand="whatsapp" size={20} /> : undefined}
            label={group.supplier?.phone ? t("restock.send_to", { name: group.supplier.name }) : t("restock.share")}
            onPress={() => void send(group)}
          />
        </Card>
      ))}

      <Card style={{ paddingVertical: 2 }}>
        <ListRow
          testID="restock-reminder"
          icon={BellRing}
          label={t("restock.reminder_label", { hour: RESTOCK_HOUR })}
          toggle={{ value: reminder, onChange: (v) => void toggleReminder(v) }}
          last
        />
      </Card>
      <AppText variant="caption" color="textSecondary" style={{ paddingHorizontal: 4, marginTop: -6 }}>
        {t("restock.rule", { window: WINDOW_DAYS, alert: ALERT_DAYS })}
      </AppText>
    </Screen>
  );
}

function RestockRow({ line, qty, onQty }: { line: RestockLine; qty: number; onQty: (q: number) => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const urgent = line.stock <= 0 || (line.daysLeft !== null && line.daysLeft <= 2);
  const status =
    line.stock <= 0
      ? t("restock.out")
      : line.daysLeft !== null
        ? t("restock.days_left", { count: line.daysLeft })
        : t("restock.low", { count: line.stock });
  return (
    <View testID={`restock-line-${line.productId}`} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={line.name}
        onPress={() => router.push({ pathname: "/product/[id]", params: { id: line.productId } })}
        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 10 }}
      >
        <View style={{ width: 40, height: 40, borderRadius: 12, overflow: "hidden" }}>
          <ProductVisual name={line.name} size={40} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" numberOfLines={1} style={{ fontFamily: "Inter_600SemiBold" }}>{line.name}</AppText>
          <AppText variant="caption" color={urgent ? "danger" : "textSecondary"} numberOfLines={2}>
            {status} · {t("restock.sold", { count: line.sold })}
          </AppText>
        </View>
      </Tap>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: theme.colors.surfaceMuted, borderRadius: 22, padding: 3 }}>
        <StepButton icon={Minus} label={t("restock.less")} disabled={qty <= 0} onPress={() => onQty(qty - 1)} />
        <AppText variant="bodyMd" align="center" style={{ minWidth: 30, fontFamily: "Inter_700Bold" }} testID={`restock-qty-${line.productId}`}>
          {qty}
        </AppText>
        <StepButton icon={Plus} label={t("restock.more")} disabled={false} onPress={() => onQty(qty + 1)} />
      </View>
    </View>
  );
}

function StepButton({ icon: Icon, label, disabled, onPress }: { icon: typeof Plus; label: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface, opacity: disabled ? 0.4 : 1 }}
    >
      <Icon size={18} color={theme.colors.text} />
    </Tap>
  );
}
