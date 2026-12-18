import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { AppText, ErrorText, ListRow, PinPad, OnboardingFrame } from "@/components";
import { biometricsAvailable } from "@/auth/biometrics";
import { PIN_LENGTH, setPin } from "@/auth/pin";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

/** Écrans 04A et 04B · Créer puis confirmer le code secret. */
export default function PinScreen() {
  const { t } = useTranslation();
  const [first, setFirst] = useState<string | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const [canBio, setCanBio] = useState(false);
  const biometrics = useSettings((s) => s.biometricsEnabled);
  const setBiometrics = useSettings((s) => s.setBiometricsEnabled);

  useEffect(() => {
    void biometricsAvailable().then((ok) => {
      setCanBio(ok);
      if (ok) setBiometrics(true);
    });
  }, [setBiometrics]);

  const onComplete = async (pin: string) => {
    if (first === null) {
      setFirst(pin);
      setMismatch(false);
      return;
    }
    if (pin !== first) {
      haptic.error();
      setMismatch(true);
      setFirst(null);
      return;
    }
    await setPin(pin);
    haptic.success();
    const settings = useSettings.getState();
    const hasShop = Boolean(useSession.getState().shop);
    settings.setOnboardingStep(hasShop ? "done" : "usage-mode");
    if (!hasShop) router.replace("/usage-mode");
    // Sinon la garde de la racine ouvre directement l'application.
  };

  const confirming = first !== null;
  return (
    <OnboardingFrame
      step={3}
      title={confirming ? t("pin.confirm_title") : t("pin.title")}
      speech={confirming ? t("pin.confirm_subtitle") : `${t("pin.create_heading")}. ${t("pin.create_subtitle")}`}
    >
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{confirming ? t("pin.confirm_heading") : t("pin.create_heading")}</AppText>
        <AppText color="textSecondary">{confirming ? t("pin.confirm_subtitle") : t("pin.create_subtitle")}</AppText>
      </View>
      <PinPad
        length={PIN_LENGTH}
        error={mismatch}
        backLabel={t("common.back")}
        onChange={() => setMismatch(false)}
        onComplete={onComplete}
      />
      <ErrorText>{mismatch ? t("pin.mismatch") : null}</ErrorText>
      {!confirming ? (
        <AppText variant="bodySm" color="textSecondary">
          {t("pin.keep_it")}
        </AppText>
      ) : null}
      {canBio ? (
        <ListRow label={t("pin.biometrics")} toggle={{ value: biometrics, onChange: setBiometrics }} />
      ) : null}
    </OnboardingFrame>
  );
}
