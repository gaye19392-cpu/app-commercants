/** Formule de l'abonnement, lisible hors ligne à partir de la dernière réponse du serveur. */
import type { SubscriptionOut } from "@/api";

export const PREMIUM_FEATURES = ["sms_reminders", "multi_shop", "staff"] as const;

/** Premium tant que la période payée (ou d'essai) n'est pas terminée, même sans internet. */
export function isPremium(sub: Pick<SubscriptionOut, "plan" | "current_period_end"> | null, now = new Date()): boolean {
  if (!sub || sub.plan !== "premium" || !sub.current_period_end) return false;
  return Date.parse(sub.current_period_end) > now.getTime();
}

/** Jours restants (arrondis au-dessus), 0 si terminé. */
export function daysLeft(end: string | null, now = new Date()): number {
  if (!end) return 0;
  return Math.max(0, Math.ceil((Date.parse(end) - now.getTime()) / 86_400_000));
}

/** Économie de l'abonnement annuel par rapport à 12 mois. */
export function yearlySaving(prices: { month: number; year: number }): number {
  return Math.max(0, prices.month * 12 - prices.year);
}
