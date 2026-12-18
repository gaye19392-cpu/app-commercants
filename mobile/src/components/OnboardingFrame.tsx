import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useTranslation } from "@/i18n";
import { tokens, useTheme } from "@/theme";

import { AppText } from "./AppText";
import { FadeEdge } from "./FadeEdge";
import { useReduceMotion } from "./Motion";
import { Tap } from "./Tap";
import { VoiceButton } from "./VoiceButton";

const logo = require("../../assets/icon.png");
/** Le bandeau garde les couleurs de la marque, même en mode sombre (comme la page de connexion). */
const BRAND = tokens.color.light;
const DEEP = "#0B4D2E";

/** Les étapes de l'inscription, dans l'ordre (la connexion compte pour une seule étape). */
export const ONBOARDING_STEPS = 6;

type Props = {
  /** Étape en cours (1 à ONBOARDING_STEPS). */
  step: number;
  /** Nom court de l'écran, affiché à côté de l'étape (« Votre numéro »). */
  title: string;
  speech?: string;
  back?: boolean;
  /** Action discrète dans le bandeau (ex. « Passer » au tutoriel). */
  action?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  testID?: string;
};

/**
 * Gabarit des écrans d'inscription : bandeau vert de la marque avec la progression,
 * puis le contenu qui apparaît en douceur et le bouton principal en bas.
 */
export function OnboardingFrame({ step, title, speech, back, action, footer, children, testID }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const last = step >= ONBOARDING_STEPS;
  const stepLabel = last ? t("shop.last_step") : t("onboarding.step", { n: step, total: ONBOARDING_STEPS });
  return (
    <View style={[styles.flex, { backgroundColor: theme.colors.background }]} testID={testID}>
      <View style={[styles.hero, { paddingTop: insets.top + 8 }]}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
<Svg width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 100 100">
          <Defs>
            <LinearGradient id="onb" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#1E9A5C" />
              <Stop offset="0.6" stopColor={BRAND.primary} />
              <Stop offset="1" stopColor={DEEP} />
            </LinearGradient>
          </Defs>
          <Rect width="100" height="100" fill="url(#onb)" />
          <Circle cx="98" cy="0" r="30" fill="rgba(255,255,255,0.07)" />
        </Svg>
</View>

        <View style={styles.topRow}>
          {back && router.canGoBack() ? (
            <Tap
              accessibilityRole="button"
              accessibilityLabel={t("common.back")}
              hitSlop={10}
              onPress={() => router.back()}
              style={styles.backBtn}
            >
              <ChevronLeft size={22} color="#FFFFFF" />
            </Tap>
          ) : (
            <Image source={logo} style={styles.logo} accessibilityIgnoresInvertColors />
          )}
          <AppText variant="bodyLg" style={styles.brand} numberOfLines={1}>
            {t("signIn.brand")}
          </AppText>
          {action}
          {speech ? <VoiceButton text={speech} size={40} /> : null}
        </View>

        <View style={styles.progressBlock}>
          <View style={styles.labelRow}>
            <AppText variant="caption" style={styles.stepText} testID="onboarding-step">
              {stepLabel}
            </AppText>
            <AppText variant="caption" style={styles.titleText} numberOfLines={1} accessibilityRole="header">
              {title}
            </AppText>
          </View>
          <Progress step={step} />
        </View>
      </View>

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          style={styles.flex}
          contentContainerStyle={{ paddingHorizontal: theme.size.screenGutter, paddingTop: 20, paddingBottom: 32 }}
          keyboardShouldPersistTaps="handled"
        >
          <Rise>{children}</Rise>
        </ScrollView>
        {footer ? (
          <SafeAreaView edges={["bottom"]} style={{ paddingHorizontal: theme.size.screenGutter, paddingBottom: 12, gap: 8 }}>
            <FadeEdge color={theme.colors.background} />
            {footer}
          </SafeAreaView>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

/** Barre de progression en segments : les étapes faites sont pleines, l'étape en cours se remplit. */
function Progress({ step }: { step: number }) {
  const reduce = useReduceMotion();
  const [fill] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(fill, { toValue: 1, duration: reduce ? 0 : 650, delay: reduce ? 0 : 150, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [fill, reduce]);
  return (
    <View style={styles.segments} accessibilityLabel={`${step} / ${ONBOARDING_STEPS}`}>
      {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
        <View key={i} style={styles.segment}>
          {i < step - 1 ? <View style={styles.segmentDone} /> : null}
          {i === step - 1 ? (
            <Animated.View style={[styles.segmentDone, { transformOrigin: "left", transform: [{ scaleX: fill }] }]} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Le contenu apparaît en fondu en montant légèrement. */
function Rise({ children }: { children: ReactNode }) {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: reduce ? 0 : 380, delay: reduce ? 0 : 80, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] });
  return <Animated.View style={[styles.stack, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 16 },
  hero: { paddingHorizontal: 20, paddingBottom: 18, borderBottomLeftRadius: 28, borderBottomRightRadius: 28, overflow: "hidden" },
  topRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.18)" },
  logo: { width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" },
  brand: { flex: 1, color: "#FFFFFF", fontFamily: "Inter_700Bold" },
  progressBlock: { marginTop: 16, gap: 8 },
  labelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepText: { color: "#FFFFFF", fontFamily: "Inter_700Bold" },
  titleText: { flex: 1, color: "rgba(255,255,255,0.78)" },
  segments: { flexDirection: "row", gap: 5 },
  segment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.25)", overflow: "hidden" },
  segmentDone: { position: "absolute", left: 0, top: 0, bottom: 0, right: 0, backgroundColor: "#FFFFFF", borderRadius: 3 },
});
