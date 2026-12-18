import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";

import { useTheme, type Colors } from "@/theme";
import { Tap } from "./Tap";

type Props = {
  children: ReactNode;
  tone?: keyof Colors;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
};

/** Carte blanche très arrondie (rayon 20), ombre diffuse, sans bordure. */
export function Card({ children, tone = "surface", onPress, style, accessibilityLabel, testID }: Props) {
  const theme = useTheme();
  const base: ViewStyle = {
    backgroundColor: theme.colors[tone],
    borderRadius: theme.radius.lg,
    padding: theme.space[4],
    ...(tone === "surface" ? theme.shadow("sm") : {}),
  };
  if (!onPress) {
    return (
      <View style={[base, style]} testID={testID}>
        {children}
      </View>
    );
  }
  return (
    <Tap
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, { opacity: pressed ? 0.85 : 1 }, style]}
    >
      {children}
    </Tap>
  );
}
