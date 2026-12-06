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

/**
 * Barre du bas flottante : une pilule blanche détachée du bord. L'onglet actif a son icône
 * sur une capsule verte ; chaque onglet garde son libellé (lisible sans deviner l'icône).
 */
export function TabBar({ state, navigateToTab }: BottomTabBarProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: theme.colors.background, paddingHorizontal: 12, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 10) }}>
      <View style={[styles.bar, { backgroundColor: theme.colors.surface, ...theme.shadow("md") }]}>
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
              style={styles.tab}
            >
              <View style={[styles.capsule, { backgroundColor: focused ? theme.colors.primary : "transparent" }]}>
                <Icon size={21} color={focused ? theme.colors.onPrimary : theme.colors.textSecondary} strokeWidth={focused ? 2.3 : 2} />
              </View>
              <AppText
                variant="caption"
                color={focused ? "text" : "textSecondary"}
                numberOfLines={1}
                style={{ fontSize: 11, lineHeight: 14, fontFamily: focused ? "Inter_700Bold" : "Inter_500Medium" }}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderRadius: 32, paddingVertical: 8, paddingHorizontal: 6 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52, gap: 3 },
  capsule: { width: 52, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
