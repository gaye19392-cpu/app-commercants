/**
 * Clôture de caisse (fonctions pures, testées).
 *
 * Le soir, le commerçant compte l'argent liquide de sa caisse. L'application calcule ce qui
 * devrait s'y trouver :
 *
 *   attendu = fond de caisse + entrées en espèces − sorties en espèces
 *
 * depuis la clôture précédente (ou depuis le début de la journée pour la toute première).
 * Entrées : ventes payées en espèces (y compris la part en espèces d'une vente en plusieurs
 * moyens) et remboursements de dettes en espèces. Sorties : dépenses payées en espèces,
 * commerce et maison. Après le comptage, il peut retirer de l'argent (mis de côté, banque) :
 * le reste devient le fond de caisse de la clôture suivante.
 *
 * Une clôture ne se modifie pas : recompter crée une nouvelle clôture qui remplace l'ancienne.
 */
import { saleShares, type ExpenseRow, type Method, type PaymentRow, type SaleRow } from "./accounting";

export type ClosingRow = {
  id: string;
  periodStart: string;
  closedAt: string;
  openingCash: number;
  cashIn: number;
  cashOut: number;
  expectedCash: number;
  countedCash: number;
  withdrawn: number;
  note: string | null;
  replacesId: string | null;
};

/** Billets et pièces du franc CFA (BCEAO), du plus gros au plus petit. */
export const DENOMINATIONS = [10000, 5000, 2000, 1000, 500, 250, 200, 100, 50, 25, 10, 5] as const;
export type Denomination = (typeof DENOMINATIONS)[number];
export type BillCounts = Partial<Record<Denomination, number>>;

/** Total d'un comptage billet par billet. */
export function billsTotal(counts: BillCounts): number {
  return DENOMINATIONS.reduce((sum, d) => sum + d * Math.max(0, Math.trunc(counts[d] ?? 0)), 0);
}

/** Argent laissé dans la caisse après la clôture (fond de caisse suivant). */
export const keptCash = (c: Pick<ClosingRow, "countedCash" | "withdrawn">): number => c.countedCash - c.withdrawn;

/** Clôtures en vigueur (sans celles qui ont été recomptées), de la plus récente à la plus ancienne. */
export function effectiveClosings(rows: ClosingRow[]): ClosingRow[] {
  const replaced = new Set(rows.map((r) => r.replacesId).filter(Boolean));
  return rows.filter((r) => !replaced.has(r.id)).sort((a, b) => b.closedAt.localeCompare(a.closedAt) || b.id.localeCompare(a.id));
}

/** Clôture du jour, si la caisse a déjà été comptée aujourd'hui. */
export function todayClosing(rows: ClosingRow[], dayStart: string): ClosingRow | null {
  const last = effectiveClosings(rows)[0];
  return last && last.closedAt >= dayStart ? last : null;
}

export type ClosingBase = {
  /** Début de la période comptée (clôture précédente, ou début de la journée). */
  periodStart: string;
  /** Fond de caisse proposé. */
  opening: number;
  /** Clôture précédente (son reste est le fond de caisse), s'il y en a une. */
  previous: ClosingRow | null;
  /** Clôture recomptée (remplacée par la nouvelle), s'il y en a une. */
  replaces: ClosingRow | null;
};

/**
 * Point de départ d'un comptage. Pour recompter une clôture, on reprend sa période et son fond
 * de caisse ; sinon on part de la dernière clôture en vigueur.
 */
export function closingBase(rows: ClosingRow[], dayStart: string, recountId?: string | null): ClosingBase {
  const effective = effectiveClosings(rows);
  const replaces = recountId ? (effective.find((c) => c.id === recountId) ?? null) : null;
  if (replaces) {
    const previous = effective.find((c) => c.id !== replaces.id && c.closedAt <= replaces.periodStart) ?? null;
    return { periodStart: replaces.periodStart, opening: replaces.openingCash, previous, replaces };
  }
  const previous = effective[0] ?? null;
  return {
    periodStart: previous?.closedAt ?? dayStart,
    opening: previous ? Math.max(0, keptCash(previous)) : 0,
    previous,
    replaces: null,
  };
}

export type CashFlows = {
  /** Ventes payées en espèces. */
  salesIn: number;
  /** Remboursements de dettes reçus en espèces. */
  paymentsIn: number;
  /** Dépenses du commerce payées en espèces. */
  businessOut: number;
  /** Argent pris pour la maison, en espèces. */
  homeOut: number;
  cashIn: number;
  cashOut: number;
  /** Wave et Orange Money de la période (à vérifier sur le téléphone). */
  wallets: Record<Exclude<Method, "cash">, { in: number; out: number }>;
  count: number;
};

/** Entrées et sorties d'argent de la période, par caisse. Dépense sans moyen connu = espèces. */
export function cashFlows(sales: SaleRow[], payments: PaymentRow[], expenses: ExpenseRow[]): CashFlows {
  const wallets = { wave: { in: 0, out: 0 }, orange_money: { in: 0, out: 0 } };
  let salesIn = 0;
  let paymentsIn = 0;
  let businessOut = 0;
  let homeOut = 0;
  for (const s of sales) {
    for (const share of saleShares(s)) {
      if (share.method === "cash") salesIn += share.amount;
      else if (share.method !== "credit") wallets[share.method].in += share.amount;
    }
  }
  for (const p of payments) {
    if (p.method === "cash") paymentsIn += p.amount;
    else wallets[p.method].in += p.amount;
  }
  for (const e of expenses) {
    const method = e.method ?? "cash";
    if (method !== "cash") wallets[method].out += e.amount;
    else if (e.wallet === "personal") homeOut += e.amount;
    else businessOut += e.amount;
  }
  return {
    salesIn,
    paymentsIn,
    businessOut,
    homeOut,
    cashIn: salesIn + paymentsIn,
    cashOut: businessOut + homeOut,
    wallets,
    count: sales.length + payments.length + expenses.length,
  };
}

export type ClosingStatus = "exact" | "short" | "over";

/** Écart entre l'argent compté et l'attendu : négatif = il manque de l'argent. */
export function closingResult(input: { opening: number; cashIn: number; cashOut: number; counted: number }) {
  const expected = input.opening + input.cashIn - input.cashOut;
  const difference = input.counted - expected;
  const status: ClosingStatus = difference === 0 ? "exact" : difference < 0 ? "short" : "over";
  return { expected, difference, status };
}

/** Bilan d'une liste de clôtures (historique) : nombre de caisses justes, total manquant et en trop. */
export function closingsSummary(rows: ClosingRow[]) {
  const effective = effectiveClosings(rows);
  let short = 0;
  let over = 0;
  let exact = 0;
  for (const c of effective) {
    const d = c.countedCash - c.expectedCash;
    if (d === 0) exact += 1;
    else if (d < 0) short += -d;
    else over += d;
  }
  return { count: effective.length, exact, short, over };
}
