/**
 * Notifications push (service d'Expo) : nouveau message, nouvelle commande, commande
 * confirmée ou livrée, paiement reçu.
 *
 * L'autorisation est demandée au bon moment (après une action du marketplace, ou depuis
 * Plus › Notifications), jamais au premier lancement. Un toucher sur la notification ouvre
 * l'écran concerné.
 */
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { router } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";

import { api } from "@/api";
import { kvStorage } from "@/lib/storage";
import { config } from "@/lib/config";
import { deviceId, useSession } from "@/store/session";

const ASKED_KEY = "push.asked";

// Notification reçue application ouverte : bandeau + son.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

export type PushResult = "enabled" | "denied" | "unavailable";

/** Demande l'autorisation (si besoin) et enregistre le jeton du téléphone sur le serveur. */
export async function enablePush(): Promise<PushResult> {
  if (Platform.OS === "web" || useSession.getState().demo) return "unavailable";
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Notifications",
        importance: 4, // AndroidImportance.HIGH
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
    kvStorage.setItem(ASKED_KEY, "1");
    if (status !== "granted") return "denied";
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    await api.registerDevice({
      id: deviceId(),
      platform: Platform.OS === "ios" ? "ios" : "android",
      app_version: config.appVersion,
      push_token: token,
    });
    return "enabled";
  } catch {
    // Expo Go sur Android, pas d'internet, simulateur… : sans gravité.
    return "unavailable";
  }
}

/** Après une action du marketplace : propose les notifications une seule fois. */
export function askPushOnce(): void {
  if (kvStorage.getItem(ASKED_KEY) === "1") return;
  void enablePush();
}

/** Déjà autorisées : renvoie le jeton au serveur à chaque ouverture (il peut changer). */
export async function refreshPushToken(): Promise<void> {
  if (Platform.OS === "web" || useSession.getState().demo) return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === "granted") await enablePush();
  } catch {
    // sans gravité
  }
}

type PushData = { type?: string; conversation_id?: string; order_id?: string; customer_id?: string; month?: string };

export function routeFor(data: PushData): { pathname: string; params?: Record<string, string> } | null {
  if (data.type === "message" && data.conversation_id) {
    return { pathname: "/marketplace/chat/[id]", params: { id: data.conversation_id } };
  }
  if (data.type === "order") return { pathname: "/marketplace/orders" };
  if (data.type === "shop_order") return { pathname: "/orders" };
  if (data.type === "subscription") return { pathname: "/subscription" };
  if (data.type === "restock") return { pathname: "/restock" };
  if (data.type === "expiry") return { pathname: "/expiry" };
  if (data.type === "debt_reminders") return { pathname: "/reminders" };
  if (data.type === "monthly") return { pathname: "/monthly", params: data.month ? { month: data.month } : undefined };
  if (data.type === "staff_summary") return { pathname: "/employees/summary" };
  if (data.type === "big_credit" && data.customer_id) return { pathname: "/customer/[id]", params: { id: data.customer_id } };
  return null;
}

/** Ouvre l'écran concerné quand on touche une notification. */
export function useNotificationRouting(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || Platform.OS === "web") return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const target = response && routeFor(response.notification.request.content.data as PushData);
      if (target) router.push(target as never);
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    void refreshPushToken();
    return () => sub.remove();
  }, [enabled]);
}
