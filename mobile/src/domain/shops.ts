/** Plusieurs boutiques sur un compte : vue d'ensemble et droit d'en ajouter une. */

export type ShopLite = {
  id: string;
  name: string;
  zone: string | null;
  city: string | null;
  logo: string | null;
  /** Place de l'utilisateur dans cette boutique (patron, gérant, vendeur). */
  role: "owner" | "manager" | "seller";
};
export type ShopDay = { shopId: string; total: number; count: number };
export type ShopCard = ShopLite & { place: string | null; active: boolean; salesToday: number; salesCount: number };

/** Cartes « Mes boutiques » (ordre d'ajout) et total des ventes du jour, toutes boutiques. */
export function shopCards(shops: ShopLite[], days: ShopDay[], activeId: string | null): { cards: ShopCard[]; total: number; count: number } {
  const byShop = new Map(days.map((d) => [d.shopId, d]));
  const cards = shops.map((s) => {
    const day = byShop.get(s.id);
    const place = [s.zone, s.city].filter((p): p is string => Boolean(p && p.trim())).join(", ") || null;
    return { ...s, place, active: s.id === activeId, salesToday: day?.total ?? 0, salesCount: day?.count ?? 0 };
  });
  return {
    cards,
    total: cards.reduce((a, c) => a + c.salesToday, 0),
    count: cards.reduce((a, c) => a + c.salesCount, 0),
  };
}

/** La première boutique est gratuite ; les suivantes font partie de la formule premium. */
export function canAddShop(shopCount: number, premium: boolean): boolean {
  return shopCount === 0 || premium;
}

export type AddShopError = "name_required" | "premium_required" | "need_internet" | "generic";

/** Message à montrer quand l'ajout échoue (erreur de l'API ou du réseau). */
export function addShopError(e: unknown): AddShopError {
  const err = e as { code?: string; status?: number; retryable?: boolean };
  if (err.code === "premium_required") return "premium_required";
  if (err.status === 0 || err.retryable) return "need_internet";
  return "generic";
}
