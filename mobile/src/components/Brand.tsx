/**
 * Identité de Mon Commerce : le logo (sac blanc, virgule jaune, barres vertes), le nom et le slogan.
 * Les tracés sont les mêmes que assets/brand/mark.svg, qui sert à générer les icônes
 * (node scripts/brand-icons.cjs) : modifier les deux ensemble.
 */
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from "react-native-svg";

import { AppText } from "./AppText";

export const BRAND_YELLOW = "#F7C21A";
export const BRAND_GREEN_DEEP = "#0B4D2E";

/** Le logo seul (proportions 120 × 100). */
export function BrandMark({ width = 64 }: { width?: number }) {
  return (
    <Svg width={width} height={(width * 100) / 120} viewBox="0 0 120 100" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="mcBag" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#E4ECE7" />
        </LinearGradient>
        <LinearGradient id="mcSwoosh" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#F7B500" />
          <Stop offset="1" stopColor="#FFD84D" />
        </LinearGradient>
        <LinearGradient id="mcBars" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#0E6B3B" />
          <Stop offset="1" stopColor="#22A35F" />
        </LinearGradient>
      </Defs>
      <Path d="M46 37 V29 Q46 15 61 15 Q76 15 76 29 V37" fill="none" stroke="#FFFFFF" strokeWidth={7} strokeLinecap="round" />
      <Path d="M32 35 H90 Q96 35 97 41 L103 85 Q104 93 96 93 H26 Q18 93 19 85 L25 41 Q26 35 32 35 Z" fill="url(#mcBag)" />
      <Circle cx={46} cy={42} r={3.2} fill="#0E6B3B" />
      <Circle cx={76} cy={42} r={3.2} fill="#0E6B3B" />
      <Rect x={54} y={74} width={7.5} height={12} rx={1.5} fill="url(#mcBars)" />
      <Rect x={64.5} y={67} width={7.5} height={19} rx={1.5} fill="url(#mcBars)" />
      <Rect x={75} y={60} width={7.5} height={26} rx={1.5} fill="url(#mcBars)" />
      <Rect x={85.5} y={53} width={7.5} height={33} rx={1.5} fill="url(#mcBars)" />
      <Path d="M30 64 C44 52 60 47 80 46 C64 50 50 56 38 66 Z" fill="#1B7F4C" />
      <Path d="M5 86 C26 60 66 46 117 43 C72 52 38 64 16 90 Z" fill="url(#mcSwoosh)" />
      <Path d="M3 54 H21 M1 61 H17 M3 68 H14" stroke="#F7B500" strokeWidth={3.6} strokeLinecap="round" />
    </Svg>
  );
}

/** Logo + « Mon Commerce » (Commerce en jaune) + slogan, pour les fonds verts. */
export function BrandWordmark({ tagline, scale = 1 }: { tagline?: string; scale?: number }) {
  return (
    <View style={styles.row} accessibilityRole="header" accessibilityLabel={`Mon Commerce${tagline ? `. ${tagline}` : ""}`}>
      <BrandMark width={66 * scale} />
      <View>
        <AppText style={[styles.word, { fontSize: 24 * scale, lineHeight: 26 * scale, color: "#FFFFFF" }]}>Mon</AppText>
        <AppText style={[styles.word, { fontSize: 27 * scale, lineHeight: 30 * scale, color: BRAND_YELLOW }]}>Commerce</AppText>
        {tagline ? (
          <AppText style={[styles.tagline, { fontSize: 11 * scale, lineHeight: 15 * scale }]} numberOfLines={1}>
            {tagline}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

/** Drapeau du Sénégal (vert, jaune avec l'étoile, rouge). */
export function SenegalFlag({ width = 24 }: { width?: number }) {
  const height = (width * 2) / 3;
  return (
    <View style={{ width, height, borderRadius: 2, overflow: "hidden" }} accessibilityLabel="Sénégal">
      <Svg width={width} height={height} viewBox="0 0 30 20">
        <Rect x={0} y={0} width={10} height={20} fill="#00853F" />
        <Rect x={10} y={0} width={10} height={20} fill="#FDEF42" />
        <Rect x={20} y={0} width={10} height={20} fill="#E31B23" />
        <Path d="M15 6.2 L16.1 9.4 H19.4 L16.7 11.3 L17.7 14.5 L15 12.6 L12.3 14.5 L13.3 11.3 L10.6 9.4 H13.9 Z" fill="#00853F" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  word: { fontFamily: "Inter_700Bold", letterSpacing: -0.5 },
  tagline: { color: "#FFFFFF", fontFamily: "Inter_500Medium", transform: [{ skewX: "-8deg" }], marginTop: 1 },
});
