import { Tabs } from "expo-router";
import { useEffect } from "react";

import { BadgeWatcher, TabBar } from "@/components";
import { useSubscription } from "@/store/subscription";
import { useTheme } from "@/theme";

export default function TabsLayout() {
  const theme = useTheme();
  // Formule à jour à chaque ouverture (sans internet : la dernière connue reste valable).
  useEffect(() => {
    useSubscription.getState().refresh().catch(() => undefined);
  }, []);
  return (
    <>
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{
          headerShown: false,
          // L'écran glisse légèrement vers la gauche ou la droite en changeant d'onglet.
          animation: "shift",
          sceneStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="debts" />
        <Tabs.Screen name="stock" />
        <Tabs.Screen name="more" />
      </Tabs>
      <BadgeWatcher />
    </>
  );
}
