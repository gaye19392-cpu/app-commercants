import { useFocusEffect } from "expo-router";
import { Check, CreditCard, Crown } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Linking, Platform, View } from "react-native";

import { api } from "@/api";
import { AppText, BrandIcon, Button, Card, ErrorText, Notice, Screen } from "@/components";
import { daysLeft, isPremium, yearlySaving } from "@/domain/subscription";
import { whatsappLink } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { config } from "@/lib/config";
import { formatAmount } from "@/lib/format";
import { openCheckout, usePaymentsConfig, usePaymentWatcher } from "@/lib/onlinePayment";
import { useSession } from "@/store/session";
import { useSubscription } from "@/store/subscription";
import { tokens, useTheme } from "@/theme";

const FREE = ["sales", "debts", "stock", "receipts", "shop", "community", "offline"] as const;

function Feature({ label, premium }: { label: string; premium?: boolean }) {
  const theme = useTheme();
  const Icon = premium ? Crown : Check;
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 4 }}>
      <Icon size={18} color={premium ? theme.colors.accentText : theme.colors.primary} />
      <AppText style={{ flex: 1 }}>{label}</AppText>
    </View>
  );
}

/** Mon abonnement : l'essentiel reste gratuit ; le premium ajoute SMS et multi-boutiques. */
export default function SubscriptionScreen() {
  const { t } = useTranslation();
  const { sub, refresh, startTrial } = useSubscription();
  const profile = useSession((s) => s.profile);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const onlineEnabled = usePaymentsConfig((c) => c.enabled);
  const [watching, setWatching] = useState<string | null>(null);
  usePaymentWatcher(watching, (p) => {
    setWatching(null);
    if (p.status === "completed") {
      haptic.success();
      void refresh();
    } else setError(t("subscription.payment_not_done"));
  });
  useFocusEffect(
    useCallback(() => {
      refresh().catch(() => setError(t("subscription.offline")));
      void usePaymentsConfig.getState().load();
    }, [refresh, t]),
  );
  const premium = isPremium(sub);

  const trial = async () => {
    setBusy(true);
    setError(null);
    try {
      await startTrial();
      haptic.success();
    } catch {
      setError(t("subscription.need_internet"));
    } finally {
      setBusy(false);
    }
  };

  const status = !sub
    ? null
    : premium
      ? sub.status === "trialing"
        ? t("subscription.trial_left", { count: daysLeft(sub.current_period_end) })
        : t("subscription.active_until", { date: new Date(sub.current_period_end!).toLocaleDateString("fr-SN") })
      : sub.status === "expired"
        ? t("subscription.expired")
        : t("subscription.free_plan");

  // Google Play et l'App Store interdisent de renvoyer vers un paiement extérieur pour un
  // service vendu dans l'application : bouton réservé aux APK distribués hors des stores.
  const outsideStores = config.externalPayment && Platform.OS === "android";
  const canPayOnline = outsideStores && onlineEnabled && sub;
  const canPayHere = outsideStores && !onlineEnabled && sub?.support_whatsapp;

  const payOnline = async (months: 1 | 12) => {
    setError(null);
    setBusy(true);
    try {
      const checkout = await api.subscriptionCheckout(months);
      setWatching(checkout.payment_id);
      await openCheckout(checkout.checkout_url);
    } catch {
      setError(t("market.payment_error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={t("subscription.title")} back subtitle={null} speech={status ?? t("subscription.title")}>
      <Card style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {premium ? <Crown size={22} color={tokens.color.light.primary} /> : null}
          <AppText variant="h2">{premium ? t("subscription.premium") : t("subscription.free")}</AppText>
        </View>
        {status ? <AppText color="textSecondary">{status}</AppText> : null}
      </Card>

      <Card>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold", marginBottom: 4 }}>{t("subscription.always_free")}</AppText>
        {FREE.map((f) => (
          <Feature key={f} label={t(`subscription.f_${f}`)} />
        ))}
      </Card>

      <Card>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold", marginBottom: 4 }}>{t("subscription.premium_adds")}</AppText>
        <Feature premium label={t("subscription.p_sms_reminders")} />
        <Feature premium label={t("subscription.p_multi_shop")} />
        <Feature premium label={t("subscription.p_staff")} />
        {sub && outsideStores ? (
          <AppText variant="bodySm" color="textSecondary" style={{ marginTop: 8 }}>
            {t("subscription.price", { month: formatAmount(sub.prices.month), year: formatAmount(sub.prices.year), saving: formatAmount(yearlySaving(sub.prices)) })}
          </AppText>
        ) : null}
      </Card>

      {sub?.trial_available ? (
        <Button testID="subscription-trial" icon={Crown} label={t("subscription.try", { count: sub.trial_days })} loading={busy} onPress={() => void trial()} />
      ) : null}
      {canPayOnline ? (
        <View style={{ gap: 8 }}>
          <Button testID="pay-month" icon={CreditCard} label={t("subscription.pay_month", { price: formatAmount(sub.prices.month) })} loading={busy} onPress={() => void payOnline(1)} />
          <Button variant="soft" label={t("subscription.pay_year", { price: formatAmount(sub.prices.year) })} onPress={() => void payOnline(12)} />
          <AppText variant="caption" color="textSecondary" align="center">{t("subscription.pay_methods")}</AppText>
        </View>
      ) : null}
      {watching ? <Notice>{t("subscription.payment_checking")}</Notice> : null}
      {canPayHere ? (
        <Button
          variant="soft"
          leading={<BrandIcon brand="whatsapp" size={26} />}
          label={t("subscription.pay")}
          onPress={() => void Linking.openURL(whatsappLink(sub!.support_whatsapp!, t("subscription.pay_message", { phone: profile?.phone ?? "" })))}
        />
      ) : null}
      {!premium && sub && Platform.OS !== "ios" && !sub.trial_available && !canPayHere && !canPayOnline ? <Notice>{t("subscription.pay_soon")}</Notice> : null}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
