import type { BottomTabBarProps } from "expo-router/tabs";
import { router } from "expo-router";
import { ClipboardList, Home, MoreHorizontal, Package, Plus, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { FadeEdge } from "./FadeEdge";

const ICONS: Record<string, LucideIcon> = {
  index: Home,
  debts: ClipboardList,
  stock: Package,
  more: MoreHorizontal,
};
const LABELS: Record<string, string> = {
  index: "tabs.home",
  debts: "tabs.debts",
  stock: "tabs.stock",
  more: "tabs.more",
};

/** Hauteur de la barre, rayon des coins, bouton du milieu et creux qui l'accueille. */
const BAR_H = 66;
const RADIUS = 26;
const FAB = 58;
/** Le bouton dépasse de la barre : son centre est à FAB_Y sous le bord haut. */
const FAB_Y = 10;
const NOTCH_HALF = 58;
const NOTCH_DEPTH = 48;
/** Marge au-dessus de la barre : de quoi contenir tout le haut du bouton. */
const WRAP_TOP = FAB / 2 - FAB_Y + 4;

/**
 * Contour de la barre : un rectangle aux coins arrondis, creusé en haut au milieu d'un bol
 * aux épaules douces, où se pose le bouton rond.
 */
export function notchPath(w: number, h = BAR_H, r = RADIUS, half = NOTCH_HALF, depth = NOTCH_DEPTH): string {
  const cx = w / 2;
  const n = (v: number) => Math.round(v * 10) / 10;
  return [
    `M ${r} 0`,
    `H ${n(cx - half)}`,
    `C ${n(cx - half * 0.5)} 0 ${n(cx - half * 0.62)} ${depth} ${n(cx)} ${depth}`,
    `C ${n(cx + half * 0.62)} ${depth} ${n(cx + half * 0.5)} 0 ${n(cx + half)} 0`,
    `H ${n(w - r)}`,
    `A ${r} ${r} 0 0 1 ${n(w)} ${r}`,
    `V ${h - r}`,
    `A ${r} ${r} 0 0 1 ${n(w - r)} ${h}`,
    `H ${r}`,
    `A ${r} ${r} 0 0 1 0 ${h - r}`,
    `V ${r}`,
    `A ${r} ${r} 0 0 1 ${r} 0`,
    "Z",
  ].join(" ");
}

/**
 * Barre du bas : une pilule blanche détachée du bord, creusée au milieu pour le bouton rond
 * vert « Nouvelle vente ». Deux onglets de chaque côté ; l'onglet actif passe en vert.
 */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const dark = theme.scheme === "dark";

  const tab = (route: (typeof state.routes)[number]) => {
    const index = state.routes.indexOf(route);
    const focused = state.index === index;
    const Icon = ICONS[route.name] ?? Home;
    const label = t(LABELS[route.name] ?? route.name);
    const color = focused ? theme.colors.primary : theme.colors.textSecondary;
    return (
      <Pressable
        key={route.key}
        testID={`tab-${route.name}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={label}
        onPress={() => {
          if (!focused) {
            haptic.tap();
            navigateToTab(route.key);
          }
        }}
        style={({ pressed }) => [styles.tab, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Icon size={23} color={color} strokeWidth={focused ? 2.4 : 2} />
        <AppText
          variant="caption"
          numberOfLines={1}
          style={{ color, fontSize: 11.5, lineHeight: 15, fontFamily: focused ? "Inter_700Bold" : "Inter_500Medium" }}
        >
          {label}
        </AppText>
      </Pressable>
    );
  };

  // Seulement les 4 onglets prévus : un ancien écran resté en cache ne vient pas décaler la barre.
  const routes = state.routes.filter((r) => r.name in ICONS);
  const half = Math.ceil(routes.length / 2);
  return (
    <View style={[styles.wrap, { backgroundColor: theme.colors.background, paddingBottom: Math.max(insets.bottom, 10) }]}>
      <FadeEdge color={theme.colors.background} height={14} />
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={[styles.bar, !dark && { boxShadow: "0px 10px 28px rgba(15, 22, 19, 0.10)" }]}
      >
        {width > 0 ? (
          <Svg width={width} height={BAR_H} style={StyleSheet.absoluteFill}>
            <Path d={notchPath(width)} fill={theme.colors.surface} stroke={dark ? theme.colors.border : "none"} strokeWidth={1} />
          </Svg>
        ) : null}
        <View style={styles.row}>
          {routes.slice(0, half).map(tab)}
          <View style={{ width: NOTCH_HALF * 2 }} />
          {routes.slice(half).map(tab)}
        </View>
      </View>
      {/* Le bouton est posé sur le conteneur (qui l'englobe en entier), pas sur la barre :
          sur téléphone, un bouton qui dépasse de son parent ne reçoit pas les touches. */}
      <Pressable
        testID="tab-new-sale"
        accessibilityRole="button"
        accessibilityLabel={t("home.new_sale")}
        hitSlop={6}
        onPress={() => {
          haptic.tap();
          router.push("/sale/new");
        }}
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: pressed ? theme.colors.primaryPressed : theme.colors.primary,
            transform: [{ scale: pressed ? 0.94 : 1 }],
            boxShadow: dark ? undefined : "0px 8px 18px rgba(27, 127, 76, 0.35)",
          },
        ]}
      >
        <Plus size={28} color={theme.colors.onPrimary} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: WRAP_TOP },
  bar: { height: BAR_H, borderRadius: RADIUS },
  row: { flex: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingTop: 4, minHeight: 52 },
  fab: {
    position: "absolute",
    top: WRAP_TOP + FAB_Y - FAB / 2,
    left: "50%",
    marginLeft: -FAB / 2,
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
