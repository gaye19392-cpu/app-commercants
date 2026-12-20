/**
 * Prix d'achat qui changent : chaque changement de prix d'un produit est gardé. Quand le
 * prix d'achat monte sans que le prix de vente suive, la marge baisse : l'application le
 * signale et propose un nouveau prix de vente (même marge en francs, ou même pourcentage).
 */

export type PriceSource = "edit" | "restock" | "import";

export type PriceChange = {
  id: string;
  productId: string;
  oldBuy: number;
  newBuy: number;
  oldSell: number;
  newSell: number;
  source: PriceSource;
  supplierId: string | null;
  changedAt: string;
};

/** Alerte visible pendant 60 jours après la hausse. */
export const MARGIN_ALERT_DAYS = 60;

/** Pourcentage de variation (arrondi), null si l'ancien prix était 0. */
export function percentChange(from: number, to: number): number | null {
  if (from <= 0) return null;
  return Math.round(((to - from) / from) * 100);
}

/** Prix « rond » au-dessus : 25 F sous 1 000 F, 50 F sous 10 000 F, 100 F sous 100 000 F, puis 500 F. */
export function roundPrice(n: number): number {
  const step = n < 1000 ? 25 : n < 10_000 ? 50 : n < 100_000 ? 100 : 500;
  return Math.ceil(n / step) * step;
}

export type SellSuggestion = { kind: "same_margin" | "same_percent"; price: number; margin: number };

/**
 * Nouveaux prix de vente proposés après un changement de prix d'achat : garder la même
 * marge en francs, ou le même pourcentage. Seulement s'ils sont plus hauts que le prix actuel.
 */
export function sellSuggestions(oldBuy: number, oldSell: number, newBuy: number, currentSell = oldSell): SellSuggestion[] {
  if (newBuy <= oldBuy || oldSell <= oldBuy) return [];
  const sameMargin = roundPrice(newBuy + (oldSell - oldBuy));
  const samePercent = oldBuy > 0 ? roundPrice((newBuy * oldSell) / oldBuy) : sameMargin;
  const list: SellSuggestion[] = [{ kind: "same_margin", price: sameMargin, margin: sameMargin - newBuy }];
  if (samePercent !== sameMargin) list.push({ kind: "same_percent", price: samePercent, margin: samePercent - newBuy });
  return list.filter((s) => s.price > currentSell);
}

export type AlertProduct = { id: string; name: string; buyPrice: number; sellPrice: number; supplierId: string | null };

export type MarginAlert = {
  product: AlertProduct;
  change: PriceChange;
  marginBefore: number;
  marginNow: number;
  buyPercent: number | null;
  suggestions: SellSuggestion[];
};

/** Dernier changement de chaque produit (le plus récent). */
export function latestByProduct(changes: PriceChange[]): Map<string, PriceChange> {
  const map = new Map<string, PriceChange>();
  for (const c of changes) {
    const prev = map.get(c.productId);
    if (!prev || c.changedAt > prev.changedAt) map.set(c.productId, c);
  }
  return map;
}

/**
 * Produits dont la marge a baissé : le dernier changement est une hausse du prix d'achat,
 * les prix du produit n'ont pas bougé depuis, la marge est plus petite qu'avant, la hausse
 * date de moins de 60 jours et l'alerte n'a pas été écartée (« Garder mon prix »).
 */
export function marginAlerts(products: AlertProduct[], changes: PriceChange[], dismissed: readonly string[], now = new Date()): MarginAlert[] {
  const latest = latestByProduct(changes);
  const since = new Date(now.getTime() - MARGIN_ALERT_DAYS * 86_400_000).toISOString();
  const out: MarginAlert[] = [];
  for (const product of products) {
    const c = latest.get(product.id);
    if (!c || c.newBuy <= c.oldBuy || c.changedAt < since || dismissed.includes(c.id)) continue;
    if (product.buyPrice !== c.newBuy || product.sellPrice !== c.newSell) continue;
    const marginBefore = c.oldSell - c.oldBuy;
    const marginNow = c.newSell - c.newBuy;
    if (marginNow >= marginBefore) continue;
    out.push({ product, change: c, marginBefore, marginNow, buyPercent: percentChange(c.oldBuy, c.newBuy), suggestions: sellSuggestions(c.oldBuy, c.oldSell, c.newBuy, c.newSell) });
  }
  // Les plus touchés d'abord (marge perdue par unité).
  return out.sort((a, b) => b.marginBefore - b.marginNow - (a.marginBefore - a.marginNow));
}

/**
 * Ligne d'historique à écrire si un prix a changé (null sinon). Les prix promo et de gros
 * ne comptent pas : seuls le prix d'achat et le prix de vente normal.
 */
export function priceChangeOf(
  before: { buyPrice: number; sellPrice: number },
  after: { buyPrice: number; sellPrice: number },
): { oldBuy: number; newBuy: number; oldSell: number; newSell: number } | null {
  if (before.buyPrice === after.buyPrice && before.sellPrice === after.sellPrice) return null;
  return { oldBuy: before.buyPrice, newBuy: after.buyPrice, oldSell: before.sellPrice, newSell: after.sellPrice };
}
