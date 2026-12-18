import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { useTranslation } from "@/i18n";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { SyncStatus } from "./SyncStatus";
import { VoiceButton } from "./VoiceButton";

type Props = {
  title: string;
  /** Sous-titre sous le titre ; par défaut l'indicateur de synchronisation. */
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
            <Pressable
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
            </Pressable>
          ) : null}
          {header ?? (
            <View style={styles.titles}>
              <AppText variant={back ? "h2" : "h1"} style={back ? styles.subTitle : undefined} accessibilityRole="header" numberOfLines={2}>
                {title}
              </AppText>
              {subtitle === undefined ? <SyncStatus /> : subtitle}
            </View>
          )}
          {speech ? <VoiceButton text={speech} /> : null}
        </View>
        <Body
          style={styles.flex}
          contentContainerStyle={scroll ? [styles.content, { paddingHorizontal: theme.size["screenGutter"] }] : undefined}
          keyboardShouldPersistTaps="handled"
        >
          {scroll ? children : <View style={[styles.flex, styles.content, { paddingHorizontal: theme.size["screenGutter"] }]}>{children}</View>}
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

const FADE = 28;

/** Dégradé du fond de l'écran, transparent en haut, posé juste au-dessus du bouton du bas. */
function FadeEdge({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={styles.fade}>
      <Svg width="100%" height={FADE}>
        <Defs>
          <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={FADE} fill="url(#fade)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fade: { position: "absolute", left: 0, right: 0, top: -FADE, height: FADE },
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 12, paddingBottom: 8 },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  titles: { flex: 1, gap: 2 },
  subTitle: { fontSize: 22, lineHeight: 28 },
  content: { paddingTop: 12, paddingBottom: 32, gap: 16 },
});
