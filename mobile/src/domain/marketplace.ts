/** Règles du marketplace côté téléphone (mêmes règles que le serveur). */
import type { MarketCategory, MarketCondition, MarketOrder, OrderStatus } from "@/api";

export const CATEGORIES: MarketCategory[] = ["fashion", "home", "electronics", "food", "beauty", "other"];
export const CONDITIONS: MarketCondition[] = ["new", "like_new", "good", "used"];
export const MAX_PHOTOS = 5;

/** « il y a 2 h » : minutes, heures, jours, puis date. */
export function timeAgo(iso: string, now = new Date()): { unit: "now" | "min" | "h" | "d" | "date"; value: number } {
  const minutes = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (minutes < 1) return { unit: "now", value: 0 };
  if (minutes < 60) return { unit: "min", value: minutes };
  if (minutes < 60 * 24) return { unit: "h", value: Math.floor(minutes / 60) };
  if (minutes < 60 * 24 * 7) return { unit: "d", value: Math.floor(minutes / (60 * 24)) };
  return { unit: "date", value: 0 };
}

/** Actions possibles sur une commande (le serveur applique les mêmes règles). */
export function orderActions(order: Pick<MarketOrder, "my_role" | "status">): Exclude<OrderStatus, "pending" | "unpaid">[] {
  if (order.my_role === "seller") {
    if (order.status === "pending") return ["confirmed", "cancelled"];
    if (order.status === "confirmed") return ["completed", "cancelled"];
    return [];
  }
  return order.status === "pending" || order.status === "unpaid" ? ["cancelled"] : [];
}

export type ListingForm = {
  title: string;
  category: MarketCategory | null;
  condition: MarketCondition | null;
  price: string;
  city: string;
  legal: boolean;
  cashOnDelivery: boolean;
};

/** Ce qui manque pour publier (vide = prêt). Un brouillon n'exige que le titre. */
export function missingForPublish(f: ListingForm): ("title" | "category" | "condition" | "price" | "city" | "payment" | "legal")[] {
  const missing: ("title" | "category" | "condition" | "price" | "city" | "payment" | "legal")[] = [];
  if (f.title.trim().length < 3) missing.push("title");
  if (!f.category) missing.push("category");
  if (!f.condition) missing.push("condition");
  if (!(Number(f.price) > 0)) missing.push("price");
  if (f.city.trim().length < 2) missing.push("city");
  if (!f.cashOnDelivery) missing.push("payment");
  if (!f.legal) missing.push("legal");
  return missing;
}

/** Repère les messages qui ressemblent à un code secret ou à une demande de code. */
export function looksLikeSecret(body: string): boolean {
  return /\b(code|pin|mot de passe|otp)\b/i.test(body) && /\d{4,}/.test(body);
}
