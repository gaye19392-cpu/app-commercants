import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import {
  AmountCard,
  AppText,
  Button,
  Card,
  ChipGroup,
  CustomerPicker,
  ErrorText,
  ListRow,
  NumPad,
  Screen,
  TextField,
} from "@/components";
import { createCustomer, customerName, customerRemaining, recordCreditSale } from "@/data/debts";
import { addDays, todayIso } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatLocalPhone, isValidSenegalMobile } from "@/lib/format";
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
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [digits, setDigits] = useState(params.amount ?? "");
  const [due, setDue] = useState<Due>("1w");
  const [error, setError] = useState<string | null>(null);
  const amount = Number(digits || 0);

  const saveNewCustomer = () => {
    const digitsOnly = phone.replace(/\D/g, "");
    if (!name.trim()) return setError(t("credit.name_required"));
    if (digitsOnly && !isValidSenegalMobile(digitsOnly)) return setError(t("credit.phone_invalid"));
    const id = createCustomer({ shopId, name, phone: digitsOnly ? `+221${digitsOnly}` : null, smsConsent: consent });
    setCustomer({ id, name: name.trim() });
    setNewForm(false);
    setError(null);
  };

  if (!customer) {
    return (
      <Screen
        title={t("credit.title")}
        back
        speech={t("credit.speech")}
        footer={newForm ? <Button testID="credit-new-save" label={t("credit.choose")} onPress={saveNewCustomer} /> : undefined}
      >
        <AppText variant="h2">{t("credit.who")}</AppText>
        {newForm ? (
          <>
            <TextField testID="credit-name" label={t("credit.name")} value={name} onChangeText={setName} autoCapitalize="words" maxLength={80} />
            <TextField
              testID="credit-phone"
              label={t("credit.phone")}
              value={formatLocalPhone(phone)}
              onChangeText={(v) => setPhone(v.replace(/\D/g, "").slice(0, 9))}
              keyboardType="phone-pad"
              placeholder="77 123 45 67"
            />
            {phone ? (
              <>
                <ListRow label={t("credit.consent")} toggle={{ value: consent, onChange: setConsent }} />
                <AppText variant="caption" color="textSecondary">{t("credit.consent_hint")}</AppText>
              </>
            ) : null}
            <ErrorText>{error}</ErrorText>
          </>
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
      footer={<Button testID="credit-save" label={t("credit.save")} disabled={amount <= 0} onPress={save} />}
    >
      <Card tone="surfaceMuted">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{customer.name}</AppText>
      </Card>
      <AmountCard testID="credit-amount" label={t("credit.amount_label")} amount={amount} />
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
