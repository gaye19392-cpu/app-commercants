import { Delete } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

export type NumPadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "000" | "back";

const ROWS: NumPadKey[][] = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["000", "0", "back"],
];

/** Pavé numérique 3 × 4 à grosses touches (64 px), comme sur les maquettes Figma.
 *  `showTripleZero` = false pour les codes (PIN, SMS) : la touche « 000 » est masquée. */
export function NumPad({
  onKey,
  showTripleZero = true,
  backLabel,
}: {
  onKey: (key: NumPadKey) => void;
  showTripleZero?: boolean;
  backLabel: string;
}) {
  const theme = useTheme();
  return (
    <View style={styles.grid}>
      {ROWS.map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map((key) => {
            if (key === "000" && !showTripleZero) return <View key={key} style={styles.key} />;
            return (
              <Tap
                key={key}
                testID={`numpad-${key}`}
                accessibilityRole="button"
                accessibilityLabel={key === "back" ? backLabel : key}
                onPress={() => {
                  haptic.tap();
                  onKey(key);
                }}
                style={({ pressed }) => [
                  styles.key,
                  {
                    minHeight: theme.size["numpadKey"] - 8,
                    borderRadius: theme.radius.md,
                    backgroundColor: pressed ? theme.colors["primarySoft"] : theme.colors.surface,
                  },
                ]}
              >
                {key === "back" ? (
                  <Delete size={26} color={theme.colors.text} />
                ) : (
                  <AppText variant="h1" style={{ fontFamily: "Inter_500Medium" }}>
                    {key}
                  </AppText>
                )}
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 8 },
  row: { flexDirection: "row", gap: 8 },
  key: { flex: 1, alignItems: "center", justifyContent: "center" },
});
