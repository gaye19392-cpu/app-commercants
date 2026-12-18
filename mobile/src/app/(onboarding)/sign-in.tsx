import * as AppleAuthentication from "expo-apple-authentication";
import { router } from "expo-router";
import { CloudCheck, HandCoins, Mic, ShieldCheck, TrendingUp, WifiOff } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Image, Pressable, ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { AppText, Button, ErrorText, SocialLoginButton, useCountUp, VoiceButton } from "@/components";
import { FadeEdge } from "@/components/FadeEdge";
import { useReduceMotion } from "@/components/Motion";
import { authErrorKey } from "@/auth/errors";
import { googleAvailable, isAppleAvailable, signInWithApple, signInWithGoogle } from "@/auth/providers";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { haptic } from "@/lib/feedback";
import { onboardingRoute } from "@/lib/onboarding";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { tokens, useTheme } from "@/theme";

const illustration = require("../../../assets/illustrations/shop.png");
const logo = require("../../../assets/icon.png");
/** Le bandeau garde les couleurs de la marque, même en mode sombre. */
const BRAND = tokens.color.light;
const DEEP = "#0B4D2E";

/**
 * Écran 02 · Connexion : Google, Apple (iOS) ou numéro de téléphone.
 * C'est la vitrine de l'application : bandeau de marque animé, aperçu de ce qu'on y trouve, avantages.
 */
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

  const speech = [t("signIn.heading"), t("signIn.subtitle"), t("signIn.benefit_offline"), t("signIn.benefit_voice"), t("signIn.benefit_private"), t("signIn.terms")].join(". ");

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="sign-in">
      <ScrollView style={styles.flex} contentContainerStyle={{ paddingBottom: 24 }} bounces={false}>
        <Hero speech={speech} />
        <View style={{ paddingHorizontal: theme.size.screenGutter, paddingTop: 22, gap: 18 }}>
          <Rise delay={120}>
            <View style={{ gap: 6 }}>
              <AppText variant="h1" accessibilityRole="header">{t("signIn.heading")}</AppText>
              <AppText color="textSecondary">{t("signIn.subtitle")}</AppText>
            </View>
          </Rise>
          <View style={{ gap: 12 }}>
            {BENEFITS.map(({ key, Icon }, i) => (
              <Rise key={key} delay={260 + i * 110}>
                <View style={styles.benefit}>
                  <View style={[styles.benefitIcon, { backgroundColor: theme.colors.primarySoft }]}>
                    <Icon size={19} color={theme.colors.primary} />
                  </View>
                  <AppText variant="bodyMd" style={{ flex: 1 }}>{t(key)}</AppText>
                </View>
              </Rise>
            ))}
          </View>
        </View>
      </ScrollView>
      <SafeAreaView edges={["bottom"]} style={{ paddingHorizontal: theme.size.screenGutter, paddingBottom: 12, gap: 8 }}>
        <FadeEdge color={theme.colors.background} />
      {/* Téléphone : toujours (natif, ou page Google dans Expo Go). Web : seulement si configuré. */}
      {googleAvailable() ? (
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
      </SafeAreaView>
    </View>
  );
}

const BENEFITS = [
  { key: "signIn.benefit_offline", Icon: WifiOff },
  { key: "signIn.benefit_voice", Icon: Mic },
  { key: "signIn.benefit_private", Icon: ShieldCheck },
] as const;

