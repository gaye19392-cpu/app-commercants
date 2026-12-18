import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText, Button, CodeBoxes, ErrorText, NumPad, OnboardingFrame } from "@/components";
import { authErrorDetail, authErrorKey } from "@/auth/errors";
import { sendPhoneCode, verifyPhoneCode } from "@/auth/providers";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatLocalPhone } from "@/lib/format";
import { onboardingRoute } from "@/lib/onboarding";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const CODE_LENGTH = 6;
const RESEND_AFTER_S = 45;

/** Écran 03B · Code reçu par SMS. */
export default function OtpScreen() {
  const { t } = useTranslation();
  const { phone = "" } = useLocalSearchParams<{ phone: string }>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER_S);

  useEffect(() => {
    const timer = setInterval(() => setWait((w) => Math.max(w - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, []);

  const verify = async (value: string) => {
    setBusy(true);
    setError(null);
    try {
      await verifyPhoneCode(phone, value);
      await useSession.getState().completeSignIn();
      haptic.success();
      const s = useSession.getState();
      const settings = useSettings.getState();
      router.replace(onboardingRoute({ language: settings.language, status: s.status, step: settings.onboardingStep, shop: s.shop }));
    } catch (e) {
      haptic.error();
      setError(t(authErrorKey(e)) + authErrorDetail(e));
      setCode("");
    } finally {
      setBusy(false);
    }
  };

  const display = `+221 ${formatLocalPhone(phone)}`;
  const time = `0:${String(wait).padStart(2, "0")}`;

  return (
    <OnboardingFrame
      step={2}
      title={t("otp.title")}
      back
      speech={`${t("otp.heading")}. ${t("otp.sent_to", { phone: display })}. ${t("otp.hint")}`}
      footer={
        <Button
          testID="otp-verify"
          label={t("otp.verify")}
          loading={busy}
          disabled={code.length < CODE_LENGTH}
          onPress={() => void verify(code)}
        />
      }
    >
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{t("otp.heading")}</AppText>
        <AppText color="textSecondary">{t("otp.sent_to", { phone: display })}</AppText>
      </View>
      <CodeBoxes length={CODE_LENGTH} value={code} />
      <Pressable
        accessibilityRole="button"
        disabled={wait > 0}
        onPress={() => {
          setWait(RESEND_AFTER_S);
          void sendPhoneCode(phone).catch((e: unknown) => setError(t(authErrorKey(e))));
        }}
      >
        <AppText color={wait > 0 ? "textSecondary" : "primary"} style={{ fontFamily: "Inter_600SemiBold" }}>
          {wait > 0 ? t("otp.resend_in", { time }) : t("otp.resend")}
        </AppText>
      </Pressable>
      <AppText variant="bodySm" color="textSecondary">
        {t("otp.hint")}
      </AppText>
      <ErrorText>{error}</ErrorText>
      <NumPad
        backLabel={t("common.back")}
        showTripleZero={false}
        onKey={(key) => {
          setError(null);
          setCode((c) => {
            const next = key === "back" ? c.slice(0, -1) : (c + key).slice(0, CODE_LENGTH);
            if (next.length === CODE_LENGTH && c.length < CODE_LENGTH) void verify(next);
            return next;
          });
        }}
      />
    </OnboardingFrame>
  );
}
