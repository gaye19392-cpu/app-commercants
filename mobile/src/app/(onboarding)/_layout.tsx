import { Stack } from "expo-router";

import { useTheme } from "@/theme";

export const unstable_settings = { initialRouteName: "start" };

export default function OnboardingLayout() {
  const theme = useTheme();
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }} />
  );
}
