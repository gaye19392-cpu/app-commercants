/**
 * Racine : polices, migrations SQLite, thème, langue, session, synchronisation.
 * Les gardes (Stack.Protected) envoient automatiquement l'utilisateur au bon endroit :
 * parcours d'accueil, écran de verrouillage ou application.
 */
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from "@expo-google-fonts/inter";
import { useMigrations } from "drizzle-orm/expo-sqlite/migrator";
import { router, Stack, usePathname } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AppState, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { AppText } from "@/components";
import { hasPin } from "@/auth/pin";
import { db, migrations } from "@/db/client";
import { applyLanguage } from "@/i18n";
import { routeAllowed } from "@/domain/roles";
import { useNotificationRouting } from "@/lib/notifications";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { startSyncController } from "@/sync/controller";
import { ThemeProvider, useTheme } from "@/theme";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Verrouillage automatique après 2 minutes en arrière-plan. */
const LOCK_AFTER_MS = 2 * 60_000;

function Navigator() {
  const theme = useTheme();
  const status = useSession((s) => s.status);
  const locked = useSession((s) => s.locked);
  const shop = useSession((s) => s.shop);
  const step = useSettings((s) => s.onboardingStep);
  const inApp = status === "signedIn" && step === "done" && Boolean(shop);
  useNotificationRouting(inApp && !locked);
  useRoleGuard(inApp && !locked);

  return (
    <>
      <StatusBar style={theme.scheme === "dark" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}>
        <Stack.Protected guard={!inApp && !locked}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>
        <Stack.Protected guard={locked}>
          <Stack.Screen name="lock" options={{ gestureEnabled: false }} />
        </Stack.Protected>
        <Stack.Protected guard={inApp && !locked}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="sales" />
          <Stack.Screen name="sale/new" />
          <Stack.Screen name="sale/split" />
          <Stack.Screen name="cash-closing/index" />
          <Stack.Screen name="cash-closing/history" />
          <Stack.Screen name="health" />
          <Stack.Screen name="expense/new" />
          <Stack.Screen name="debt/credit" />
          <Stack.Screen name="debt/payment" />
          <Stack.Screen name="customer/[id]" />
          <Stack.Screen name="supplier/index" />
          <Stack.Screen name="supplier/[id]" />
          <Stack.Screen name="supplier/new" />
          <Stack.Screen name="supplier/purchase" />
          <Stack.Screen name="supplier/pay" />
          <Stack.Screen name="shops/index" />
          <Stack.Screen name="shops/new" />
          <Stack.Screen name="employees/index" />
          <Stack.Screen name="employees/invite" />
          <Stack.Screen name="employees/summary" />
          <Stack.Screen name="employees/credit-limit" />
          <Stack.Screen name="loyalty" />
          <Stack.Screen name="product/import" />
          <Stack.Screen name="stock-moves/loss" />
          <Stack.Screen name="stock-moves/inventory" />
          <Stack.Screen name="stock-moves/history" />
          <Stack.Screen name="product/[id]" />
          <Stack.Screen name="scan" />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="receipt/[saleId]" />
          <Stack.Screen name="reports" />
          <Stack.Screen name="shop-profile" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="online-shop" />
          <Stack.Screen name="directory" />
          <Stack.Screen name="tontine/index" />
          <Stack.Screen name="tontine/new" />
          <Stack.Screen name="tontine/[id]" />
          <Stack.Screen name="trust-score" />
          <Stack.Screen name="group-orders/index" />
          <Stack.Screen name="group-orders/new" />
          <Stack.Screen name="group-orders/[id]" />
          <Stack.Screen name="restock" />
          <Stack.Screen name="invoices/index" />
          <Stack.Screen name="invoices/edit" />
          <Stack.Screen name="invoices/[id]" />
          <Stack.Screen name="broadcast/index" />
          <Stack.Screen name="broadcast/new" />
          <Stack.Screen name="broadcast/consent" />
          <Stack.Screen name="broadcast/[id]" />
          <Stack.Screen name="monthly" />
          <Stack.Screen name="expiry" />
          <Stack.Screen name="goal" />
          <Stack.Screen name="prices" />
          <Stack.Screen name="reminders" />
          <Stack.Screen name="orders/index" />
          <Stack.Screen name="orders/[id]" />
          <Stack.Screen name="trainings/index" />
          <Stack.Screen name="trainings/[id]" />
          <Stack.Screen name="badges" />
          <Stack.Screen name="subscription" />
          <Stack.Screen name="marketplace/index" />
          <Stack.Screen name="marketplace/[id]" />
          <Stack.Screen name="marketplace/publish" />
          <Stack.Screen name="marketplace/orders" />
          <Stack.Screen name="marketplace/chat/[id]" />
          <Stack.Screen name="marketplace/order/[id]" />
          <Stack.Screen name="delete-account" />
        </Stack.Protected>
        {/* Rejoindre l'équipe d'un patron : depuis l'inscription (sans boutique) ou « Mes boutiques ». */}
        <Stack.Protected guard={status === "signedIn" && !locked}>
          <Stack.Screen name="join" />
        </Stack.Protected>
        <Stack.Screen name="privacy" options={{ presentation: "modal" }} />
      </Stack>
    </>
  );
}

/**
 * Un employé n'ouvre pas les écrans réservés (lien de notification, retour arrière, rôle
 * changé pendant que l'écran était ouvert) : retour à l'accueil.
 */
function useRoleGuard(active: boolean) {
  const role = useSession((s) => s.shop?.role ?? "owner");
  const pathname = usePathname();
  useEffect(() => {
    if (active && !routeAllowed(role, pathname)) router.dismissTo("/");
  }, [active, role, pathname]);
}

function Boot() {
  const theme = useTheme();
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const { success: migrated, error: migrationError } = useMigrations(db, migrations);
  const [sessionReady, setSessionReady] = useState(false);
  const language = useSettings((s) => s.language);
  const backgroundSince = useRef<number | null>(null);

  useEffect(() => applyLanguage(language), [language]);

  useEffect(() => {
    if (!migrated) return;
    void useSession.getState().init().finally(() => setSessionReady(true));
    return startSyncController();
  }, [migrated]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") backgroundSince.current = Date.now();
      if (state === "active" && backgroundSince.current) {
        const away = Date.now() - backgroundSince.current;
        backgroundSince.current = null;
        if (away > LOCK_AFTER_MS && useSession.getState().status === "signedIn") {
          void hasPin().then((pin) => pin && useSession.getState().lock());
        }
      }
    });
    return () => sub.remove();
  }, []);

  const ready = fontsLoaded && migrated && sessionReady;
  useEffect(() => {
    if (ready || migrationError) void SplashScreen.hideAsync().catch(() => undefined);
  }, [ready, migrationError]);

  if (migrationError) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, backgroundColor: theme.colors.background }}>
        <AppText variant="h2">Erreur de démarrage</AppText>
        <AppText color="textSecondary">{migrationError.message}</AppText>
      </View>
    );
  }
  if (!ready) return null;
  return <Navigator />;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <Boot />
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
