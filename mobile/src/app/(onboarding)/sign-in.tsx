import * as AppleAuthentication from "expo-apple-authentication";
import { router } from "expo-router";
import { Boxes, ChevronDown, HandCoins, ShieldCheck, ShoppingCart, TrendingUp, type LucideIcon } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Image, Pressable, ScrollView, type StyleProp, StyleSheet, useWindowDimensions, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { AppText, Button, ErrorText, SocialLoginButton, useCountUp, VoiceButton } from "@/components";
import { BRAND_GREEN_DEEP, BRAND_YELLOW, BrandWordmark, SenegalFlag } from "@/components/Brand";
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

/** La commerçante de l'affiche (proportions 546 × 756). */
const merchant = require("../../../assets/illustrations/merchant.jpg");
const PHOTO_RATIO = 756 / 546;
/** Le bandeau garde les couleurs de la marque, même en mode sombre. */
const BRAND = tokens.color.light;
const LANG_CODE = { fr: "FR", wo: "WO", both: "FR · WO" } as const;

/**
 * Écran 02 · Connexion, sur le modèle de l'affiche Mon Commerce : bandeau vert avec le logo,
 * la commerçante et les chiffres du jour, vague aux couleurs du Sénégal, puis « Connectez-vous ».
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

  const speech = [
    `${t("signIn.hero_before")} ${t("signIn.hero_word")} ${t("signIn.hero_after")}`,
    t("signIn.subtitle"),
    t("signIn.benefit_sales"),
    t("signIn.benefit_stock"),
    t("signIn.benefit_secure"),
    t("signIn.connect_title"),
    t("signIn.terms"),
  ].join(". ");
  const demo = process.env.EXPO_PUBLIC_DEMO === "1";

  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID="sign-in">
      <ScrollView style={styles.flex} bounces={false} contentContainerStyle={{ flexGrow: 1 }}>
        <Hero speech={speech} />

        <View style={[styles.panel, { paddingHorizontal: theme.size.screenGutter }]}>
          <Rise delay={200}>
            <View style={styles.cartRow}>
              <View style={[styles.cartLine, { backgroundColor: theme.colors.primary }]} />
              <ShoppingCart size={26} color={theme.colors.primary} />
              <View style={[styles.cartLine, { backgroundColor: theme.colors.primary }]} />
            </View>
            <AppText variant="h1" align="center" accessibilityRole="header">{t("signIn.connect_title")}</AppText>
            <AppText variant="bodySm" color="textSecondary" align="center">{t("signIn.connect_subtitle")}</AppText>
          </Rise>

          <Rise delay={300} style={{ gap: 12, marginTop: 18 }}>
            {/* Téléphone : toujours (natif, ou page Google dans Expo Go). Web : seulement si configuré. */}
            {googleAvailable() ? (
              <SocialLoginButton provider="google" chevron label={t("signIn.google")} loading={busy === "google"} onPress={() => void run("google")} />
            ) : null}
            {apple ? (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={
                  theme.scheme === "dark"
                    ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                    : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                }
                cornerRadius={theme.size.buttonLg / 2}
                style={{ height: theme.size.buttonLg }}
                onPress={() => void run("apple")}
              />
            ) : null}
            <SocialLoginButton provider="phone" chevron label={t("signIn.phone")} onPress={() => router.push("/phone")} />
            <ErrorText>{error}</ErrorText>
          </Rise>

          {demo ? (
            <Rise delay={380} style={{ gap: 4 }}>
              <View style={styles.orRow}>
                <View style={[styles.orLine, { backgroundColor: theme.colors.border }]} />
                <View style={[styles.orPill, { backgroundColor: theme.colors.surfaceMuted }]}>
                  <AppText variant="caption" color="textSecondary">{t("signIn.or")}</AppText>
                </View>
                <View style={[styles.orLine, { backgroundColor: theme.colors.border }]} />
              </View>
              <Button
                testID="demo-mode"
                variant="ghost"
                size="md"
                label={t("signIn.demo")}
                // eslint-disable-next-line @typescript-eslint/no-require-imports -- mode démo chargé à la demande
                onPress={() => (require("@/dev/demo") as typeof import("@/dev/demo")).seedDemo()}
              />
            </Rise>
          ) : null}

          <Pressable accessibilityRole="link" onPress={() => router.push("/privacy")} style={{ marginTop: 6 }}>
            <AppText variant="caption" color="textSecondary" align="center">
              {t("signIn.terms")} <AppText variant="caption" color="primary">{t("signIn.terms_link")}</AppText>
            </AppText>
          </Pressable>
        </View>

        <SecurityBand label={t("signIn.security")} />
      </ScrollView>
    </View>
  );
}

const BENEFITS: { key: string; Icon: LucideIcon }[] = [
  { key: "signIn.benefit_sales", Icon: TrendingUp },
  { key: "signIn.benefit_stock", Icon: Boxes },
  { key: "signIn.benefit_secure", Icon: ShieldCheck },
];

