import type { LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { haptic } from "@/lib/feedback";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

export type ActionTone = "green" | "orange" | "blue" | "red";

const TONES: Record<ActionTone, { bg: keyof Colors; fg: keyof Colors }> = {
  green: { bg: "primarySoft", fg: "primary" },
  orange: { bg: "accentSoft", fg: "accentText" },
  blue: { bg: "infoSoft", fg: "info" },
  red: { bg: "dangerSoft", fg: "danger" },
};

type Props = {
  label: string;
  secondary?: string | null;
  icon: LucideIcon;
  tone?: ActionTone;
  onPress: () => void;
  selected?: boolean;
  testID?: string;
};

/** Grande tuile d'action (accueil, choix de la priorité) : icône + libellé, 88 px minimum. */
export function BigActionButton({ label, secondary, icon: Icon, tone = "green", onPress, selected, testID }: Props) {
  const theme = useTheme();
  const t = TONES[tone];
  const isChoice = selected !== undefined;
  return (
    <Tap
      testID={testID}
      accessibilityRole={isChoice ? "radio" : "button"}
      accessibilityState={isChoice ? { selected } : undefined}
      accessibilityLabel={label}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.tile,
        {
          minHeight: theme.size["bigAction"],
          borderRadius: theme.radius.lg,
          padding: theme.space[3],
          backgroundColor: isChoice && !selected ? theme.colors.surface : theme.colors[t.bg],
          borderColor: selected ? theme.colors[t.fg] : "transparent",
          borderWidth: 1.5,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Icon size={22} color={theme.colors[t.fg]} />
      <View style={{ gap: 2 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
          {label}
        </AppText>
        {secondary ? (
          <AppText variant="bodySm" color="textSecondary">
            {secondary}
          </AppText>
        ) : null}
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  tile: { flex: 1, justifyContent: "space-between", gap: 12 },
});
