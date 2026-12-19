/** Menu en tuiles (écran « Plus ») : une icône colorée et un mot, trois par ligne. */
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Card } from "./Card";
import { Tap } from "./Tap";

export type TileTone = "green" | "blue" | "orange" | "red";

const TONES: Record<TileTone, { bg: keyof Colors; fg: keyof Colors }> = {
  green: { bg: "primarySoft", fg: "primary" },
  blue: { bg: "infoSoft", fg: "info" },
  orange: { bg: "accentSoft", fg: "accentText" },
  red: { bg: "dangerSoft", fg: "danger" },
};

export type MenuItem = {
  key: string;
  icon: LucideIcon;
  label: string;
  tone: TileTone;
  onPress: () => void;
  /** Petite pastille en haut à droite (« Premium », « 2 », « Active »). */
  badge?: string;
  hidden?: boolean;
};

/** Groupe de tuiles avec son titre. Les tuiles cachées (droits, rôle) ne laissent pas de trou. */
export function MenuGrid({ title, items, testID }: { title: string; items: MenuItem[]; testID?: string }) {
  const shown = items.filter((i) => !i.hidden);
  if (shown.length === 0) return null;
  // Lignes complètes : on garde la grille alignée même avec 4 ou 5 tuiles.
  const fillers = (3 - (shown.length % 3)) % 3;
  return (
    <View style={{ gap: 10 }} testID={testID}>
      <AppText variant="bodyMd" color="textSecondary" style={styles.title} accessibilityRole="header">
        {title}
      </AppText>
      <View style={styles.grid}>
        {shown.map((item) => (
          <MenuTile key={item.key} item={item} />
        ))}
        {Array.from({ length: fillers }, (_, i) => (
          <View key={`f${i}`} style={styles.tileBox} />
        ))}
      </View>
    </View>
  );
}

function MenuTile({ item }: { item: MenuItem }) {
  const theme = useTheme();
  const tone = TONES[item.tone];
  const Icon = item.icon;
  return (
    <View style={styles.tileBox}>
      <Tap
        testID={`row-${item.key}`}
        accessibilityRole="button"
        accessibilityLabel={item.badge ? `${item.label}, ${item.badge}` : item.label}
        onPress={item.onPress}
        style={({ pressed }) => [
          styles.tile,
          { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.97 : 1 }], ...theme.shadow("sm") },
        ]}
      >
        <View style={[styles.icon, { backgroundColor: theme.colors[tone.bg] }]}>
          <Icon size={22} color={theme.colors[tone.fg]} strokeWidth={2.2} />
        </View>
        <AppText variant="bodySm" align="center" numberOfLines={2} style={styles.label}>
          {item.label}
        </AppText>
        {item.badge ? (
          <View style={[styles.badge, { backgroundColor: theme.colors[tone.bg] }]}>
            <AppText variant="caption" color={tone.fg} style={styles.badgeText} numberOfLines={1}>
              {item.badge}
            </AppText>
          </View>
        ) : null}
      </Tap>
    </View>
  );
}

/** Carte blanche qui regroupe des lignes de réglages (ListRow). */
export function MenuList({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10 }}>
      {title ? (
        <AppText variant="bodyMd" color="textSecondary" style={styles.title} accessibilityRole="header">
          {title}
        </AppText>
      ) : null}
      <Card style={{ paddingVertical: 2 }}>{children}</Card>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: "Inter_600SemiBold", paddingHorizontal: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -5, rowGap: 10 },
  tileBox: { width: "33.333%", paddingHorizontal: 5 },
  tile: { minHeight: 108, alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, paddingHorizontal: 6 },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  label: { fontFamily: "Inter_600SemiBold", lineHeight: 17 },
  badge: { position: "absolute", top: 8, right: 8, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, maxWidth: "70%" },
  badgeText: { fontFamily: "Inter_700Bold", fontSize: 10, lineHeight: 14 },
});
