/**
 * Rappel du matin (réassort) : une notification locale chaque jour à 8 h, « 3 produits à
 * racheter : Riz, Sucre, Huile ». Programmée sur le téléphone (aucun serveur, marche sans
 * internet) et recalculée à chaque ouverture de l'application. Rien à racheter : pas de
 * notification. La toucher ouvre la liste, prête à partir chez les fournisseurs.
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { loadRestock } from "@/data/restock";
import { reminderNames } from "@/domain/restock";
import { i18n } from "@/i18n";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const ID = "restock-morning";
export const RESTOCK_HOUR = 8;

export type RestockReminderResult = "enabled" | "disabled" | "denied" | "unavailable";

/**
 * Reprogramme (ou retire) le rappel. `ask` : demande l'autorisation des notifications
 * (seulement quand la personne vient d'activer le rappel).
 */
export async function refreshRestockReminder(ask = false): Promise<RestockReminderResult> {
  const { demo, shop } = useSession.getState();
  if (Platform.OS === "web" || demo || !shop) return "unavailable";
  try {
    await Notifications.cancelScheduledNotificationAsync(ID).catch(() => undefined);
    if (!useSettings.getState().restockReminder) return "disabled";
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted" && ask) ({ status } = await Notifications.requestPermissionsAsync());
    if (status !== "granted") return "denied";
    const lines = loadRestock(shop.id);
    if (!lines.length) return "enabled";
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Notifications", importance: 4 });
    }
    const { names, rest } = reminderNames(lines);
    await Notifications.scheduleNotificationAsync({
      identifier: ID,
      content: {
        title: i18n.t("restock.push_title", { count: lines.length }),
        body: rest > 0 ? i18n.t("restock.push_body_more", { names, count: rest }) : i18n.t("restock.push_body", { names }),
        data: { type: "restock" },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DAILY, hour: RESTOCK_HOUR, minute: 0, channelId: "default" },
    });
    return "enabled";
  } catch {
    return "unavailable";
  }
}
