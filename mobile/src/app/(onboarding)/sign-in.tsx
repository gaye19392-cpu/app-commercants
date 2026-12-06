import * as AppleAuthentication from "expo-apple-authentication";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";

import { AppText, Button, ErrorText, Screen, SocialLoginButton } from "@/components";
import { authErrorKey } from "@/auth/errors";
import { isAppleAvailable, signInWithApple, signInWithGoogle } from "@/auth/providers";
import { config } from "@/lib/config";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { onboardingRoute } from "@/lib/onboarding";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

const illustration = require("../../../assets/illustrations/shop.png");

/** Écran 02 · Connexion : Google, Apple (iOS) ou numéro de téléphone. */
export default function SignInScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const [apple, setApple] = useState(false);
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void isAppleAvailable().then(setApple);
  }, []);

  const run = async (provider: "google" | "apple") => {
    setBusy(provider);
    setError(null);
    try {
      await (provider === "google" ? signInWithGoogle() : signInWithApple());
      await useSession.getState().completeSignIn();
      haptic.success();
      const s = useSession.getState();
      const settings = useSettings.getState();
      router.replace(onboardingRoute({ language: settings.language, status: s.status, step: settings.onboardingStep, shop: s.shop }));
    } catch (e) {
      const key = authErrorKey(e);
      if (key !== "signIn.error_cancelled") {
        haptic.error();
        setError(t(key));
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      title={t("signIn.title")}
      speech={`${t("signIn.heading")}. ${t("signIn.subtitle")}. ${t("signIn.terms")}`}
      footer={
        <>
          {/* Sans identifiant Google (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID), le bouton est caché plutôt que cassé. */}
          {config.googleWebClientId ? (
            <SocialLoginButton provider="google" label={t("signIn.google")} loading={busy === "google"} onPress={() => void run("google")} />
          ) : null}
          {apple ? (
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
              buttonStyle={
                theme.scheme === "dark"
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
              }
              cornerRadius={theme.radius.md}
              style={{ height: theme.size.buttonLg }}
              onPress={() => void run("apple")}
            />
          ) : null}
          <SocialLoginButton provider="phone" label={t("signIn.phone")} onPress={() => router.push("/phone")} />
          <ErrorText>{error}</ErrorText>
          {process.env.EXPO_PUBLIC_DEMO === "1" ? (
            <Button
              testID="demo-mode"
              variant="ghost"
              size="md"
              label={t("signIn.demo")}
              // eslint-disable-next-line @typescript-eslint/no-require-imports -- mode démo chargé à la demande
              onPress={() => (require("@/dev/demo") as typeof import("@/dev/demo")).seedDemo()}
            />
          ) : null}
          <Pressable accessibilityRole="link" onPress={() => router.push("/privacy")}>
            <AppText variant="bodySm" color="textSecondary">
              {t("signIn.terms")} <AppText variant="bodySm" color="primary">{t("signIn.terms_link")}</AppText>
            </AppText>
          </Pressable>
        </>
      }
    >
      <Image
        source={illustration}
        accessibilityIgnoresInvertColors
        style={{ width: "100%", height: 170, borderRadius: theme.radius.lg, backgroundColor: theme.colors.primarySoft }}
        resizeMode="cover"
      />
      <View style={{ gap: 8 }}>
        <AppText variant="h1">{t("signIn.heading")}</AppText>
        <AppText color="textSecondary">{t("signIn.subtitle")}</AppText>
      </View>
    </Screen>
  );
}
