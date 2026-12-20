/**
 * Rappels de dettes du matin : une notification locale chaque jour à 9 h, « 3 clients à
 * relancer · 45 000 F ». Programmée sur le téléphone (aucun serveur, marche sans internet)
 * et recalculée à chaque ouverture de l'accueil. Personne à relancer : pas de notification.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { loadDebtReminders } from "@/data/debtReminders";
import { i18n } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const ID = "debt-reminders-morning";
export const DEBT_REMINDER_HOUR = 9;

export type DebtReminderResult = "enabled" | "disabled" | "denied" | "unavailable";

export async function refreshDebtReminder(ask = false): Promise<DebtReminderResult> {
  const { demo, shop } = useSession.getState();
  if (Platform.OS === "web" || demo || !shop) return "unavailable";
  try {
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    if (!useSettings.getState().debtReminder) return "disabled";
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return "denied";
    const { toRemind, lateTotal } = loadDebtReminders(shop.id);
    if (!toRemind.length) return "enabled";
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Notifications", importance: 4 });
    }
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: i18n.t("reminders.push_title", { count: toRemind.length, amount: formatAmount(lateTotal) }),
        body: i18n.t("reminders.push_body", { names: toRemind.slice(0, 3).map((c) => c.name).join(", ") }),
        data: { type: "debt_reminders" },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: DEBT_REMINDER_HOUR, minute: 0, channelId: "default" },
    });
    return "enabled";
  } catch {
    return "unavailable";
  }
}
