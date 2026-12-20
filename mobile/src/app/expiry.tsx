import { router } from "expo-router";
import { CalendarClock, PackageMinus, Tag } from "lucide-react-native";
import { Alert, StyleSheet, View } from "react-native";

import { AppText, Button, Card, EmptyState, ExpiryPill, ListRow, ProductVisual, Screen } from "@/components";
import { useExpiryAlerts } from "@/data/expiry";
import { useTranslation } from "@/i18n";
import { refreshExpiryReminder } from "@/lib/expiryReminder";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

/** À écouler vite : produits périmés ou qui périment dans 7 jours, avec promo ou perte en un geste. */
export default function ExpiryScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const alerts = useExpiryAlerts(shopId);
  const reminder = useSettings((s) => s.expiryReminder);
  const atRisk = alerts.reduce((s, a) => s + a.value, 0);

  const toggleReminder = async (on: boolean) => {
    useSettings.getState().setExpiryReminder(on);
    const result = await refreshExpiryReminder(on);
    if (on && result === "enabled") haptic.success();
    if (on && result === "denied") {
      useSettings.getState().setExpiryReminder(false);
      Alert.alert(t("expiry.reminder"), t("staff.reminder_denied"));
    }
  };

  return (
    <Screen title={t("expiry.title")} back speech={t("expiry.speech")}>
      {alerts.length === 0 ? (
        <EmptyState icon={CalendarClock} title={t("expiry.empty_title")} text={t("expiry.empty_text")} />
      ) : (
        <>
          <Card tone="primary" testID="expiry-summary" style={{ gap: 4 }}>
            <AppText variant="h2" color="onPrimary">{t("expiry.summary", { count: alerts.length })}</AppText>
            {atRisk > 0 ? (
              <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.9 }}>{t("expiry.at_risk", { amount: formatAmount(atRisk) })}</AppText>
            ) : null}
          </Card>

          {alerts.map((a) => (
            <Card key={a.product.id} testID={`expiry-${a.product.id}`} style={{ gap: 12 }}>
              <View style={styles.row}>
                <View style={[styles.thumb, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <ProductVisual name={a.product.name} photo={a.product.localPhotoUri} size={48} />
                </View>
                <View style={{ flex: 1, gap: 4, alignItems: "flex-start" }}>
                  <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }} numberOfLines={2}>{a.product.name}</AppText>
                  <ExpiryPill daysLeft={a.daysLeft} date={a.lots[0]!.expiresOn} status={a.lots[0]!.status} />
                </View>
              </View>
              <AppText variant="bodySm" color="textSecondary">
                {t("expiry.qty_line", { count: a.qty })}
                {a.value > 0 ? ` · ${t("expiry.value", { amount: formatAmount(a.value) })}` : ""}
              </AppText>
              {a.lots.length > 1 ? (
                <AppText variant="caption" color="textSecondary">
                  {a.lots.map((l) => `${l.left} · ${formatDay(l.expiresOn)}`).join("   ")}
                </AppText>
              ) : null}
              {a.daysLeft < 0 ? (
                <>
                  <AppText variant="caption" color="danger">{t("expiry.expired_hint")}</AppText>
                  <Button
                    testID={`expiry-loss-${a.product.id}`}
                    variant="danger"
                    size="md"
                    icon={PackageMinus}
                    label={t("expiry.loss")}
                    onPress={() => router.push({ pathname: "/stock-moves/loss", params: { productId: a.product.id, qty: String(a.qty), reason: "expired" } })}
                  />
                </>
              ) : (
                <View style={styles.actions}>
                  <View style={{ flex: 1 }}>
                    <Button
                      testID={`expiry-promo-${a.product.id}`}
                      variant="soft"
                      size="md"
                      icon={Tag}
                      label={t("expiry.promo")}
                      onPress={() => router.push({ pathname: "/product/[id]", params: { id: a.product.id } })}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button
                      testID={`expiry-loss-${a.product.id}`}
                      variant="ghost"
                      size="md"
                      icon={PackageMinus}
                      label={t("expiry.loss_short")}
                      onPress={() => router.push({ pathname: "/stock-moves/loss", params: { productId: a.product.id, qty: String(a.qty), reason: "expired" } })}
                    />
                  </View>
                </View>
              )}
            </Card>
          ))}
        </>
      )}

      <Card style={{ paddingVertical: 4 }}>
        <ListRow testID="expiry-reminder" label={t("expiry.reminder")} toggle={{ value: reminder, onChange: (v) => void toggleReminder(v) }} last />
      </Card>
      <AppText variant="caption" color="textSecondary">{t("expiry.reminder_hint")}</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 48, height: 48, borderRadius: 16, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: 8 },
});
