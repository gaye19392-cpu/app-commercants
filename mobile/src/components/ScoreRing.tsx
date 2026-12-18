import { View } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { useTheme } from "@/theme";

import { AppText } from "./AppText";

/** Anneau de progression (score sur 100). */
export function ScoreRing({ value, size = 140, label, compact }: { value: number; size?: number; label: string; compact?: boolean }) {
  const theme = useTheme();
  const stroke = compact ? 7 : 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value)) / 100;
  const color = value >= 70 ? theme.colors.primary : value >= 40 ? theme.colors.accent : theme.colors.danger;
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: value }} style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={theme.colors.border} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * pct} ${c}`} />
      </Svg>
      {compact ? (
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{value}</AppText>
      ) : (
        <>
          <AppText variant="amountLg">{value}</AppText>
          <AppText variant="caption" color="textSecondary">/ 100</AppText>
        </>
      )}
    </View>
  );
}
