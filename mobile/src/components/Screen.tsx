import { router } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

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
  testID?: string;
};

/** Gabarit commun à tous les écrans des maquettes : titre, sous-titre, haut-parleur. */
export function Screen({ title, subtitle, speech, back, children, footer, scroll = true, testID }: Props) {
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
              style={styles.back}
            >
              <ChevronLeft size={26} color={theme.colors.text} />
            </Pressable>
          ) : null}
          <View style={styles.titles}>
            <AppText variant="h1" accessibilityRole="header" numberOfLines={2}>
              {title}
            </AppText>
            {subtitle === undefined ? <SyncStatus /> : subtitle}
          </View>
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
            {footer}
          </SafeAreaView>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingTop: 12, paddingBottom: 8 },
  back: { paddingTop: 4, marginLeft: -6 },
  titles: { flex: 1, gap: 4 },
  content: { paddingTop: 16, paddingBottom: 24, gap: 16 },
});
