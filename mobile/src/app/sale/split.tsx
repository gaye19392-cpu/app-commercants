import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import {
  AppText,
  Button,
  Card,
  ChipGroup,
  CreditLimitNotice,
  CustomerCreditNotice,
  CustomerPicker,
  NewCustomerForm,
  NumPad,
  PaymentIcon,
  Screen,
} from "@/components";
import { customerCredit, customerRemaining, recordSplitSale } from "@/data/debts";
import { creditAllowed, customerCreditCheck } from "@/domain/customerCredit";
import { cartTotal, type CartLine } from "@/data/sales";
import { addDays, todayIso } from "@/domain/debts";
import { emptySplit, fillRest, SPLIT_METHODS, splitState, type SplitMethod } from "@/domain/split";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useLastSale } from "@/store/lastSale";
import { useCreditCheck, useRole } from "@/store/role";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Due = "1w" | "2w" | "1m" | "none";
const DUE_DAYS: Record<Due, number | null> = { "1w": 7, "2w": 14, "1m": 30, none: null };

function parseLines(raw?: string): CartLine[] {
  if (!raw) return [];
  try {
    const lines = JSON.parse(raw) as CartLine[];
    return Array.isArray(lines) ? lines.filter((l) => l && l.qty > 0) : [];
  } catch {
    return [];
  }
}

/**
 * Vente payée en plusieurs moyens : le commerçant tape la part de chaque moyen
 * (ex. 50 000 en espèces, 30 000 par Wave, 20 000 à crédit). S'il y a une part à crédit,
 * il choisit ensuite le client et la date de paiement.
 */
