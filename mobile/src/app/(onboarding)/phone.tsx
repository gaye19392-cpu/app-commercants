import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, ErrorText, NumPad, OnboardingFrame } from "@/components";
import { authErrorKey } from "@/auth/errors";
import { sendPhoneCode } from "@/auth/providers";
import { useTranslation } from "@/i18n";
import { formatLocalPhone, isValidSenegalMobile } from "@/lib/format";
import { useTheme } from "@/theme";

/** Écran 03A · Votre numéro : +221 fixe et pavé numérique (aucun clavier à manipuler). */
export default function PhoneScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const [digits, setDigits] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = isValidSenegalMobile(digits);

  const submit = async () => {
    if (!valid) return setError(t("phone.invalid"));
    setBusy(true);
    setError(null);
    try {
      await sendPhoneCode(digits);
      router.push({ pathname: "/otp", params: { phone: digits } });
    } catch (e) {
      setError(t(authErrorKey(e)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <OnboardingFrame
      step={2}
      title={t("phone.title")}
      back
      speech={`${t("phone.heading")}. ${t("phone.subtitle")}`}
      footer={<Button testID="phone-send" label={t("phone.send")} onPress={() => void submit()} loading={busy} disabled={!valid} />}
    >
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{t("phone.heading")}</AppText>
        <AppText color="textSecondary">{t("phone.subtitle")}</AppText>
      </View>
      <View
        accessibilityLabel={`+221 ${formatLocalPhone(digits)}`}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          minHeight: 56,
          paddingHorizontal: 14,
          borderRadius: theme.radius.md,
          borderWidth: 1.5,
          borderColor: theme.colors.primary,
          backgroundColor: theme.colors.surface,
        }}
      >
        <SenegalFlag />
        <AppText variant="bodyLg">+221</AppText>
        <AppText variant="h2" testID="phone-value">
          {formatLocalPhone(digits) || "77 123 45 67"}
        </AppText>
      </View>
      <AppText variant="bodySm" color="textSecondary">
        {t("phone.private")}
      </AppText>
      <ErrorText>{error}</ErrorText>
      <NumPad
        backLabel={t("common.back")}
        showTripleZero={false}
        onKey={(key) => {
          setError(null);
          setDigits((d) => (key === "back" ? d.slice(0, -1) : (d + key).slice(0, 9)));
        }}
      />
    </OnboardingFrame>
  );
}

function SenegalFlag() {
  const stripe = { flex: 1, height: 16 } as const;
  return (
    <View style={{ flexDirection: "row", width: 24, borderRadius: 2, overflow: "hidden" }} accessibilityLabel="Sénégal">
      <View style={[stripe, { backgroundColor: "#00853F" }]} />
      <View style={[stripe, { backgroundColor: "#FDEF42" }]} />
      <View style={[stripe, { backgroundColor: "#E31B23" }]} />
    </View>
  );
}
