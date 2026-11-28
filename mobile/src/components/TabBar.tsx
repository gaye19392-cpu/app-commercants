import type { BottomTabBarProps } from "expo-router/tabs";
import { ClipboardList, Home, MoreHorizontal, Package, ShoppingBag, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";

const ICONS: Record<string, LucideIcon> = {
  index: Home,
  sales: ShoppingBag,
  debts: ClipboardList,
  stock: Package,
  more: MoreHorizontal,
};
const LABELS: Record<string, string> = {
  index: "tabs.home",
  sales: "tabs.sales",
  debts: "tabs.debts",
  stock: "tabs.stock",
  more: "tabs.more",
};

/** Barre du bas : Accueil, Ventes, Dettes, Stock, Plus (onglet actif sur fond vert doux). */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.border,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const Icon = ICONS[route.name] ?? Home;
        const label = t(LABELS[route.name] ?? route.name);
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
            style={[
              styles.tab,
              { borderRadius: theme.radius.md, backgroundColor: focused ? theme.colors["primarySoft"] : "transparent" },
            ]}
          >
            <Icon size={22} color={focused ? theme.colors.primary : theme.colors["textSecondary"]} />
            <AppText variant="caption" color={focused ? "primary" : "textSecondary"} numberOfLines={1}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, paddingHorizontal: 8, gap: 4 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52, gap: 2 },
});
