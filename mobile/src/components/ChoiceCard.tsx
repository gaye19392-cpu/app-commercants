import { Check, type LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { VoiceButton } from "./VoiceButton";
import { Tap } from "./Tap";

type Props = {
  title: string;
  secondary?: string | null;
  icon?: LucideIcon;
  selected: boolean;
  onPress: () => void;
  badge?: string;
  voiceText?: string;
  testID?: string;
};

/** Carte à choisir (langue, mode d'utilisation) : bordure verte et fond doux si choisie. */
export function ChoiceCard({ title, secondary, icon: Icon, selected, onPress, badge, voiceText, testID }: Props) {
  const theme = useTheme();
  return (
    <Tap
      testID={testID}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={title}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={[
        styles.card,
        {
          borderRadius: theme.radius.lg,
          backgroundColor: selected ? theme.colors["primarySoft"] : theme.colors.surface,
          borderColor: selected ? theme.colors.primary : theme.colors.border,
          padding: theme.space[4],
        },
      ]}
    >
      {Icon ? <Icon size={22} color={theme.colors.primary} /> : null}
      <View style={styles.texts}>
        {badge ? (
          <View style={styles.badge}>
            <Check size={12} color={theme.colors.primary} />
            <AppText variant="caption" color="primary">
              {badge}
            </AppText>
          </View>
        ) : null}
        <AppText variant="bodyLg">{title}</AppText>
        {secondary ? (
          <AppText variant="bodySm" color="textSecondary">
            {secondary}
          </AppText>
        ) : null}
      </View>
      {voiceText ? <VoiceButton text={voiceText} size={40} /> : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1.5, minHeight: 72 },
  texts: { flex: 1, gap: 2 },
  badge: { flexDirection: "row", alignItems: "center", gap: 4 },
});
