/**
 * Droits selon la place dans la boutique.
 *
 * - patron (owner) : tout ;
 * - gérant (manager) : tout, sauf l'équipe, le profil et la page publique de la boutique,
 *   l'abonnement, le score de confiance, la tontine et le réglage de la carte de fidélité ;
 * - vendeur (seller) : vend, fait crédit, encaisse, note une dépense, ferme la caisse.
 *   Il n'annule rien, ne fait pas de remise (les promotions des produits s'appliquent
 *   quand même), ne touche ni aux produits ni au stock, ne voit ni les prix d'achat,
 *   ni les bénéfices, ni les rapports, ni les fournisseurs.
 *
 * Le serveur applique les mêmes règles (synchronisation et API) : l'écran ne fait que
 * cacher ce qui serait refusé.
 */
import type { ShopRole } from "@/api/types";

export type { ShopRole };

export type Action =
  | "staff"
  | "shopProfile"
  | "onlineShop"
  | "subscription"
  | "trustScore"
  | "tontine"
  | "reports"
  | "health"
  | "suppliers"
  | "groupOrders"
  | "products"
  | "stockMoves"
  | "cancel"
  | "discount"
  | "loyalty"
  | "profit";

const OWNER_ONLY: ReadonlySet<Action> = new Set(["staff", "shopProfile", "onlineShop", "subscription", "trustScore", "tontine", "loyalty"]);

export function can(role: ShopRole | null | undefined, action: Action): boolean {
  const r = role ?? "owner";
  if (r === "owner") return true;
  // Toutes les actions listées sont fermées au vendeur.
  return r === "manager" && !OWNER_ONLY.has(action);
}

export const isEmployee = (role: ShopRole | null | undefined): boolean => (role ?? "owner") !== "owner";

/** Écrans réservés : préfixe d'adresse → droit nécessaire (garde des routes). */
const ROUTE_ACTIONS: [prefix: string, action: Action][] = [
  ["/employees", "staff"],
  ["/shop-profile", "shopProfile"],
  ["/online-shop", "onlineShop"],
  ["/subscription", "subscription"],
  ["/trust-score", "trustScore"],
  ["/tontine", "tontine"],
  ["/loyalty", "loyalty"],
  ["/reports", "reports"],
  ["/sales", "profit"],
  ["/health", "health"],
  ["/supplier", "suppliers"],
  ["/group-orders", "groupOrders"],
  ["/stock-moves", "stockMoves"],
  ["/restock", "products"],
  ["/prices", "products"],
  ["/expiry", "products"],
  ["/invoices", "reports"],
  ["/broadcast", "reports"],
  ["/monthly", "reports"],
  ["/goal", "reports"],
  // Le vendeur voit la liste du stock, pas les fiches (prix d'achat, réassort, modification).
  ["/product", "products"],
];

export function routeAllowed(role: ShopRole | null | undefined, pathname: string): boolean {
  for (const [prefix, action] of ROUTE_ACTIONS) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return can(role, action);
  }
  return true;
}
