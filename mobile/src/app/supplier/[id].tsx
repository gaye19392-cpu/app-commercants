import { router, useLocalSearchParams } from "expo-router";
import { HandCoins, Pencil, Phone, Plus, ShoppingCart, Undo2, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { AppText, Avatar, BrandIcon, Button, Card, ProgressBar, RoundIconButton, Screen, Tap } from "@/components";
import { cancelSupplierEntry, useSupplierCard } from "@/data/suppliers";
import { whatsappLink } from "@/domain/debts";
import type { SupplierHistoryItem } from "@/domain/suppliers";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay, formatPhone } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme, type Colors } from "@/theme";

const LOOK: Record<SupplierHistoryItem["kind"], { icon: LucideIcon; bg: keyof Colors; fg: keyof Colors }> = {
  purchase: { icon: ShoppingCart, bg: "surfaceMuted", fg: "text" },
  payment: { icon: HandCoins, bg: "primarySoft", fg: "primary" },
};

/** Fiche fournisseur : ce que je lui dois, acheter, payer, historique (annulable). */
export default function SupplierScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const shop = useSession((s) => s.shop!);
  const card = useSupplierCard(shop.id, id);
  const [selected, setSelected] = useState<string | null>(null);
  const s = card.supplier;
  if (!s) return <Screen title="" back>{null}</Screen>;

  const pct = card.purchased > 0 ? Math.min(card.paid / card.purchased, 1) : 0;
  const advance = card.owed < 0;

  const cancel = (h: SupplierHistoryItem) => {
    if (cancelSupplierEntry(h.kind, h.id)) haptic.success();
    setSelected(null);
  };

  return (
    <Screen
      title={s.name}
      back
      speech={t("suppliers.owe") + " " + formatAmount(Math.max(card.owed, 0))}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button
              testID="supplier-purchase"
              variant="secondary"
              icon={Plus}
              label={t("suppliers.purchase_short")}
              onPress={() => router.push({ pathname: "/supplier/purchase", params: { supplierId: s.id } })}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              testID="supplier-pay"
              icon={HandCoins}
              label={t("suppliers.pay")}
              onPress={() => router.push({ pathname: "/supplier/pay", params: { supplierId: s.id } })}
            />
          </View>
        </View>
      }
    >
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={s.name} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{s.name}</AppText>
          {s.phone ? <AppText variant="bodySm" color="textSecondary">{formatPhone(s.phone)}</AppText> : null}
          {s.notes ? <AppText variant="caption" color="textSecondary" numberOfLines={2}>{s.notes}</AppText> : null}
        </View>
        <RoundIconButton
          testID="supplier-edit"
          icon={Pencil}
          label={t("suppliers.edit")}
          onPress={() => router.push({ pathname: "/supplier/new", params: { id: s.id } })}
        />
      </Card>

      {s.phone ? (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button variant="soft" size="md" icon={Phone} label={t("suppliers.call")} onPress={() => void Linking.openURL(`tel:${s.phone}`)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              variant="soft"
              size="md"
              leading={<BrandIcon brand="whatsapp" size={22} />}
              label="WhatsApp"
              onPress={() => void Linking.openURL(whatsappLink(s.phone!, ""))}
            />
          </View>
        </View>
      ) : null}

      <Card tone={advance ? "primarySoft" : "accentSoft"} testID="supplier-owed">
        <AppText variant="bodyMd">{advance ? t("suppliers.advance_title") : t("suppliers.owe")}</AppText>
        <AppText variant="amountXl" testID="supplier-owed-amount">{formatAmount(Math.abs(card.owed))}</AppText>
        <AppText variant="bodySm" color="textSecondary">
          {t("suppliers.on_total", { purchased: formatAmount(card.purchased), paid: formatAmount(card.paid) })}
        </AppText>
        {card.purchased > 0 ? (
          <View style={{ marginTop: 10 }}>
            <ProgressBar value={pct} />
          </View>
        ) : null}
      </Card>

      <AppText variant="h2">{t("suppliers.history")}</AppText>
      {card.history.length === 0 ? (
        <AppText color="textSecondary">{t("suppliers.history_empty")}</AppText>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {card.history.map((h, i) => {
            const look = LOOK[h.kind];
            const Icon = h.cancelled ? Undo2 : look.icon;
            const open = selected === h.id && !h.cancelled;
            const details = [formatDay(h.at), h.kind === "payment" && h.method ? t(`payment.${h.method}`) : null, h.note, h.cancelled ? t("suppliers.cancelled") : null]
              .filter(Boolean)
              .join(" · ");
            return (
              <View key={h.id} style={{ borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }}>
                <Tap
                  testID={`supplier-h-${i}`}
                  disabled={h.cancelled}
                  accessibilityRole="button"
                  onPress={() => setSelected(open ? null : h.id)}
                  style={({ pressed }) => [styles.historyRow, { opacity: pressed ? 0.7 : 1 }]}
                >
                  <View style={[styles.historyIcon, { backgroundColor: theme.colors[h.cancelled ? "surfaceMuted" : look.bg] }]}>
                    <Icon size={18} color={theme.colors[h.cancelled ? "textSecondary" : look.fg]} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText
                      variant="bodyMd"
                      color={h.cancelled ? "textSecondary" : h.kind === "payment" ? "primary" : "text"}
                      style={{ fontFamily: "Inter_600SemiBold", textDecorationLine: h.cancelled ? "line-through" : "none" }}
                    >
                      {t(`suppliers.h_${h.kind}`, { amount: formatAmount(h.amount) })}
                    </AppText>
                    <AppText variant="caption" color="textSecondary" numberOfLines={2}>{details}</AppText>
                  </View>
                </Tap>
                {open ? (
                  <AppText variant="bodySm" color="textSecondary" style={{ paddingBottom: 8 }}>
                    {t(h.kind === "purchase" ? "suppliers.cancel_purchase" : "suppliers.cancel_payment")} ?
                  </AppText>
                ) : null}
                {open ? (
                  <View style={{ flexDirection: "row", gap: 8, paddingBottom: 12 }}>
                    <View style={{ flex: 1 }}>
                      <Button testID="supplier-h-keep" variant="secondary" size="md" label={t("suppliers.keep")} onPress={() => setSelected(null)} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Button
                        testID="supplier-h-cancel"
                        variant="danger"
                        size="md"
                        icon={Undo2}
                        label={t("common.cancel")}
                        onPress={() => cancel(h)}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  historyRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  historyIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