/** Bandeau de l'affiche : logo, langue, titre, avantages, commerçante, cartes du jour et vague. */
function Hero({ speech }: { speech: string }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const language = useSettings((s) => s.language) ?? "fr";
  const sales = useCountUp(42000, 1400);
  const photoW = Math.min(width * 0.68, 330);
  const photoH = photoW * PHOTO_RATIO;
  return (
    <View style={[styles.hero, { paddingTop: insets.top + 8 }]}>
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
<Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="sbg" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#11673D" />
            <Stop offset="0.5" stopColor={BRAND.primary} />
            <Stop offset="1" stopColor={BRAND_GREEN_DEEP} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill="url(#sbg)" />
        <Path d="M0 0 H55 C38 18 22 22 0 26 Z" fill="rgba(255,255,255,0.05)" />
      </Svg>
</View>

      {/* La commerçante, fondue dans le vert à gauche. Les cartes cachent les chiffres de l'affiche. */}
      <View style={[styles.photo, { width: photoW, height: photoH, top: insets.top + 64 }]} pointerEvents="none">
        <Image source={merchant} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors />
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
<Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="fadeL" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#14713F" stopOpacity="1" />
              <Stop offset="0.3" stopColor="#14713F" stopOpacity="0.35" />
              <Stop offset="0.5" stopColor="#14713F" stopOpacity="0" />
            </LinearGradient>
            <LinearGradient id="fadeT" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#11673D" stopOpacity="1" />
              <Stop offset="0.12" stopColor="#11673D" stopOpacity="0" />
              <Stop offset="0.78" stopColor="#0F5A35" stopOpacity="0" />
              <Stop offset="1" stopColor="#0F5A35" stopOpacity="1" />
            </LinearGradient>
          </Defs>
          <Rect width="100" height="100" fill="url(#fadeL)" />
          <Rect width="100" height="100" fill="url(#fadeT)" />
        </Svg>
</View>
        <Float delay={500} phase={0} style={[styles.card, { left: "-16%", top: "7%" }]}>
          <View style={[styles.cardIcon, { backgroundColor: BRAND.primarySoft }]}>
            <TrendingUp size={16} color={BRAND.primary} />
          </View>
          <View>
            <AppText variant="caption" style={{ color: BRAND.textSecondary, fontSize: 11 }}>{t("signIn.preview_sales")}</AppText>
            <AppText variant="bodyMd" style={styles.cardValue}>{formatAmount(sales)}</AppText>
          </View>
        </Float>
        <Float delay={750} phase={1} style={[styles.card, { right: "1%", top: "35%" }]}>
          <View style={[styles.cardIcon, { backgroundColor: BRAND.primarySoft }]}>
            <HandCoins size={16} color={BRAND.primary} />
          </View>
          <View>
            <AppText variant="caption" style={{ color: BRAND.textSecondary, fontSize: 11 }}>{t("signIn.preview_debt")}</AppText>
            <AppText variant="bodyMd" style={[styles.cardValue, { color: BRAND.primary }]}>{`+ ${formatAmount(5000)}`}</AppText>
          </View>
        </Float>
      </View>

      <View style={styles.topRow}>
        <Rise delay={0}>
          <BrandWordmark tagline={t("signIn.tagline")} scale={0.92} />
        </Rise>
        <View style={{ alignItems: "flex-end", gap: 8 }}>
          <Pressable
            testID="sign-in-language"
            accessibilityRole="button"
            accessibilityLabel={t("language.heading")}
            onPress={() => router.replace("/language")}
            style={styles.langPill}
          >
            <SenegalFlag width={20} />
            <AppText variant="caption" style={{ color: "#FFFFFF", fontFamily: "Inter_700Bold" }}>{LANG_CODE[language]}</AppText>
            <ChevronDown size={14} color="#FFFFFF" />
          </Pressable>
          <VoiceButton text={speech} size={38} />
        </View>
      </View>

      <View style={[styles.copy, { maxWidth: width * 0.56 }]}>
        <Rise delay={120}>
          <AppText style={styles.h1White}>{t("signIn.hero_before")}</AppText>
          <AppText style={styles.h1Yellow} adjustsFontSizeToFit numberOfLines={1}>{t("signIn.hero_word")}</AppText>
          <AppText style={styles.h1White}>{t("signIn.hero_after")}</AppText>
        </Rise>
        <Rise delay={220}>
          <AppText style={styles.subtitle}>{t("signIn.subtitle")}</AppText>
          <Svg width={150} height={10} viewBox="0 0 150 10" style={{ marginTop: 4 }}>
            <Path d="M2 8 C40 2 100 1 148 4 C100 3 50 5 2 8 Z" fill={BRAND_YELLOW} stroke={BRAND_YELLOW} strokeWidth={1.5} />
          </Svg>
        </Rise>
        <View style={{ gap: 10, marginTop: 14 }}>
          {BENEFITS.map(({ key, Icon }, i) => (
            <Rise key={key} delay={320 + i * 110}>
              <View style={styles.benefit}>
                <View style={styles.benefitIcon}>
                  <Icon size={15} color="#FFFFFF" />
                </View>
                <AppText variant="bodySm" style={styles.benefitText}>{t(key)}</AppText>
              </View>
            </Rise>
          ))}
        </View>
      </View>

      <FlagWave />
    </View>
  );
}

