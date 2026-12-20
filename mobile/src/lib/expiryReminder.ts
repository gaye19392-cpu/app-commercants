/**
 * Alerte péremption : une notification locale à 8 h, « 2 produits à écouler vite : Lait
 * caillé, Yaourt ». Programmée sur le téléphone (sans serveur, hors ligne) pour le prochain
 * jour où un lot en stock entre dans ses 7 derniers jours, et recalculée à chaque ouverture
 * de l'accueil. La toucher ouvre la liste, avec promo ou perte en un geste.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { expiryQueries, loadExpiry } from "@/data/expiry";
import { todayIso } from "@/domain/debts";
import { addDays, alertNames, expiryAlerts } from "@/domain/expiry";
import { i18n } from "@/i18n";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const ID = "expiry-morning";
export const EXPIRY_HOUR = 8;

export type ExpiryReminderResult = "enabled" | "disabled" | "denied" | "unavailable";

export async function refreshExpiryReminder(ask = false): Promise<ExpiryReminderResult> {
  const { demo, shop } = useSession.getState();
  if (Platform.OS === "web" || demo || !shop) return "unavailable";
  try {
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    if (!useSettings.getState().expiryReminder) return "disabled";
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return "denied";
    const now = new Date();
    const today = todayIso();
    const { nextDay } = loadExpiry(shop.id, today);
    if (!nextDay) return "enabled";
    // Aujourd'hui si 8 h n'est pas passé, sinon le prochain jour d'alerte (au plus tôt demain).
    const day = nextDay === today && now.getUTCHours() >= EXPIRY_HOUR ? addDays(today, 1) : nextDay;
    const q = expiryQueries(shop.id);
    const alerts = expiryAlerts(q.products.all(), q.lots.all(), day);
    if (!alerts.length) return "enabled";
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Notifications", importance: 4 });
    }
    const { names, rest } = alertNames(alerts);
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: i18n.t("expiry.push_title", { count: alerts.length }),
        body: rest > 0 ? i18n.t("expiry.push_body_more", { names, count: rest }) : i18n.t("expiry.push_body", { names }),
        data: { type: "expiry" },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(`${day}T0${EXPIRY_HOUR}:00:00Z`), channelId: "default" },
    });
    return "enabled";
  } catch {
    return "unavailable";
  }
}
