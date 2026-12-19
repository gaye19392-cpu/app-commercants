/**
 * Rappel du soir (patron) : une notification locale chaque jour à 20 h, « Le résumé de votre
 * équipe est prêt ». Elle est programmée sur le téléphone : rien à faire côté serveur, et
 * elle arrive même sans internet. La toucher ouvre le résumé, prêt à partir sur WhatsApp.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { i18n } from "@/i18n";
import { useSession } from "@/store/session";

const ID = "staff-summary";
export const REMINDER_HOUR = 20;

export type ReminderResult = "enabled" | "disabled" | "denied" | "unavailable";

export async function setStaffReminder(on: boolean): Promise<ReminderResult> {
  if (Platform.OS === "web" || useSession.getState().demo) return "unavailable";
  try {
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    if (!on) return "disabled";
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Notifications", importance: 4 });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return "denied";
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: i18n.t("staff.reminder_push_title"),
        body: i18n.t("staff.reminder_push_body"),
        data: { type: "staff_summary" },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: REMINDER_HOUR, minute: 0, channelId: "default" },
    });
    return "enabled";
  } catch {
    return "unavailable";
  }
}
