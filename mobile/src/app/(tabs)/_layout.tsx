import { Tabs } from "expo-router";

import { BadgeWatcher, TabBar } from "@/components";
import { useTheme } from "@/theme";

export default function TabsLayout() {
  const theme = useTheme();
  return (
    <>
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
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
