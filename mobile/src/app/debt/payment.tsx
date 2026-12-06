import { router, useLocalSearchParams } from "expo-router";
import { CircleCheck } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable, View } from "react-native";

import { Animation, AppText, Button, Card, CustomerPicker, LOGO_ONLY, NumPad, PaymentIcon, Screen, UndoBanner } from "@/components";
import { cancelPayments, customerRemaining, recordPayment, type PaymentMethodPaid } from "@/data/debts";
import { useCustomerCard } from "@/data/debtsQueries";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const METHODS: PaymentMethodPaid[] = ["cash", "wave", "orange_money"];

/** Écran 16 · Paiement reçu (feuille « X a payé combien ? » puis « Dette soldée ! »). */
export default function PaymentScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const params = useLocalSearchParams<{ customerId?: string }>();
  const [customerId, setCustomerId] = useState<string | null>(params.customerId ?? null);
  const card = useCustomerCard(customerId ?? "");
  const [digits, setDigits] = useState("");
  const [method, setMethod] = useState<PaymentMethodPaid>("cash");
  const [done, setDone] = useState<{ ids: string[]; amount: number; remaining: number } | null>(null);
  const [undone, setUndone] = useState(false);
  const hide = useCallback(() => setUndone(true), []);

  if (!customerId || !card.customer) {
    return (
      <Screen title={t("payment_screen.title")} back speech={t("payment_screen.who")}>
        <AppText variant="h2">{t("payment_screen.who")}</AppText>
        <CustomerPicker shopId={shopId} onlyDebtors remainingOf={customerRemaining} onPick={(id) => setCustomerId(id)} />
      </Screen>
    );
  }

  const name = card.customer.name;
  const owed = done ? done.remaining + done.amount : card.remaining;
  const amount = Math.min(Number(digits || 0), owed);

  if (done) {
    const settled = done.remaining === 0;
    return (
      <Screen
        title={t(settled ? "payment_screen.settled" : "payment_screen.done_title")}
        back
        speech={settled ? t("payment_screen.settled_text", { name }) : t("payment_screen.partial_text", { name, amount: formatAmount(done.remaining) })}
        footer={<Button testID="payment-back" label={t("payment_screen.back")} onPress={() => router.dismissTo("/debts")} />}
      >
        {settled ? (
          <View style={{ alignItems: "center" }}>
            <Animation name="success" size={140} testID="anim-success" />
          </View>
        ) : null}
        <Card tone="primarySoft" testID="payment-done">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <CircleCheck size={24} color={theme.colors.primary} />
            <AppText variant="h1" color="primary">{t(settled ? "payment_screen.settled" : "payment_screen.done_title")}</AppText>
          </View>
          <AppText variant="bodyMd" style={{ marginTop: 8 }}>
            {settled ? t("payment_screen.settled_text", { name }) : t("payment_screen.partial_text", { name, amount: formatAmount(done.remaining) })}
          </AppText>
          <AppText variant="bodySm" color="textSecondary">
            {t("payment_screen.received", { amount: formatAmount(done.amount), method: method === "cash" ? t("payment.cash_lower") : t(`payment.${method}`) })}
          </AppText>
        </Card>
        <Card>
          {[
            [t("payment_screen.start"), card.initial],
            [t("payment_screen.total_paid"), card.paid],
            [t("payment_screen.left"), card.remaining],
          ].map(([label, value]) => (
            <View key={String(label)} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8 }}>
              <AppText>{label}</AppText>
              <AppText style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(Number(value))}</AppText>
            </View>
          ))}
        </Card>
        {!undone ? (
          <UndoBanner
            message={t("payment_screen.saved_local")}
            undoLabel={t("common.cancel")}
            onUndo={() => {
              cancelPayments(done.ids);
              setDone(null);
              setDigits("");
              setUndone(true);
            }}
            onHide={hide}
          />
        ) : (
          <AppText variant="bodySm" color="textSecondary">{t("payment_screen.saved_local")}</AppText>
        )}
      </Screen>
    );
  }

  const quick = [owed, 5000, 10000].filter((v, i) => i === 0 || v < owed);
  const save = () => {
    const result = recordPayment({ shopId, customerId, amount, method });
    haptic.success();
    setUndone(false);
    setDone({ ids: result.paymentIds, amount, remaining: result.remaining });
  };

  return (
    <Screen
      title={t("payment_screen.title")}
      back
      speech={t("payment_screen.speech")}
      footer={<Button testID="payment-save" label={t("payment_screen.save")} disabled={amount <= 0} onPress={save} />}
    >
      <Card tone="surfaceMuted">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{name}</AppText>
        <AppText variant="bodySm" color="textSecondary">{t("payment_screen.remaining", { amount: formatAmount(owed) })}</AppText>
      </Card>
      <AppText variant="h2">{t("payment_screen.heading", { name: name.split(" ")[0] })}</AppText>
      <AppText variant="amountXl" color="primary" testID="payment-amount">{formatAmount(amount)}</AppText>
      <View style={{ gap: 8 }}>
        {quick.map((v, i) => (
          <Button
            key={i}
            testID={i === 0 ? "pay-all" : `pay-${v}`}
            variant="soft"
            size="md"
            label={i === 0 ? t("payment_screen.pay_all", { amount: formatAmount(owed) }) : formatAmount(v)}
            onPress={() => setDigits(String(v))}
          />
        ))}
      </View>
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("payment_screen.method")}</AppText>
      {METHODS.map((m) => (
        <Pressable
          key={m}
          testID={`method-${m}`}
          accessibilityRole="radio"
          accessibilityState={{ selected: method === m }}
          accessibilityLabel={t(`payment.${m}`)}
          onPress={() => setMethod(m)}
          style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, borderRadius: theme.radius.md, backgroundColor: method === m ? theme.colors.primarySoft : theme.colors.surfaceMuted }}
        >
          <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 2, borderColor: theme.colors.primary, alignItems: "center", justifyContent: "center" }}>
            {method === m ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.primary }} /> : null}
          </View>
          {LOGO_ONLY.includes(m) ? (
            <PaymentIcon method={m} size={36} />
          ) : (
            <>
              <PaymentIcon method={m} size={28} />
              <AppText>{t(`payment.${m}`)}</AppText>
            </>
          )}
        </Pressable>
      ))}
    </Screen>
  );
}
