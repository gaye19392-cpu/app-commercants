import { router, useLocalSearchParams } from "expo-router";
import { BellRing, ChevronRight, Crown, HandCoins, MessageSquareText, Plus, ShoppingBag, Undo2, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { AppText, Avatar, BrandIcon, Button, Card, CustomerLimitCard, ListRow, LoyaltyCardView, Notice, ProgressBar, Screen, Tap } from "@/components";
import { useLoyaltyCard } from "@/data/loyalty";
import { customerCredit, logWhatsAppReminder, requestSmsReminder, setPromoConsent, setSmsConsent } from "@/data/debts";
import { useCustomerCard, type HistoryItem } from "@/data/debtsQueries";
import { reminderMessage } from "@/domain/debtReminders";
import { whatsappLink } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay, formatPhone } from "@/lib/format";
import { isPremium } from "@/domain/subscription";
import { useRole } from "@/store/role";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useSubscription } from "@/store/subscription";
import { useTheme, type Colors } from "@/theme";

/** Icône de chaque ligne d'historique : vente à crédit, paiement, paiement annulé, rappel. */
const HISTORY_LOOK: Record<HistoryItem["kind"], { icon: LucideIcon; bg: keyof Colors; fg: keyof Colors }> = {
  credit: { icon: ShoppingBag, bg: "surfaceMuted", fg: "text" },
  payment: { icon: HandCoins, bg: "primarySoft", fg: "primary" },
  payment_cancelled: { icon: Undo2, bg: "surfaceMuted", fg: "textSecondary" },
  reminder: { icon: BellRing, bg: "surfaceMuted", fg: "textSecondary" },
};

