import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, KeyboardAvoidingView, Platform, ScrollView, type StyleProp, StyleSheet, View, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTranslation } from "@/i18n";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { useReduceMotion } from "./Motion";
import { FadeEdge } from "./FadeEdge";
import { SyncBadge } from "./SyncStatus";
import { VoiceButton } from "./VoiceButton";
import { Tap } from "./Tap";

type Props = {
  title: string;
  /** Sous-titre sous le titre (null : rien). Par défaut : la pastille de synchronisation à côté du titre. */
  subtitle?: ReactNode;
  /** Texte lu par le bouton haut-parleur (absent = pas de bouton). */
  speech?: string;
  back?: boolean;
  children: ReactNode;
  /** Zone fixe en bas (bouton principal), toujours visible au-dessus du clavier. */
  footer?: ReactNode;
  scroll?: boolean;
  /** Remplace le bloc titre (ex. l'accueil : logo, « Bonjour », nom de la boutique). */
  header?: ReactNode;
  testID?: string;
};

/** Gabarit commun à tous les écrans des maquettes : titre, sous-titre, haut-parleur. */
export function Screen({ title, subtitle, speech, back, children, footer, scroll = true, header, testID }: Props) {
  const theme = useTheme();
  const { t } = useTranslation();
  const Body = scroll ? ScrollView : View;
  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: theme.colors.background }]}
      edges={["top", "left", "right"]}
      testID={testID}
    >
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={[styles.header, { paddingHorizontal: theme.size["screenGutter"] }]}>
          {back && router.canGoBack() ? (
            <Tap
              accessibilityRole="button"
              accessibilityLabel={t("common.back")}
              hitSlop={12}
              onPress={() => router.back()}
              style={({ pressed }) => [
                styles.round,
                { backgroundColor: theme.colors.surface, opacity: pressed ? 0.7 : 1, ...theme.shadow("sm") },
              ]}
            >
              <ChevronLeft size={24} color={theme.colors.text} />
            </Tap>
          ) : null}
          {header ?? (
            <View style={styles.titles}>
              {/* Le titre, avec à côté une pastille discrète pour la synchronisation. */}
              <View style={styles.titleRow}>
                <AppText
                  variant={back ? "h2" : "h1"}
                  style={[back ? styles.subTitle : undefined, styles.titleText]}
                  accessibilityRole="header"
                  numberOfLines={2}
                >
                  {title}
                </AppText>
                {subtitle === undefined ? <SyncBadge /> : null}
              </View>
              {subtitle === undefined ? null : subtitle}
            </View>
          )}
          {speech ? <VoiceButton text={speech} /> : null}
        </View>
        <Body
          style={styles.flex}
          contentContainerStyle={scroll ? [styles.content, { paddingHorizontal: theme.size["screenGutter"] }] : undefined}
          keyboardShouldPersistTaps="handled"
        >
          {scroll ? (
            <Appear style={styles.stack}>{children}</Appear>
          ) : (
            <Appear style={[styles.flex, styles.content, { paddingHorizontal: theme.size["screenGutter"] }]}>{children}</Appear>
          )}
        </Body>
        {footer ? (
          <SafeAreaView edges={["bottom"]} style={{ paddingHorizontal: theme.size["screenGutter"], paddingBottom: 12, gap: 8 }}>
            {/* Le contenu s'efface sous le bouton au lieu d'être coupé net. */}
            {scroll ? <FadeEdge color={theme.colors.background} /> : null}
            {footer}
          </SafeAreaView>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Le contenu de l'écran apparaît en fondu en montant de quelques points (sauf « moins d'animations »). */
function Appear({ children, style }: { children: ReactNode; style: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, { toValue: 1, duration: reduce ? 0 : 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [progress, reduce]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  return <Animated.View style={[style, { opacity: progress, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  stack: { gap: 16 },
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 12, paddingBottom: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  titles: { flex: 1, gap: 2 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  titleText: { flexShrink: 1 },
  subTitle: { fontSize: 22, lineHeight: 28 },
  content: { paddingTop: 12, paddingBottom: 32, gap: 16 },
});
