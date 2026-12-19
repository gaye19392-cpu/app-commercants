/**
 * Promotions et remises.
 *
 * - Promotion d'un produit : un prix promo (ex. riz 1 000 F → 900 F), jusqu'à une date
 *   incluse ou sans fin. Elle s'applique toute seule à la vente, pour tout le monde.
 * - Remise sur une vente : en % ou en F sur le total du panier, accordée par le patron ou
 *   le gérant (jamais par un vendeur, le serveur refuse aussi).
 *
 * Le prix payé est enregistré sur la ligne de vente (unit_price), le prix normal à côté
 * (original_price) : changer ou arrêter la promotion ne modifie jamais les ventes passées.
 * Dates AAAA-MM-JJ, heure de Dakar = UTC.
 */
import { addDays } from "./debts";
import { unitPriceFor, wholesaleApplies, type WholesaleProduct } from "./wholesale";

export type PromoProduct = WholesaleProduct & { promoPrice: number | null; promoUntil: string | null };

/** La promotion est-elle en cours aujourd'hui (date de fin incluse) ? */
export function promoActive(p: Pick<PromoProduct, "sellPrice" | "promoPrice" | "promoUntil">, today: string): boolean {
  if (p.promoPrice == null || p.promoPrice >= p.sellPrice) return false;
  return p.promoUntil == null || p.promoUntil >= today;
}

/** Promotion prévue mais terminée : le commerçant peut la relancer ou la retirer. */
export function promoEnded(p: Pick<PromoProduct, "sellPrice" | "promoPrice" | "promoUntil">, today: string): boolean {
  return p.promoPrice != null && p.promoUntil != null && p.promoUntil < today;
}

/** Baisse en %, arrondie (ex. 1 000 → 900 : 10). */
export function promoPercent(sellPrice: number, promoPrice: number): number {
  if (sellPrice <= 0 || promoPrice >= sellPrice) return 0;
  return Math.round(((sellPrice - promoPrice) / sellPrice) * 100);
}

export type LinePrice = {
  unitPrice: number;
  /** Prix normal quand la promotion s'applique (barré), sinon null. */
  originalPrice: number | null;
  kind: "promo" | "wholesale" | null;
};

/**
 * Prix d'une ligne : le plus bas entre la promotion en cours et le prix de gros (s'il
 * s'applique à cette quantité). Le prix de gros n'est pas une remise : pas de prix barré
 * sur le reçu pour lui.
 */
export function linePrice(p: PromoProduct, qty: number, forcedWholesale: boolean, today: string): LinePrice {
  const wholesale = wholesaleApplies(p, qty, forcedWholesale) ? unitPriceFor(p, qty, forcedWholesale) : null;
  const promo = promoActive(p, today) ? p.promoPrice! : null;
  if (promo != null && (wholesale == null || promo <= wholesale)) {
    return { unitPrice: promo, originalPrice: p.sellPrice, kind: "promo" };
  }
  if (wholesale != null) return { unitPrice: wholesale, originalPrice: null, kind: "wholesale" };
  return { unitPrice: p.sellPrice, originalPrice: null, kind: null };
}

export type PromoLength = "1w" | "2w" | "1m" | "none";
export const PROMO_LENGTHS: PromoLength[] = ["1w", "2w", "1m", "none"];
const PROMO_DAYS: Record<PromoLength, number | null> = { "1w": 7, "2w": 14, "1m": 30, none: null };

/** Dernier jour de la promotion (inclus) : « 1 semaine » à partir d'aujourd'hui = 7 jours. */
export function promoUntilFor(length: PromoLength, today: string): string | null {
  const days = PROMO_DAYS[length];
  return days == null ? null : addDays(today, days - 1);
}

export type PromoError = "promo_price" | "promo_not_lower";

/** null : pas d'erreur (promotion cohérente, ou pas de promotion). */
export function promoError(sellPrice: number, promoPrice: number | null): PromoError | null {
  if (promoPrice == null) return null;
  if (!Number.isInteger(promoPrice) || promoPrice <= 0) return "promo_price";
  if (promoPrice >= sellPrice) return "promo_not_lower";
  return null;
}

export type Discount = { kind: "percent" | "amount"; value: number };
export const DISCOUNT_PERCENTS = [5, 10, 15, 20];

/** Remise en F sur un sous-total (arrondie au franc, jamais plus que le sous-total). */
export function discountAmount(subtotal: number, d: Discount | null): number {
  if (!d || subtotal <= 0 || !(d.value > 0)) return 0;
  const raw = d.kind === "percent" ? Math.round((subtotal * Math.min(d.value, 100)) / 100) : Math.round(d.value);
  return Math.min(raw, subtotal);
}

export type DiscountError = "discount_too_big";

/** La vente doit rester payante : une remise de tout le total n'est pas une vente. */
export function discountError(subtotal: number, d: Discount | null): DiscountError | null {
  if (!d || !(d.value > 0)) return null;
  if (d.kind === "percent" ? d.value >= 100 : d.value >= subtotal) return "discount_too_big";
  return null;
}

/** Remises accordées sur des ventes : promotions (prix normal − prix payé) + remises du panier. */
export function discountsGiven(
  sales: { discount: number }[],
  items: { qty: number; unitPrice: number; originalPrice: number | null }[],
): { promos: number; discounts: number; total: number } {
  const promos = items.reduce((sum, i) => sum + (i.originalPrice != null && i.originalPrice > i.unitPrice ? (i.originalPrice - i.unitPrice) * i.qty : 0), 0);
  const discounts = sales.reduce((sum, s) => sum + (s.discount || 0), 0);
  return { promos, discounts, total: promos + discounts };
}