/** Écran 15 · Fiche client : reste à payer, paiement, rappels, historique. */
export default function CustomerScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const shop = useSession((s) => s.shop!);
  const card = useCustomerCard(id);
  // Carte de fidélité du client (si la boutique en a une).
  const loyalty = useLoyaltyCard(id);
  const [smsRequested, setSmsRequested] = useState(false);
  const premium = useSubscription((st) => isPremium(st.sub));
  const role = useRole();
  // Même message que l'écran « Rappels de dettes » (ton, langue, numéro pour payer).
  const tone = useSettings((s) => s.debtTone);
  const lang = useSettings((s) => s.debtLang);
  const payNumber = useSettings((s) => s.debtPayNumber);
  const c = card.customer;
  if (!c) return <Screen title="" back>{null}</Screen>;

  const pct = card.initial > 0 ? card.paid / card.initial : 0;
  const credit = { ...customerCredit(c.id), limit: c.creditLimit, owed: card.remaining };
  const canRemind = card.remaining > 0 && card.mainDebtId;

  const whatsapp = async () => {
    if (!c.phone || !card.mainDebtId) return;
    const late = credit.daysLate > 0;
    const text = reminderMessage({
      name: c.name,
      shop: shop.name,
      remaining: card.remaining,
      dueDate: late ? card.lateSince : null,
      daysLate: credit.daysLate,
      kind: late ? "late" : "soon",
      payNumber: payNumber?.trim() || null,
      tone,
      lang,
    });
    await Linking.openURL(whatsappLink(c.phone, text));
    logWhatsAppReminder(shop.id, card.mainDebtId);
  };

  const historyLabel = (h: HistoryItem) => {
    const amount = h.amount !== null ? formatAmount(h.amount) : "";
    if (h.kind === "reminder") return t(h.detail === "sms" ? "customer.h_reminder_sms" : "customer.h_reminder_whatsapp");
    return t(`customer.h_${h.kind}`, { amount });
  };

  return (
    <Screen
      title={c.name}
      back
      speech={t("customer.speech", { name: c.name, remaining: formatAmount(card.remaining) })}
      footer={
        <Button
          testID="customer-payment"
          icon={HandCoins}
          label={t("customer.payment")}
          disabled={card.remaining <= 0}
          onPress={() => router.push({ pathname: "/debt/payment", params: { customerId: c.id } })}
        />
      }
    >
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={c.name} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{c.name}</AppText>
          {c.phone ? <AppText variant="bodySm" color="textSecondary">{formatPhone(c.phone)}</AppText> : null}
          {card.status === "late" && card.lateSince ? (
            <AppText variant="bodySm" color="danger">! {t("customer.late_since", { date: formatDay(card.lateSince) })}</AppText>
          ) : null}
        </View>
      </Card>

      {loyalty ? <LoyaltyCardView program={loyalty.program} card={loyalty.card} /> : null}

      <Card tone="accentSoft" testID="customer-remaining">
        <AppText variant="bodyMd">{t("customer.remaining")}</AppText>
        <AppText variant="amountXl" testID="customer-remaining-amount">{formatAmount(card.remaining)}</AppText>
        <AppText variant="bodySm" color="textSecondary">{t("customer.on_total", { total: formatAmount(card.initial) })}</AppText>
        <View style={{ marginVertical: 8 }}>
          <ProgressBar value={pct} />
        </View>
        <AppText variant="caption" color="primary">
          {t("customer.paid_progress", { paid: formatAmount(card.paid), percent: Math.round(pct * 100) })}
        </AppText>
      </Card>

      <CustomerLimitCard
        customerId={c.id}
        name={c.name}
        credit={credit}
        canEdit={role !== "seller"}
      />

      {canRemind ? (
        <Button
          testID="customer-whatsapp"
          variant="soft"
          leading={<BrandIcon brand="whatsapp" size={26} />}
          label={t("customer.whatsapp")}
          disabled={!c.phone}
          onPress={() => void whatsapp()}
        />
      ) : null}
      {!c.phone ? <AppText variant="bodySm" color="textSecondary">{t("customer.no_phone")}</AppText> : null}

      {c.phone ? (
        <ListRow
          label={t("customer.sms_consent")}
          toggle={{ value: c.smsConsent, onChange: (v) => setSmsConsent(c.id, v) }}
        />
      ) : null}
      {c.phone && c.smsConsent ? <AppText variant="caption" color="textSecondary">{t("customer.sms_consent_hint")}</AppText> : null}
      {c.phone ? (
        <ListRow
          testID="customer-promo-consent"
          label={t("customer.promo_consent")}
          toggle={{ value: c.promoConsent, onChange: (v) => setPromoConsent(c.id, v) }}
        />
      ) : null}
      {c.phone && c.promoConsent ? <AppText variant="caption" color="textSecondary">{t("customer.promo_consent_hint")}</AppText> : null}
      {canRemind && c.phone && c.smsConsent ? (
        smsRequested ? (
          <Notice icon={MessageSquareText}>{t("customer.sms_requested")}</Notice>
        ) : (
          <Button
            testID="customer-sms"
            variant="ghost"
            size="md"
            icon={premium ? undefined : Crown}
            leading={premium ? <BrandIcon brand="sms" size={24} /> : undefined}
            label={premium ? t("customer.sms") : t("customer.sms_premium")}
            onPress={() => {
              if (!premium) return router.push("/subscription");
              requestSmsReminder(shop.id, card.mainDebtId!);
              haptic.success();
              setSmsRequested(true);
            }}
          />
        )
      ) : null}

      <AppText variant="h2">{t("customer.history")}</AppText>
      <Card style={{ paddingVertical: 4 }}>
        {card.history.map((h, i) => {
          const look = HISTORY_LOOK[h.kind];
          const Icon = look.icon;
          return (
            <Tap
              key={h.id}
              disabled={!h.saleId}
              accessibilityRole={h.saleId ? "button" : "text"}
              onPress={() => h.saleId && router.push({ pathname: "/receipt/[saleId]", params: { saleId: h.saleId } })}
              style={({ pressed }) => [
                styles.historyRow,
                { borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, borderTopColor: theme.colors.border, opacity: pressed ? 0.7 : 1 },
              ]}
            >
              <View style={[styles.historyIcon, { backgroundColor: theme.colors[look.bg] }]}>
                <Icon size={18} color={theme.colors[look.fg]} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText
                  variant="bodyMd"
                  color={h.kind === "payment" ? "primary" : h.kind === "payment_cancelled" ? "textSecondary" : "text"}
                  style={{ fontFamily: "Inter_600SemiBold", textDecorationLine: h.kind === "payment_cancelled" ? "line-through" : "none" }}
                >
                  {historyLabel(h)}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {formatDay(h.at)}
                  {h.kind === "payment" && h.detail ? ` · ${t(`payment.${h.detail}`)}` : ""}
                  {h.saleId ? ` · ${t("receipt.view")}` : ""}
                </AppText>
              </View>
              {h.saleId ? <ChevronRight size={18} color={theme.colors.textSecondary} /> : null}
            </Tap>
          );
        })}
      </Card>
      <Button
        variant="ghost"
        size="md"
        icon={Plus}
        label={t("customer.new_credit")}
        onPress={() => router.push({ pathname: "/debt/credit", params: { customerId: c.id } })}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  historyRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  historyIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
});
