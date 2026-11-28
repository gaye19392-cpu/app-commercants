import { Fingerprint } from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText, Button, ErrorText, PinPad, Screen } from "@/components";
import { authenticateWithBiometrics, biometricsAvailable } from "@/auth/biometrics";
import { PIN_LENGTH, verifyPin } from "@/auth/pin";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

/** Verrouillage : code secret (ou empreinte). Fonctionne sans internet. */
export default function LockScreen() {
  const { t } = useTranslation();
  const shopName = useSession((s) => s.shop?.name ?? "");
  const biometricsEnabled = useSettings((s) => s.biometricsEnabled);
  const [error, setError] = useState<string | null>(null);
  const [lockedFor, setLockedFor] = useState(0);
  const [busy, setBusy] = useState(false);

  const tryBiometrics = useCallback(async () => {
    if (!biometricsEnabled || !(await biometricsAvailable())) return;
    if (await authenticateWithBiometrics(t("pin.biometric_prompt"), t("common.cancel"))) {
      haptic.success();
      useSession.getState().unlock();
    }
  }, [biometricsEnabled, t]);

  useEffect(() => {
    void tryBiometrics();
  }, [tryBiometrics]);

  useEffect(() => {
    if (lockedFor <= 0) return;
    const timer = setInterval(() => setLockedFor((s) => Math.max(s - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, [lockedFor]);

  const check = async (pin: string) => {
    setBusy(true);
    const result = await verifyPin(pin);
    setBusy(false);
    if (result.ok) {
      haptic.success();
      useSession.getState().unlock();
      return;
    }
    haptic.error();
    if (result.lockedForMs > 0) {
      setLockedFor(Math.ceil(result.lockedForMs / 1000));
      setError(null);
    } else setError(t("pin.wrong", { count: result.remaining }));
  };

  return (
    <Screen title={shopName || t("pin.title")} subtitle={null} speech={t("pin.unlock_heading")}>
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{t("pin.unlock_heading")}</AppText>
        <AppText color="textSecondary">{t("pin.unlock_subtitle")}</AppText>
      </View>
      <PinPad
        length={PIN_LENGTH}
        error={Boolean(error)}
        disabled={busy || lockedFor > 0}
        backLabel={t("common.back")}
        onChange={() => setError(null)}
        onComplete={(pin) => void check(pin)}
      />
      <ErrorText>{lockedFor > 0 ? t("pin.locked", { seconds: lockedFor }) : error}</ErrorText>
      {biometricsEnabled ? (
        <Button variant="soft" icon={Fingerprint} label={t("pin.biometrics")} onPress={() => void tryBiometrics()} />
      ) : null}
      <Pressable accessibilityRole="button" onPress={() => void useSession.getState().forgotPin()}>
        <AppText color="primary" align="center">
          {t("pin.forgot")}
        </AppText>
      </Pressable>
    </Screen>
  );
}
