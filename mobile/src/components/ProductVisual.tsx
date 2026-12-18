import { Image, StyleSheet, View } from "react-native";

import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";

/** Petits mots ignorés pour les initiales : « Savon de Marseille » donne « SM ». */
const SMALL_WORDS = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "et", "a", "à", "au", "aux", "en", "pour"]);

/** Deux initiales d'un produit (« Huile 2 L » → « H2 », « Riz parfumé 5 kg » → « RP »). */
export function productInitials(name: string): string {
  const words = name
    .split(/[\s'’\-_/]+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  const kept = words.filter((w) => !SMALL_WORDS.has(w.toLowerCase()));
  const picked = (kept.length ? kept : words).slice(0, 2);
  return picked.map((w) => w[0]!.toUpperCase()).join("") || "?";
}

const TONES: { bg: keyof Colors; fg: keyof Colors }[] = [
  { bg: "primarySoft", fg: "primary" },
  { bg: "surfaceMuted", fg: "text" },
];

/** Même produit, même teinte : la vignette ne change pas d'un écran à l'autre. */
export function productTone(name: string): number {
  let h = 0;
  for (const c of name) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return h % TONES.length;
}

/**
 * Photo du produit, ou à défaut ses initiales sur une teinte douce (vert ou gris) : la grille
 * reste lisible même quand aucun produit n'a de photo. Sans `size`, elle remplit son parent.
 */
export function ProductVisual({ name, photo, size, fontSize }: { name: string; photo?: string | null; size?: number; fontSize?: number }) {
  const theme = useTheme();
  const box = size ? { width: size, height: size } : StyleSheet.absoluteFill;
  if (photo) return <Image source={{ uri: photo }} style={box} resizeMode="cover" accessibilityIgnoresInvertColors />;
  const tone = TONES[productTone(name)]!;
  const fs = fontSize ?? (size ? Math.round(size * 0.36) : 34);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[box, styles.center, { backgroundColor: theme.colors[tone.bg] }]}
    >
      <AppText color={tone.fg} style={{ fontFamily: "Inter_700Bold", fontSize: fs, lineHeight: Math.round(fs * 1.2), letterSpacing: fs > 20 ? -0.5 : 0 }}>
        {productInitials(name)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center" } });
