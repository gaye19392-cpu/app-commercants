import { StyleSheet, View } from "react-native";

import { useTheme } from "@/theme";

import { AppText } from "./AppText";

/** Points du code secret : verts quand saisis, rouges en cas d'erreur. */
export function PinDots({ length, filled, error }: { length: number; filled: number; error?: boolean }) {
  const theme = useTheme();
  return (
    <View style={styles.row} accessibilityLabel={`${filled} / ${length}`} testID="pin-dots">
      {Array.from({ length }, (_, i) => (
        <View
          key={i}
          style={[
            styles.dot,
            {
              backgroundColor: error
                ? theme.colors.danger
                : i < filled
                  ? theme.colors.primary
                  : theme.colors.border,
            },
          ]}
        />
      ))}
    </View>
  );
}

/** Cases du code reçu par SMS (6 chiffres). */
export function CodeBoxes({ length, value }: { length: number; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.boxes} testID="code-boxes">
      {Array.from({ length }, (_, i) => {
        const active = i === value.length;
        return (
          <View
            key={i}
            style={[
              styles.box,
              {
                borderRadius: theme.radius.sm,
                backgroundColor: theme.colors.surface,
                borderColor: active ? theme.colors.primary : theme.colors.border,
              },
            ]}
          >
            {value[i] ? <AppText variant="h2">{value[i]}</AppText> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 16, justifyContent: "center", paddingVertical: 16 },
  dot: { width: 16, height: 16, borderRadius: 8 },
  boxes: { flexDirection: "row", gap: 8 },
  box: { width: 44, height: 52, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
});
