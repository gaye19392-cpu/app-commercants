import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { haptic } from "@/lib/feedback";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";

type Variant = "primary" | "brand" | "secondary" | "soft" | "accent" | "danger" | "ghost";

type Props = {
  label: string;
  onPress: () => void;
  variant?: Variant;
  size?: "md" | "lg";
  icon?: LucideIcon;
  /** À la place de l'icône : un élément déjà dessiné (logo WhatsApp, Wave…). */
  leading?: ReactNode;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
};

const PALETTE: Record<Variant, { bg: keyof Colors | null; fg: keyof Colors; border?: keyof Colors }> = {
  // Bouton principal : pilule noire, comme sur les applications de paiement récentes.
  primary: { bg: "ink", fg: "onInk" },
  brand: { bg: "primary", fg: "onPrimary" },
  secondary: { bg: "surface", fg: "text", border: "border" },
  soft: { bg: "primarySoft", fg: "primary" },
  accent: { bg: "accent", fg: "onAccent" },
  danger: { bg: "danger", fg: "onPrimary" },
  ghost: { bg: null, fg: "primary" },
};

export function Button({
  label,
  onPress,
  variant = "primary",
  size = "lg",
  icon: Icon,
  leading,
  disabled,
  loading,
  testID,
}: Props) {
  const theme = useTheme();
  const p = PALETTE[variant];
  const inactive = disabled || loading;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: !!loading }}
      disabled={inactive}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: size === "lg" ? theme.size["buttonLg"] : theme.size["buttonMd"],
          borderRadius: theme.radius.full,
          backgroundColor: p.bg ? theme.colors[p.bg] : "transparent",
          borderColor: p.border ? theme.colors[p.border] : "transparent",
          borderWidth: p.border ? 1 : 0,
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={theme.colors[p.fg]} />
      ) : (
        <View style={styles.row}>
          {leading ?? (Icon ? <Icon size={20} color={theme.colors[p.fg]} strokeWidth={2} /> : null)}
          <AppText variant="bodyLg" color={p.fg} style={styles.label} numberOfLines={2}>
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  label: { fontFamily: "Inter_600SemiBold", textAlign: "center" },
});