/** Vague aux couleurs du Sénégal (vert, jaune avec l'étoile, rouge) qui ferme le bandeau. */
function FlagWave() {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const h = 78;
  return (
    <View style={{ height: h, marginTop: 6, marginHorizontal: -20 }} pointerEvents="none">
      <Svg width={width} height={h} viewBox={`0 0 390 ${h}`} preserveAspectRatio="none">
        <Path d="M0 46 C110 30 230 10 390 0 L390 22 C250 30 120 52 0 72 Z" fill="#FDEF42" />
        <Path d="M150 38 C240 20 310 10 390 8 L390 26 C320 30 250 40 180 54 Z" fill="#E31B23" />
        <Path d="M0 62 C120 44 260 34 390 26 L390 78 L0 78 Z" fill={theme.colors.background} />
      </Svg>
      <View style={{ position: "absolute", left: width * 0.46, top: 20 }}>
        <Svg width={18} height={18} viewBox="0 0 20 20">
          <Path d="M10 1 L12.3 7.4 H19 L13.6 11.4 L15.6 18 L10 14 L4.4 18 L6.4 11.4 L1 7.4 H7.7 Z" fill="#00853F" />
        </Svg>
      </View>
    </View>
  );
}

/** Pied de page : « Votre sécurité, notre priorité » sur une vague verte, avec la ville en silhouette. */
function SecurityBand({ label }: { label: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const h = 96 + insets.bottom;
  return (
    <View style={{ height: h, marginTop: 16 }}>
      <Svg style={StyleSheet.absoluteFill} width={width} height={h} viewBox={`0 0 390 ${h}`} preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="band" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={BRAND.primary} />
            <Stop offset="1" stopColor={BRAND_GREEN_DEEP} />
          </LinearGradient>
        </Defs>
        <Path d={`M0 26 C120 6 260 4 390 20 L390 ${h} L0 ${h} Z`} fill="url(#band)" />
        {/* Silhouette de la ville (immeubles, monument). */}
        <Path
          d={`M250 ${h} V58 h10 v-8 h8 v8 h6 V44 h12 v14 h8 V36 h4 l3 -10 l3 10 h4 v22 h10 V50 h12 v12 h8 V40 h10 V${h} Z`}
          fill="rgba(255,255,255,0.10)"
        />
        <Path d={`M350 ${h} V34 l6 -14 l6 14 V${h} Z`} fill="rgba(255,255,255,0.08)" />
      </Svg>
      <View style={[styles.securityRow, { paddingBottom: insets.bottom }]}>
        <ShieldCheck size={26} color="#FFFFFF" />
        <View>
          <AppText variant="bodySm" style={{ color: "#FFFFFF", fontFamily: "Inter_600SemiBold" }}>{label}</AppText>
          <Svg width={110} height={6} viewBox="0 0 110 6">
            <Path d="M2 5 C30 1 80 0 108 2" stroke={BRAND_YELLOW} strokeWidth={2.4} fill="none" strokeLinecap="round" />
          </Svg>
        </View>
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
  // Les cartes restent toujours visibles : elles couvrent les chiffres imprimés sur la photo.
  const scale = enter.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });
  return (
    <Animated.View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[style, { transform: [{ translateY }, { scale }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { paddingHorizontal: 20, overflow: "hidden" },
  photo: { position: "absolute", right: 0, overflow: "visible" },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  langPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  copy: { marginTop: 64 },
  h1White: { color: "#FFFFFF", fontFamily: "Inter_700Bold", fontSize: 27, lineHeight: 32, letterSpacing: -0.5 },
  h1Yellow: { color: BRAND_YELLOW, fontFamily: "Inter_700Bold", fontSize: 36, lineHeight: 40, letterSpacing: -1 },
  subtitle: { color: "#FFFFFF", fontFamily: "Inter_500Medium", fontSize: 14, lineHeight: 19, marginTop: 10, transform: [{ skewX: "-8deg" }] },
  benefit: { flexDirection: "row", alignItems: "center", gap: 10 },
  benefitIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1E9A5C",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.3)",
  },
  benefitText: { color: "#FFFFFF", fontFamily: "Inter_600SemiBold", flexShrink: 1 },
  card: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    boxShadow: "0px 8px 20px rgba(8,40,24,0.25)",
    minWidth: 128,
  },
  cardIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  cardValue: { color: BRAND.text, fontFamily: "Inter_700Bold" },
  panel: { paddingTop: 6, gap: 4 },
  cartRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginBottom: 8 },
  cartLine: { width: 64, height: 2, borderRadius: 1, opacity: 0.5 },
  orRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10 },
  orLine: { flex: 1, height: 1 },
  orPill: { paddingHorizontal: 14, paddingVertical: 4, borderRadius: 999 },
  securityRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 22, paddingTop: 22 },
});
