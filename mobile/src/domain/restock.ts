/**
 * Réassort : quels produits racheter, combien, chez quel fournisseur.
 *
 * Règle (simple et expliquée à l'écran) :
 * - vitesse de vente = quantité vendue sur les 14 derniers jours ÷ 14 ;
 * - un produit est à racheter s'il reste moins de 7 jours de vente, ou si le stock est
 *   au seuil d'alerte (ou en dessous) ;
 * - quantité conseillée = de quoi tenir 14 jours (au moins le seuil + 1), moins le stock.
 */
export const WINDOW_DAYS = 14;
export const ALERT_DAYS = 7;
export const COVER_DAYS = 14;

export type RestockProduct = {
  id: string;
  name: string;
  unit: string | null;
  stockQty: number;
  lowStockThreshold: number;
  buyPrice: number;
  supplierId: string | null;
  /** Quantité vendue sur les WINDOW_DAYS derniers jours (ventes annulées exclues). */
  sold: number;
};

export type RestockLine = {
  productId: string;
  name: string;
  unit: string | null;
  stock: number;
  sold: number;
  /** Jours de vente qui restent au rythme actuel ; null : rien vendu sur la période. */
  daysLeft: number | null;
  qty: number;
  buyPrice: number;
  supplierId: string | null;
};

export type SupplierInfo = { id: string; name: string; phone: string | null };

export type RestockGroup = {
  /** null : produits sans fournisseur habituel. */
  supplier: SupplierInfo | null;
  lines: RestockLine[];
};

export function restockLine(p: RestockProduct): RestockLine | null {
  const stock = Math.max(p.stockQty, 0);
  const perDay = p.sold / WINDOW_DAYS;
  const daysLeft = perDay > 0 ? stock / perDay : null;
  const low = p.lowStockThreshold > 0 && p.stockQty <= p.lowStockThreshold;
  const fast = daysLeft !== null && daysLeft < ALERT_DAYS;
  if (!low && !fast) return null;
  const target = Math.max(Math.ceil(perDay * COVER_DAYS), p.lowStockThreshold + 1);
  return {
    productId: p.id,
    name: p.name,
    unit: p.unit,
    stock: p.stockQty,
    sold: p.sold,
    daysLeft: daysLeft === null ? null : Math.floor(daysLeft),
    qty: Math.max(target - stock, 1),
    buyPrice: p.buyPrice,
    supplierId: p.supplierId,
  };
}

/** Produits à racheter, les plus urgents d'abord (rupture, puis jours restants, puis nom). */
export function restockLines(items: RestockProduct[]): RestockLine[] {
  const urgency = (l: RestockLine) => (l.stock <= 0 ? -1 : (l.daysLeft ?? ALERT_DAYS));
  return items
    .map(restockLine)
    .filter((l): l is RestockLine => l !== null)
    .sort((a, b) => urgency(a) - urgency(b) || a.name.localeCompare(b.name, "fr"));
}

/** Regroupe par fournisseur habituel (connu) ; les autres produits à la fin. */
export function groupBySupplier(lines: RestockLine[], suppliers: SupplierInfo[]): RestockGroup[] {
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  const groups = new Map<string, RestockGroup>();
  for (const line of lines) {
    const supplier = (line.supplierId && byId.get(line.supplierId)) || null;
    const key = supplier?.id ?? "";
    const group = groups.get(key) ?? { supplier, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) =>
    !a.supplier ? 1 : !b.supplier ? -1 : a.supplier.name.localeCompare(b.supplier.name, "fr"),
  );
}

/** Coût estimé (prix d'achat × quantité), avec les quantités modifiées à l'écran. */
export function restockCost(lines: RestockLine[], qtys: Record<string, number> = {}): number {
  return lines.reduce((sum, l) => sum + l.buyPrice * (qtys[l.productId] ?? l.qty), 0);
}

/** Message prêt à envoyer au fournisseur (WhatsApp ou SMS). */
export function restockMessage(shopName: string, supplierName: string | null, lines: RestockLine[], qtys: Record<string, number> = {}): string {
  const rows = lines
    .map((l) => ({ l, qty: qtys[l.productId] ?? l.qty }))
    .filter((r) => r.qty > 0)
    .map((r) => `- ${r.qty}${r.l.unit ? ` ${r.l.unit}` : ""} × ${r.l.name}`)
    .join("\n");
  const hello = supplierName ? `Bonjour ${supplierName},` : "Bonjour,";
  return `${hello} voici la commande de ${shopName} :\n${rows}\nMerci de me dire le prix et quand je peux passer.`;
}

/** Notification du matin : les premiers produits, et combien d'autres. */
export function reminderNames(lines: RestockLine[], max = 3): { names: string; rest: number } {
  return { names: lines.slice(0, max).map((l) => l.name).join(", "), rest: Math.max(lines.length - max, 0) };
}