/** Haut de l'écran : bandeau vert de la marque, l'illustration et des cartes d'aperçu qui flottent. */
function Hero({ speech }: { speech: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const sales = useCountUp(42000, 1400);
  return (
    <View style={[styles.hero, { paddingTop: insets.top + 10 }]}>
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="hero" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#1E9A5C" />
            <Stop offset="0.55" stopColor={BRAND.primary} />
            <Stop offset="1" stopColor={DEEP} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill="url(#hero)" />
        <Circle cx="96" cy="6" r="34" fill="rgba(255,255,255,0.07)" />
        <Circle cx="4" cy="96" r="24" fill="rgba(255,255,255,0.05)" />
      </Svg>

      <View style={styles.heroTop}>
        <View style={styles.brand}>
          <Image source={logo} style={styles.brandLogo} accessibilityIgnoresInvertColors />
          <AppText variant="bodyLg" style={styles.brandName}>{t("signIn.brand")}</AppText>
        </View>
        <VoiceButton text={speech} />
      </View>

      <View style={styles.stage}>
        <Rise delay={0} style={styles.picture}>
          <Image source={illustration} style={styles.pictureImg} resizeMode="cover" accessibilityIgnoresInvertColors />
        </Rise>
        <Float delay={350} phase={0} style={[styles.chip, { top: 4, left: 0 }]}>
          <View style={[styles.chipIcon, { backgroundColor: BRAND.primarySoft }]}>
            <TrendingUp size={16} color={BRAND.primary} />
          </View>
          <View>
            <AppText variant="caption" style={{ color: BRAND.textSecondary }}>{t("signIn.preview_sales")}</AppText>
            <AppText variant="bodyMd" style={{ color: BRAND.text, fontFamily: "Inter_700Bold" }}>{formatAmount(sales)}</AppText>
          </View>
        </Float>
        <Float delay={550} phase={1} style={[styles.chip, { bottom: 6, right: 0 }]}>
          <View style={[styles.chipIcon, { backgroundColor: BRAND.primarySoft }]}>
            <HandCoins size={16} color={BRAND.primary} />
          </View>
          <View>
            <AppText variant="caption" style={{ color: BRAND.textSecondary }}>{t("signIn.preview_debt")}</AppText>
            <AppText variant="bodyMd" style={{ color: BRAND.primary, fontFamily: "Inter_700Bold" }}>{`+ ${formatAmount(5000)}`}</AppText>
          </View>
        </Float>
        <Float delay={750} phase={2} style={[styles.pill, { bottom: 18, left: 10 }]}>
          <CloudCheck size={14} color={BRAND.onPrimary} />
          <AppText variant="caption" style={{ color: BRAND.onPrimary, fontFamily: "Inter_600SemiBold" }}>{t("signIn.preview_saved")}</AppText>
        </Float>
      </View>
    </View>
  );
}

/** Apparition en fondu qui monte, avec un délai (rien avec « moins d'animations »). */
function Rise({ delay, children, style }: { delay: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: reduce ? 0 : 420, delay: reduce ? 0 : delay, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** Carte d'aperçu : arrive avec un petit rebond, puis flotte doucement. */
function Float({ delay, phase, children, style }: { delay: number; phase: number; children: ReactNode; style: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [enter] = useState(() => new Animated.Value(0));
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      enter.setValue(1);
      return;
    }
    Animated.spring(enter, { toValue: 1, delay, speed: 9, bounciness: 10, useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1800 + phase * 300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 1800 + phase * 300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const timer = setTimeout(() => loop.start(), delay + phase * 400);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [enter, bob, delay, phase, reduce]);
  const scale = enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[style, { opacity: enter, transform: [{ translateY }, { scale }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { paddingHorizontal: 20, paddingBottom: 26, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: "hidden" },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { flexDirection: "row", alignItems: "center", gap: 10 },
  brandLogo: { width: 36, height: 36, borderRadius: 10, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" },
  brandName: { color: "#FFFFFF", fontFamily: "Inter_700Bold" },
  stage: { height: 236, marginTop: 14, justifyContent: "center", alignItems: "center" },
  picture: { width: "74%", aspectRatio: 232 / 142, borderRadius: 22, overflow: "hidden", borderWidth: 4, borderColor: "rgba(255,255,255,0.9)", transform: [{ rotate: "-3deg" }] },
  pictureImg: { width: "100%", height: "100%" },
  chip: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    boxShadow: "0px 8px 20px rgba(8,40,24,0.22)",
  },
  chipIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  pill: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "rgba(11,77,46,0.85)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
  },
  benefit: { flexDirection: "row", alignItems: "center", gap: 12 },
  benefitIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
});
