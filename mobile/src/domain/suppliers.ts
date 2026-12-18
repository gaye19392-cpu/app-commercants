/**
 * Fournisseurs : ce que le commerçant leur doit.
 *
 * - Un achat (marchandise reçue) augmente la dette envers le fournisseur.
 * - Un paiement est une dépense « marchandise » liée au fournisseur : elle sort de la caisse
 *   et compte dans le bénéfice comme toute dépense. Il la diminue.
 * - Annuler crée une écriture inverse (reverses_id) : la paire ne compte plus.
 * - Payer plus que les achats donne une avance (dû négatif), utile quand on paie d'abord.
 */

export type PurchaseRow = {
  id: string;
  supplierId: string;
  amount: number;
  at: string;
  note: string | null;
  reversesId: string | null;
};

export type SupplierPaymentRow = PurchaseRow & { method: "cash" | "wave" | "orange_money" | null };

export type SupplierBalance = { purchased: number; paid: number; owed: number; lastAt: string | null };

/** Écritures qui comptent : ni les annulations, ni les écritures annulées. */
export function effective<T extends { id: string; reversesId: string | null }>(rows: T[]): T[] {
  const cancelled = new Set(rows.filter((r) => r.reversesId).map((r) => r.reversesId!));
  return rows.filter((r) => !r.reversesId && !cancelled.has(r.id));
}

/** Achats, paiements et reste dû, par fournisseur. */
export function supplierBalances(purchases: PurchaseRow[], payments: SupplierPaymentRow[]): Map<string, SupplierBalance> {
  const out = new Map<string, SupplierBalance>();
  const get = (id: string) => {
    let b = out.get(id);
    if (!b) out.set(id, (b = { purchased: 0, paid: 0, owed: 0, lastAt: null }));
    return b;
  };
  for (const p of effective(purchases)) {
    const b = get(p.supplierId);
    b.purchased += p.amount;
    if (!b.lastAt || p.at > b.lastAt) b.lastAt = p.at;
  }
  for (const p of effective(payments)) {
    const b = get(p.supplierId);
    b.paid += p.amount;
    if (!b.lastAt || p.at > b.lastAt) b.lastAt = p.at;
  }
  for (const b of out.values()) b.owed = b.purchased - b.paid;
  return out;
}

export type SupplierLine = { id: string; name: string; phone: string | null } & SupplierBalance;

/** Liste des fournisseurs : ceux à qui on doit le plus en premier, puis les plus récents. */
export function supplierBook(
  list: { id: string; name: string; phone: string | null }[],
  balances: Map<string, SupplierBalance>,
): { lines: SupplierLine[]; totalOwed: number; owedCount: number } {
  const lines = list.map((s) => ({ ...s, ...(balances.get(s.id) ?? { purchased: 0, paid: 0, owed: 0, lastAt: null }) }));
  lines.sort(
    (a, b) =>
      Math.max(b.owed, 0) - Math.max(a.owed, 0) ||
      (b.lastAt ?? "").localeCompare(a.lastAt ?? "") ||
      a.name.localeCompare(b.name, "fr"),
  );
  const owing = lines.filter((l) => l.owed > 0);
  return { lines, totalOwed: owing.reduce((s, l) => s + l.owed, 0), owedCount: owing.length };
}

export type SupplierHistoryItem = {
  id: string;
  kind: "purchase" | "payment";
  amount: number;
  at: string;
  note: string | null;
  method: SupplierPaymentRow["method"];
  /** Écriture annulée (affichée barrée) ; les écritures d'annulation ne sont pas listées. */
  cancelled: boolean;
};

/** Historique d'un fournisseur, le plus récent en premier. */
export function supplierHistory(purchases: PurchaseRow[], payments: SupplierPaymentRow[]): SupplierHistoryItem[] {
  const items: SupplierHistoryItem[] = [];
  const add = (rows: PurchaseRow[], kind: SupplierHistoryItem["kind"]) => {
    const cancelled = new Set(rows.filter((r) => r.reversesId).map((r) => r.reversesId!));
    for (const r of rows) {
      if (r.reversesId) continue;
      items.push({
        id: r.id,
        kind,
        amount: r.amount,
        at: r.at,
        note: r.note,
        method: kind === "payment" ? ((r as SupplierPaymentRow).method ?? "cash") : null,
        cancelled: cancelled.has(r.id),
      });
    }
  };
  add(purchases, "purchase");
  add(payments, "payment");
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

/** Note enregistrée avec un paiement : le nom du fournisseur reste lisible dans les rapports. */
export function paymentNote(supplierName: string, note?: string | null): string {
  const extra = note?.trim();
  return (extra ? `${supplierName} · ${extra}` : supplierName).slice(0, 200);
}

/** Note saisie par l'utilisateur, retrouvée à partir de la note enregistrée. */
export function userNote(supplierName: string, stored: string | null): string | null {
  if (!stored || stored === supplierName) return null;
  return stored.startsWith(`${supplierName} · `) ? stored.slice(supplierName.length + 3) : stored;
}