export default function SplitPaymentScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const params = useLocalSearchParams<{
    total?: string;
    lines?: string;
    discount?: string;
    loyalty?: string;
    customerId?: string;
    customerName?: string;
  }>();
  const lines = useMemo(() => parseLines(params.lines), [params.lines]);
  // Remise du panier ou récompense de fidélité (déjà contrôlées sur l'écran de vente).
  const loyaltyReward = params.loyalty === "1";
  const discount = lines.length || loyaltyReward ? Math.max(Number(params.discount ?? 0) || 0, 0) : 0;
  const typed = Number(params.total ?? 0);
  const total = (lines.length ? cartTotal(lines) : typed) - discount;

  const [amounts, setAmounts] = useState(emptySplit);
  const [active, setActive] = useState<SplitMethod>("cash");
  const [step, setStep] = useState<"amounts" | "customer">("amounts");
  // Client choisi sur l'écran de vente (carte de fidélité) : déjà connu pour la part à crédit.
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(
    params.customerId ? { id: params.customerId, name: params.customerName ?? "" } : null,
  );
  const [newForm, setNewForm] = useState(false);
  const [due, setDue] = useState<Due>("1w");
  const state = splitState(total, amounts);
  const credit = useCreditCheck(state.credit);
  // Plafond et retard du client qui prend la part à crédit.
  const role = useRole();
  const situation = useMemo(() => (customer ? customerCredit(customer.id) : null), [customer]);
  const check = situation && state.credit > 0 ? customerCreditCheck(situation, state.credit, role) : null;
  const [confirmed, setConfirmed] = useState(false);
  const blocked = credit.status === "block";
  const customerOk = check === null || creditAllowed(check.status, confirmed);

  const type = (key: Parameters<typeof appendDigits>[1]) =>
    setAmounts((a) => ({ ...a, [active]: Number(appendDigits(a[active] ? String(a[active]) : "", key) || 0) }));

  const save = () => {
    const days = DUE_DAYS[due];
    const { saleId } = recordSplitSale({
      shopId,
      total: typed,
      lines,
      discount,
      loyaltyReward,
      amounts,
      customerId: customer?.id ?? null,
      dueDate: state.needsCustomer && days !== null ? addDays(todayIso(), days) : null,
    });
    haptic.success();
    useLastSale.getState().set(saleId, total);
    router.back();
  };

  if (step === "customer") {
    return (
      <Screen
        title={t("split.title")}
        back
        speech={t("split.speech_customer")}
        footer={customer ? <Button testID="split-save" label={t("split.save")} disabled={blocked || !customerOk} onPress={save} /> : undefined}
      >
        <Card tone="surfaceMuted">
          <AppText variant="bodyMd">{t("split.credit_part", { amount: formatAmount(state.credit) })}</AppText>
        </Card>
        {customer ? (
          <>
            <Pressable accessibilityRole="button" onPress={() => setCustomer(null)}>
              <Card>
                <AppText variant="caption" color="textSecondary">{t("split.customer")}</AppText>
                <AppText variant="bodyMd" style={styles.semi}>{customer.name}</AppText>
              </Card>
            </Pressable>
            {situation && check ? (
              <CustomerCreditNotice name={customer.name} credit={situation} check={check} confirmed={confirmed} onConfirm={setConfirmed} />
            ) : null}
            <View style={{ gap: 8 }}>
              <AppText variant="bodyMd" style={styles.semi}>{t("credit.due")}</AppText>
              <ChipGroup<Due>
                value={due}
                onChange={setDue}
                options={(["1w", "2w", "1m", "none"] as const).map((d) => ({ value: d, label: t(`credit.due_${d}`) }))}
              />
            </View>
          </>
        ) : (
          <>
            <AppText variant="h2">{t("credit.who")}</AppText>
            {newForm ? (
              <NewCustomerForm
                shopId={shopId}
                onCreated={(id, name) => {
                  setCustomer({ id, name });
                  setNewForm(false);
                }}
              />
            ) : (
              <CustomerPicker
                shopId={shopId}
                remainingOf={customerRemaining}
                onNew={() => setNewForm(true)}
                onPick={(id, name) => setCustomer({ id, name })}
              />
            )}
          </>
        )}
      </Screen>
    );
  }

  const leftLabel =
    state.left > 0
      ? t("split.left", { amount: formatAmount(state.left) })
      : state.left < 0
        ? t("split.too_much", { amount: formatAmount(-state.left) })
        : t("split.all_set");

  return (
    <Screen
      title={t("split.title")}
      back
      speech={t("split.speech")}
      footer={
        <Button
          testID="split-next"
          label={state.needsCustomer ? t("split.next") : t("split.save")}
          disabled={!state.complete || blocked}
          onPress={() => (state.needsCustomer ? setStep("customer") : save())}
        />
      }
    >
      <View style={styles.head}>
        <AppText variant="caption" color="textSecondary">{t("split.total")}</AppText>
        <AppText testID="split-total" variant="amountLg">{formatAmount(total)}</AppText>
        <View
          testID="split-left"
          style={[
            styles.pill,
            { backgroundColor: state.left === 0 ? theme.colors.primarySoft : state.left < 0 ? theme.colors.dangerSoft : theme.colors.surfaceMuted },
          ]}
        >
          <AppText variant="bodySm" color={state.left === 0 ? "primary" : state.left < 0 ? "danger" : "text"} style={styles.semi}>
            {leftLabel}
          </AppText>
        </View>
      </View>
      <CreditLimitNotice status={credit.status} limit={credit.limit} />

      <View style={{ gap: 8 }}>
        {SPLIT_METHODS.map((m) => {
          const on = m === active;
          return (
            <Pressable
              key={m}
              testID={`split-${m}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${m === "credit" ? t("receipt.credit_label") : t(`payment.${m}`)} ${formatAmount(amounts[m])}`}
              onPress={() => setActive(m)}
              style={[
                styles.row,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: on ? theme.colors.primary : theme.colors.surface,
                  ...theme.shadow("sm"),
                },
              ]}
            >
              <PaymentIcon method={m} size={32} />
              <AppText variant="bodyMd" style={[styles.semi, { flex: 1 }]}>
                {m === "credit" ? t("receipt.credit_label") : t(`payment.${m}`)}
              </AppText>
              <AppText variant="bodyMd" color={amounts[m] ? "text" : "textSecondary"} style={styles.bold}>
                {formatAmount(amounts[m])}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button
            testID="split-rest"
            variant="soft"
            size="md"
            label={t("split.rest_here")}
            disabled={fillRest(total, amounts, active)[active] === amounts[active]}
            onPress={() => setAmounts((a) => fillRest(total, a, active))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            testID="split-clear"
            variant="secondary"
            size="md"
            label={t("split.clear")}
            disabled={!amounts[active]}
            onPress={() => setAmounts((a) => ({ ...a, [active]: 0 }))}
          />
        </View>
      </View>

      <NumPad backLabel={t("common.back")} onKey={type} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: "center", gap: 4 },
  pill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16, borderWidth: 2 },
  actions: { flexDirection: "row", gap: 10 },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
