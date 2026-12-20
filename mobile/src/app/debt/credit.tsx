import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";

import { AmountCard, AppText, Button, Card, ChipGroup, CreditLimitNotice, CustomerCreditNotice, CustomerPicker, NewCustomerForm, NumPad, Screen } from "@/components";
import { customerCredit, customerName, customerRemaining, recordCreditSale } from "@/data/debts";
import { creditAllowed, customerCreditCheck } from "@/domain/customerCredit";
import { addDays, todayIso } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits } from "@/lib/format";
import { useCreditCheck, useRole } from "@/store/role";
import { useSession } from "@/store/session";

type Due = "1w" | "2w" | "1m" | "none";
const DUE_DAYS: Record<Due, number | null> = { "1w": 7, "2w": 14, "1m": 30, none: null };

/** Vente à crédit : 1. le client, 2. le montant et la date de paiement (3 étapes maximum). */
export default function CreditSaleScreen() {
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const params = useLocalSearchParams<{ customerId?: string; amount?: string }>();
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(() => {
    // Client déjà choisi (depuis sa fiche).
    const name = params.customerId ? customerName(params.customerId) : null;
    return params.customerId && name ? { id: params.customerId, name } : null;
  });
  const [newForm, setNewForm] = useState(false);
  const [digits, setDigits] = useState(params.amount ?? "");
  const [due, setDue] = useState<Due>("1w");
  const amount = Number(digits || 0);
  const credit = useCreditCheck(amount);
  // Plafond et retard de ce client (lu une fois le client choisi).
  const role = useRole();
  const situation = useMemo(() => (customer ? customerCredit(customer.id) : null), [customer]);
  const check = situation ? customerCreditCheck(situation, amount, role) : null;
  const [confirmed, setConfirmed] = useState(false);
  const allowed = !check || creditAllowed(check.status, confirmed);

  if (!customer) {
    return (
      <Screen title={t("credit.title")} back speech={t("credit.speech")}>
        <AppText variant="h2">{t("credit.who")}</AppText>
        {newForm ? (
          <NewCustomerForm
            shopId={shopId}
            onCreated={(id, n) => {
              setCustomer({ id, name: n });
              setNewForm(false);
            }}
          />
        ) : (
          <CustomerPicker
            shopId={shopId}
            remainingOf={customerRemaining}
            onNew={() => setNewForm(true)}
            onPick={(id, n) => setCustomer({ id, name: n })}
          />
        )}
      </Screen>
    );
  }

  const save = () => {
    const days = DUE_DAYS[due];
    recordCreditSale({ shopId, customerId: customer.id, amount, dueDate: days === null ? null : addDays(todayIso(), days) });
    haptic.success();
    router.replace({ pathname: "/customer/[id]", params: { id: customer.id } });
  };

  return (
    <Screen
      title={t("credit.title")}
      back
      speech={t("credit.speech")}
      footer={<Button testID="credit-save" label={t("credit.save")} disabled={amount <= 0 || credit.status === "block" || !allowed} onPress={save} />}
    >
      <Card tone="surfaceMuted">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{customer.name}</AppText>
      </Card>
      <AmountCard testID="credit-amount" label={t("credit.amount_label")} amount={amount} />
      <CreditLimitNotice status={credit.status} limit={credit.limit} />
      {situation && check ? <CustomerCreditNotice name={customer.name} credit={situation} check={check} confirmed={confirmed} onConfirm={setConfirmed} /> : null}
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
      <View style={{ gap: 8 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("credit.due")}</AppText>
        <ChipGroup<Due>
          value={due}
          onChange={setDue}
          options={(["1w", "2w", "1m", "none"] as const).map((d) => ({ value: d, label: t(`credit.due_${d}`) }))}
        />
      </View>
    </Screen>
  );
}
