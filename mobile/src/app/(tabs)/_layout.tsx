import { Tabs } from "expo-router";
import { useEffect } from "react";

import { BadgeWatcher, TabBar } from "@/components";
import { useSubscription } from "@/store/subscription";
import { ForceScheme, useTheme } from "@/theme";

export default function TabsLayout() {
  const theme = useTheme();
  // Formule à jour à chaque ouverture (sans internet : la dernière connue reste valable).
  useEffect(() => {
    useSubscription.getState().refresh().catch(() => undefined);
  }, []);
  return (
    <>
      <Tabs
        // L'accueil est toujours sombre : la barre d'onglets aussi quand il est affiché.
        tabBar={(props) =>
          props.state.routes[props.state.index]?.name === "index" ? (
            <ForceScheme scheme="dark">
              <TabBar {...props} />
            </ForceScheme>
          ) : (
            <TabBar {...props} />
          )
        }
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: theme.colors.background },
        }}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="sales" />
        <Tabs.Screen name="debts" />
        <Tabs.Screen name="stock" />
        <Tabs.Screen name="more" />
      </Tabs>
      <BadgeWatcher />
    </>
  );
}
