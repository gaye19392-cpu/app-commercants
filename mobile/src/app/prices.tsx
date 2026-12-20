import { router } from "expo-router";
import { ArrowRight, BadgeCheck } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { AppText, Card, MarginAlertCard, Screen, Tap } from "@/components";
import { dismissMarginAlert, useMarginAlerts, useSupplierNames } from "@/data/priceChanges";
import { updateProduct } from "@/data/products";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Prix d'achat qui changent : marges en baisse à corriger, puis les derniers changements. */
export default function PricesScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const { alerts, recent, names } = useMarginAlerts(shopId);
  const suppliers = useSupplierNames(shopId);
  const open = (id: string) => router.push({ pathname: "/product/[id]", params: { id } });

  const apply = (productId: string, price: number) => {
    updateProduct(productId, { sellPrice: price });
    haptic.success();
  };

  return (
    <Screen title={t("prices.title")} back speech={t("prices.speech")}>
      {alerts.length ? (
        <>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{t("prices.alerts_title", { count: alerts.length })}</AppText>
          <AppText variant="bodySm" color="textSecondary" style={{ marginTop: -6 }}>{t("prices.alerts_hint")}</AppText>
          {alerts.map((a) => (
            <MarginAlertCard
              key={a.product.id}
              alert={a}
              supplier={a.change.supplierId ? (suppliers.get(a.change.supplierId) ?? null) : null}
              onApply={(price) => apply(a.product.id, price)}
              onKeep={() => {
                haptic.tap();
                dismissMarginAlert(a.change.id);
              }}
              onOpen={() => open(a.product.id)}
            />
          ))}
        </>
      ) : (
        <Card testID="prices-ok" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
            <BadgeCheck size={22} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{t("prices.ok_title")}</AppText>
            <AppText variant="bodySm" color="textSecondary">{t("prices.ok_text")}</AppText>
          </View>
        </Card>
      )}

      <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold", marginTop: 4 }}>{t("prices.recent_title")}</AppText>
      {recent.length ? (
        <Card style={{ gap: 0, paddingVertical: 4 }}>
          {recent.slice(0, 30).map((c, i) => {
            const buyMoved = c.newBuy !== c.oldBuy;
            const from = buyMoved ? c.oldBuy : c.oldSell;
            const to = buyMoved ? c.newBuy : c.newSell;
            const tone = buyMoved ? (c.newBuy > c.oldBuy ? "danger" : "primary") : "text";
            return (
              <Tap
                key={c.id}
                testID={`price-row-${c.id}`}
                accessibilityRole="button"
                onPress={() => open(c.productId)}
                style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}
              >
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyMd" numberOfLines={1} style={{ fontFamily: "Inter_600SemiBold" }}>{names.get(c.productId) ?? "—"}</AppText>
                  <AppText variant="caption" color="textSecondary">
                    {formatDay(c.changedAt)} · {t(buyMoved ? "prices.buy" : "prices.sell")}
                    {c.supplierId && suppliers.get(c.supplierId) ? ` · ${suppliers.get(c.supplierId)}` : ""}
                  </AppText>
                </View>
                <AppText variant="bodySm" color="textSecondary">{formatAmount(from)}</AppText>
                <ArrowRight size={13} color={theme.colors.textSecondary} />
                <AppText variant="bodySm" color={tone} style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(to)}</AppText>
              </Tap>
            );
          })}
        </Card>
      ) : (
        <AppText variant="bodySm" color="textSecondary">{t("prices.recent_none")}</AppText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 12 },
});
