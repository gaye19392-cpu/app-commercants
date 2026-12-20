/**
 * Bilan du mois : une notification locale le 1er à 9 h, « Votre bilan de novembre est prêt ».
 * Programmée sur le téléphone (sans serveur, marche hors ligne) et reprogrammée à chaque
 * ouverture de l'accueil pour le 1er suivant. La toucher ouvre le bilan, prêt à partager.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { monthKey, monthLabel, nextFirstOfMonth } from "@/domain/monthly";
import { i18n } from "@/i18n";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const ID = "monthly-report";
export const MONTHLY_HOUR = 9;

export type MonthlyReminderResult = "enabled" | "disabled" | "denied" | "unavailable";

export async function refreshMonthlyReminder(ask = false): Promise<MonthlyReminderResult> {
  const { demo, shop } = useSession.getState();
  if (Platform.OS === "web" || demo || !shop) return "unavailable";
  try {
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    if (!useSettings.getState().monthlyReminder) return "disabled";
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return "denied";
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Notifications", importance: 4 });
    }
    const at = nextFirstOfMonth(new Date(), MONTHLY_HOUR);
    // Le mois qui vient de se terminer quand la notification arrive.
    const month = monthKey(at, -1);
    const t = (key: string, vars?: Record<string, string | number>) => i18n.t(key, vars ?? {});
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: i18n.t("monthly.push_title", { month: monthLabel(month, t) }),
        body: i18n.t("monthly.push_body", { shop: shop.name }),
        data: { type: "monthly", month },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: "default" },
    });
    return "enabled";
  } catch {
    return "unavailable";
  }
}
