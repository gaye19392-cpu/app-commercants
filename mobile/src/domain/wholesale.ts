/**
 * Prix de gros : un second prix unitaire, appliqué dès une quantité minimum dans une vente
 * (ex. riz 900 F l'unité, 850 F dès 10). Le commerçant peut aussi l'appliquer à un revendeur
 * quelle que soit la quantité (« Vente en gros »).
 *
 * Le prix appliqué est enregistré sur la ligne de vente : changer le prix de gros plus tard
 * ne modifie jamais les ventes passées.
 */

export type WholesaleProduct = {
  sellPrice: number;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
};

export function hasWholesale(p: WholesaleProduct): p is WholesaleProduct & { wholesalePrice: number; wholesaleMinQty: number } {
  return p.wholesalePrice != null && p.wholesaleMinQty != null;
}

/** Le prix de gros s'applique-t-il à cette quantité ? `forced` : vente à un revendeur. */
export function wholesaleApplies(p: WholesaleProduct, qty: number, forced = false): boolean {
  if (!hasWholesale(p) || qty <= 0) return false;
  return forced || qty >= p.wholesaleMinQty;
}

/** Prix unitaire à appliquer pour cette quantité. */
export function unitPriceFor(p: WholesaleProduct, qty: number, forced = false): number {
  return wholesaleApplies(p, qty, forced) ? p.wholesalePrice! : p.sellPrice;
}

/** Combien d'unités manquent pour passer au prix de gros (null : sans objet). */
export function unitsToWholesale(p: WholesaleProduct, qty: number): number | null {
  if (!hasWholesale(p) || qty <= 0 || qty >= p.wholesaleMinQty) return null;
  return p.wholesaleMinQty - qty;
}

export type WholesaleError = "wholesale_incomplete" | "wholesale_price" | "wholesale_min_qty" | "wholesale_not_lower";

export const WHOLESALE_MIN_QTY = 2;

/** null : pas d'erreur (prix de gros complet et cohérent, ou absent). */
export function wholesaleError(sellPrice: number, wholesalePrice: number | null, wholesaleMinQty: number | null): WholesaleError | null {
  if (wholesalePrice == null && wholesaleMinQty == null) return null;
  if (wholesalePrice == null || wholesaleMinQty == null) return "wholesale_incomplete";
  if (!Number.isInteger(wholesalePrice) || wholesalePrice <= 0) return "wholesale_price";
  if (!Number.isInteger(wholesaleMinQty) || wholesaleMinQty < WHOLESALE_MIN_QTY) return "wholesale_min_qty";
  if (wholesalePrice >= sellPrice) return "wholesale_not_lower";
  return null;
}
