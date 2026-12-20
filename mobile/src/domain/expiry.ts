/**
 * Dates de péremption. On note la date de chaque lot reçu (lait, yaourt, conserves…). Sans
 * compter le stock lot par lot, on suppose que la boutique vend d'abord ce qui périme en
 * premier : le stock restant du produit appartient donc aux lots qui périment le plus tard.
 * Un lot dont il ne reste rien est considéré comme vendu. Alerte 7 jours avant la date.
 */

export const EXPIRY_SOON_DAYS = 7;

export type Lot = { id: string; productId: string; qty: number; expiresOn: string };
export type LotStatus = "expired" | "soon" | "ok";
export type LotLeft = Lot & { left: number; daysLeft: number; status: LotStatus };

const DAY = 86_400_000;

/** Jours entre aujourd'hui et la date (AAAA-MM-JJ) : 0 le jour même, négatif si passée. */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

export function lotStatus(daysLeft: number): LotStatus {
  return daysLeft < 0 ? "expired" : daysLeft <= EXPIRY_SOON_DAYS ? "soon" : "ok";
}

/**
 * Ce qu'il reste de chaque lot d'un produit : le stock est attribué aux lots qui périment le
 * plus tard. Résultat trié du plus proche au plus lointain.
 */
export function lotsLeft(lots: Lot[], stockQty: number, today: string): LotLeft[] {
  let stock = Math.max(0, stockQty);
  const latestFirst = [...lots].sort((a, b) => b.expiresOn.localeCompare(a.expiresOn));
  const out = latestFirst.map((lot) => {
    const left = Math.min(lot.qty, stock);
    stock -= left;
    const daysLeft = daysUntil(lot.expiresOn, today);
    return { ...lot, left, daysLeft, status: lotStatus(daysLeft) };
  });
  return out.reverse();
}

export type ExpiryProduct = { id: string; name: string; unit: string | null; stockQty: number; buyPrice: number; localPhotoUri?: string | null };

export type ExpiryAlert = {
  product: ExpiryProduct;
  /** Lots encore en stock qui périment dans 7 jours ou moins (ou déjà périmés). */
  lots: LotLeft[];
  qty: number;
  /** Jours avant la date la plus proche (négatif : déjà périmé). */
  daysLeft: number;
  /** Valeur d'achat de ces quantités (ce qu'on perd si on jette). */
  value: number;
};

/** Produits à écouler vite : lots en stock qui périment bientôt, le plus urgent d'abord. */
export function expiryAlerts(products: ExpiryProduct[], lots: Lot[], today: string): ExpiryAlert[] {
  const byProduct = new Map<string, Lot[]>();
  for (const l of lots) byProduct.set(l.productId, [...(byProduct.get(l.productId) ?? []), l]);
  const alerts: ExpiryAlert[] = [];
  for (const product of products) {
    const own = byProduct.get(product.id);
    if (!own) continue;
    const urgent = lotsLeft(own, product.stockQty, today).filter((l) => l.left > 0 && l.status !== "ok");
    if (!urgent.length) continue;
    const qty = urgent.reduce((s, l) => s + l.left, 0);
    alerts.push({ product, lots: urgent, qty, daysLeft: urgent[0]!.daysLeft, value: qty * product.buyPrice });
  }
  return alerts.sort((a, b) => a.daysLeft - b.daysLeft || b.value - a.value);
}

/**
 * Prochain jour où une alerte apparaît (stock inchangé) : aujourd'hui s'il y en a déjà, sinon
 * 7 jours avant la date du prochain lot en stock. null : rien à surveiller.
 */
export function nextAlertDay(products: ExpiryProduct[], lots: Lot[], today: string): string | null {
  if (expiryAlerts(products, lots, today).length) return today;
  const stock = new Map(products.map((p) => [p.id, p.stockQty]));
  const byProduct = new Map<string, Lot[]>();
  for (const l of lots) byProduct.set(l.productId, [...(byProduct.get(l.productId) ?? []), l]);
  let next: string | null = null;
  for (const [productId, own] of byProduct) {
    for (const l of lotsLeft(own, stock.get(productId) ?? 0, today)) {
      if (l.left <= 0) continue;
      const day = addDays(l.expiresOn, -EXPIRY_SOON_DAYS);
      if (!next || day < next) next = day;
    }
  }
  return next;
}

/** « Lait caillé, Yaourt » + nombre de produits en plus (notification). */
export function alertNames(alerts: ExpiryAlert[], max = 3): { names: string; rest: number } {
  return { names: alerts.slice(0, max).map((a) => a.product.name).join(", "), rest: Math.max(0, alerts.length - max) };
}

/** Date saisie « JJ/MM/AAAA » (ou « JJ/MM/AA ») → AAAA-MM-JJ, null si invalide. */
export function parseDateInput(raw: string): string | null {
  const m = /^\s*(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{2}|\d{4})\s*$/.exec(raw);
  if (!m) return null;
  const [d, mo] = [Number(m[1]), Number(m[2])];
  const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** AAAA-MM-JJ → « JJ/MM/AAAA » (pour pré-remplir le champ). */
export const formatDateInput = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
