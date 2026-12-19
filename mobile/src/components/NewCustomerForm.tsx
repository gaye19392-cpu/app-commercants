/** Nouveau client (nom, téléphone, accord pour les rappels SMS) : vente à crédit et paiement en plusieurs moyens. */
import { useState } from "react";
import { View } from "react-native";

import { createCustomer } from "@/data/debts";
import { useTranslation } from "@/i18n";
import { formatLocalPhone, isValidSenegalMobile } from "@/lib/format";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { ErrorText } from "./ErrorText";
import { TextField } from "./Field";
import { ListRow } from "./Misc";

export function NewCustomerForm({ shopId, onCreated }: { shopId: string; onCreated: (id: string, name: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [promo, setPromo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const digitsOnly = phone.replace(/\D/g, "");
    if (!name.trim()) return setError(t("credit.name_required"));
    if (digitsOnly && !isValidSenegalMobile(digitsOnly)) return setError(t("credit.phone_invalid"));
    const id = createCustomer({ shopId, name, phone: digitsOnly ? `+221${digitsOnly}` : null, smsConsent: consent, promoConsent: promo });
    onCreated(id, name.trim());
  };

  return (
    <View style={{ gap: 12 }}>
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
          <ListRow testID="credit-promo-consent" label={t("customer.promo_consent")} toggle={{ value: promo, onChange: setPromo }} />
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button testID="credit-new-save" label={t("credit.choose")} onPress={save} />
    </View>
  );
}
