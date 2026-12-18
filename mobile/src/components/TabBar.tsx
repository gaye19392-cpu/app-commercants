import type { BottomTabBarProps } from "expo-router/tabs";
import { router } from "expo-router";
import { ClipboardList, Home, MoreHorizontal, Package, Plus, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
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
    const focused = state.index === state.routes.indexOf(route);
    return (
      <TabItem
        key={route.key}
        name={route.name}
        label={t(LABELS[route.name] ?? route.name)}
        focused={focused}
        onPress={() => {
          if (!focused) {
            haptic.tap();
            navigateToTab(route.key);
          }
        }}
      />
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
          sur téléphone, un bouton qui dépasse de son parent ne reçoit pas les touches.
          Il est centré dans une rangée pleine largeur : sur téléphone, « left: 50% » ne compte
          pas les marges de la barre et décalait le bouton vers la gauche. */}
      <View pointerEvents="box-none" style={styles.fabRow}>
        <NewSaleButton
          label={t("home.new_sale")}
          onPress={() => {
            haptic.tap();
            router.push("/sale/new");
          }}
        />
      </View>
    </View>
  );
}

/** Ressort court et doux, partagé par les animations de la barre. */
const SPRING = { useNativeDriver: true, speed: 18, bounciness: 9 } as const;

/**
 * Un onglet : il s'enfonce sous le doigt puis rebondit ; actif, son icône monte et grossit
 * légèrement, passe au vert, et un petit point vert apparaît dessous.
 */
function TabItem({ name, label, focused, onPress }: { name: string; label: string; focused: boolean; onPress: () => void }) {
  const theme = useTheme();
  const active = useState(() => new Animated.Value(focused ? 1 : 0))[0];
  const press = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    Animated.spring(active, { toValue: focused ? 1 : 0, ...SPRING }).start();
  }, [focused, active]);
  const Icon = ICONS[name] ?? Home;
  const color = focused ? theme.colors.primary : theme.colors.textSecondary;
  const lift = active.interpolate({ inputRange: [0, 1], outputRange: [0, -3] });
  const grow = active.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  return (
    <Pressable
      testID={`tab-${name}`}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => Animated.spring(press, { toValue: 0.86, ...SPRING }).start()}
      onPressOut={() => Animated.spring(press, { toValue: 1, ...SPRING }).start()}
      style={styles.tab}
    >
      <Animated.View style={{ alignItems: "center", gap: 3, transform: [{ scale: press }] }}>
        <Animated.View style={{ transform: [{ translateY: lift }, { scale: grow }] }}>
          <Icon size={23} color={color} strokeWidth={focused ? 2.4 : 2} />
        </Animated.View>
        <AppText
          variant="caption"
          numberOfLines={1}
          style={{ color, fontSize: 11.5, lineHeight: 15, fontFamily: focused ? "Inter_700Bold" : "Inter_500Medium" }}
        >
          {label}
        </AppText>
        <Animated.View
          style={[styles.dot, { backgroundColor: theme.colors.primary, opacity: active, transform: [{ scale: active }] }]}
        />
      </Animated.View>
    </Pressable>
  );
}

/** Bouton rond « Nouvelle vente » : il s'enfonce et son « + » tourne d'un quart de tour. */
function NewSaleButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  const dark = theme.scheme === "dark";
  const press = useState(() => new Animated.Value(0))[0];
  const to = (v: number) => Animated.spring(press, { toValue: v, ...SPRING }).start();
  const scale = press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.88] });
  const rotate = press.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "90deg"] });
  return (
    <Animated.View
      style={[
        styles.fab,
        { backgroundColor: theme.colors.primary, transform: [{ scale }], boxShadow: dark ? undefined : "0px 8px 18px rgba(27, 127, 76, 0.35)" },
      ]}
    >
      <Pressable
        testID="tab-new-sale"
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={6}
        onPress={onPress}
        onPressIn={() => to(1)}
        onPressOut={() => to(0)}
        style={styles.fabInner}
      >
        <Animated.View style={{ transform: [{ rotate }] }}>
          <Plus size={28} color={theme.colors.onPrimary} strokeWidth={2.6} />
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 1 },
  fabInner: { flex: 1, alignSelf: "stretch", borderRadius: FAB / 2, alignItems: "center", justifyContent: "center" },
  wrap: { paddingHorizontal: 16, paddingTop: WRAP_TOP },
  bar: { height: BAR_H, borderRadius: RADIUS },
  row: { flex: 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingTop: 6, minHeight: 52 },
  fabRow: { position: "absolute", left: 0, right: 0, top: WRAP_TOP + FAB_Y - FAB / 2, alignItems: "center" },
  fab: {
    width: FAB,
    height: FAB,
    borderRadius: FAB / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
