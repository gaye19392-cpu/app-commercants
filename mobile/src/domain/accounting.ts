/**
 * Comptabilité simple du commerçant, sans base de données (fonctions pures, testées) :
 * périodes des rapports, compte de résultat, journal de caisse, valeur du stock.
 *
 * Règle de bénéfice identique au reste de l'application et au serveur :
 * résultat = ventes − dépenses du commerce. L'argent de la maison est à part.
 * Dates ISO en UTC = heure de Dakar (UTC+0 toute l'année).
 */
import { discountsGiven } from "./promo";

export type ReportKind = "day" | "week" | "month" | "year" | "custom";
export type Range = { start: string; end: string };
export type Method = "cash" | "wave" | "orange_money";
export type SaleMethod = Method | "credit";

const DAY = 86_400_000;
const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Bornes [début inclus, fin exclue] d'une période. `offset` recule ou avance d'autant de
 * périodes (−1 = la veille, la semaine dernière, le mois dernier…). Semaine du lundi au dimanche.
 */
export function reportRange(kind: Exclude<ReportKind, "custom">, offset = 0, now = new Date()): Range {
  const today = startOfDay(now);
  let start: Date;
  let end: Date;
  if (kind === "day") {
    start = new Date(today.getTime() + offset * DAY);
    end = new Date(start.getTime() + DAY);
  } else if (kind === "week") {
    const monday = today.getTime() - ((today.getUTCDay() + 6) % 7) * DAY;
    start = new Date(monday + offset * 7 * DAY);
    end = new Date(start.getTime() + 7 * DAY);
  } else if (kind === "month") {
    start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, 1));
    end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset + 1, 1));
  } else {
    start = new Date(Date.UTC(today.getUTCFullYear() + offset, 0, 1));
    end = new Date(Date.UTC(today.getUTCFullYear() + offset + 1, 0, 1));
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

/** Dates choisies « du … au … » (jours AAAA-MM-JJ, le dernier jour inclus). Remises dans l'ordre. */
export function customRange(fromDay: string, toDay: string): Range {
  const [a, b] = fromDay <= toDay ? [fromDay, toDay] : [toDay, fromDay];
  const end = new Date(Date.parse(`${b}T00:00:00.000Z`) + DAY);
  return { start: `${a}T00:00:00.000Z`, end: end.toISOString() };
}

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const pad = (n: number) => String(n).padStart(2, "0");

/** « 06/12/2026 » */
export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

/** « 06/12/2026 14:05 » */
export function dateTime(iso: string): string {
  const d = new Date(iso);
  return `${shortDate(iso)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Titre lisible de la période : « Samedi 6 décembre 2026 », « Décembre 2026 », « Année 2026 »… */
export function rangeLabel(kind: ReportKind, range: Range): string {
  const s = new Date(range.start);
  const last = new Date(Date.parse(range.end) - DAY);
  const day = (d: Date) => `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  switch (kind) {
    case "day": {
      const name = DAYS[s.getUTCDay()]!;
      return `${name[0]!.toUpperCase()}${name.slice(1)} ${day(s)}`;
    }
    case "month": {
      const m = MONTHS[s.getUTCMonth()]!;
      return `${m[0]!.toUpperCase()}${m.slice(1)} ${s.getUTCFullYear()}`;
    }
    case "year":
      return `Année ${s.getUTCFullYear()}`;
    case "week":
      return `Semaine du ${day(s)} au ${day(last)}`;
    default:
      return range.start.slice(0, 10) === last.toISOString().slice(0, 10) ? day(s) : `Du ${day(s)} au ${day(last)}`;
  }
}

// ---------------------------------------------------------------- Compte de résultat

/** Vente du rapport. « mixed » : payée en plusieurs moyens, détail dans `parts` (le reste est à crédit). */
export type SaleRow = {
  id: string;
  at: string;
  total: number;
  method: SaleMethod | "mixed";
  customer: string | null;
  items: string | null;
  parts?: { method: Method; amount: number }[];
  /** Remise accordée sur la vente (F). */
  discount?: number;
};

/** Répartition d'une vente par moyen : les parts payées, puis le reste à crédit. */
export function saleShares(s: SaleRow): { method: SaleMethod; amount: number }[] {
  if (s.method !== "mixed") return [{ method: s.method, amount: s.total }];
  const parts = (s.parts ?? []).filter((p) => p.amount > 0);
  const paid = parts.reduce((a, p) => a + p.amount, 0);
  return [...parts, ...(s.total > paid ? [{ method: "credit" as const, amount: s.total - paid }] : [])];
}
export type ExpenseRow = { id: string; at: string; amount: number; category: string; wallet: "business" | "personal"; note: string | null; method?: Method | null };
export type PaymentRow = { id: string; at: string; amount: number; method: Method; customer: string };
/** Ligne d'article vendu : coût connu seulement pour les ventes par produit. */
export type ItemRow = {
  label: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  /** Vente de la ligne : la remise du panier est répartie sur ses articles pour la marge. */
  saleId?: string;
  /** Prix normal quand une promotion a baissé le prix. */
  originalPrice?: number | null;
};

export type IncomeStatement = {
  revenue: number;
  salesCount: number;
  /** Ventes encaissées tout de suite, par moyen de paiement, et ventes à crédit. */
  byMethod: Record<SaleMethod, number>;
  expenses: { category: string; amount: number }[];
  totalExpenses: number;
  /** Résultat = ventes − dépenses du commerce. */
  result: number;
  personal: number;
  /** Marge sur les ventes par produit (prix de vente − prix d'achat), quand le coût est connu. */
  margin: { revenue: number; cost: number; margin: number };
  /** Remises accordées : promotions (prix normal − prix payé) et remises sur les ventes. */
  discounts: { promos: number; discounts: number; total: number };
};

export function incomeStatement(sales: SaleRow[], expenses: ExpenseRow[], items: ItemRow[]): IncomeStatement {
  const byMethod: Record<SaleMethod, number> = { cash: 0, wave: 0, orange_money: 0, credit: 0 };
  for (const s of sales) for (const share of saleShares(s)) byMethod[share.method] += share.amount;
  const revenue = sales.reduce((a, s) => a + s.total, 0);
  const cats = new Map<string, number>();
  let personal = 0;
  for (const e of expenses) {
    if (e.wallet === "personal") personal += e.amount;
    else cats.set(e.category, (cats.get(e.category) ?? 0) + e.amount);
  }
  const list = [...cats.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
  const totalExpenses = list.reduce((a, e) => a + e.amount, 0);
  const costed = items.filter((i) => i.unitCost > 0);
  // Remise du panier : retirée du chiffre des articles au prorata de leur montant.
  const discountOf = new Map(sales.filter((s) => (s.discount ?? 0) > 0).map((s) => [s.id, s.discount!]));
  const saleItemsTotal = new Map<string, number>();
  for (const i of items) if (i.saleId && discountOf.has(i.saleId)) saleItemsTotal.set(i.saleId, (saleItemsTotal.get(i.saleId) ?? 0) + i.qty * i.unitPrice);
  const share = (i: ItemRow) => {
    const total = i.saleId ? saleItemsTotal.get(i.saleId) : undefined;
    return total ? (discountOf.get(i.saleId!)! * i.qty * i.unitPrice) / total : 0;
  };
  const mRevenue = Math.round(costed.reduce((a, i) => a + i.qty * i.unitPrice - share(i), 0));
  const mCost = costed.reduce((a, i) => a + i.qty * i.unitCost, 0);
  return {
    revenue,
    salesCount: sales.length,
    byMethod,
    expenses: list,
    totalExpenses,
    result: revenue - totalExpenses,
    personal,
    margin: { revenue: mRevenue, cost: mCost, margin: mRevenue - mCost },
    discounts: discountsGiven(
      sales.map((s) => ({ discount: s.discount ?? 0 })),
      items.map((i) => ({ qty: i.qty, unitPrice: i.unitPrice, originalPrice: i.originalPrice ?? null })),
    ),
  };
}

// ---------------------------------------------------------------- Journal de caisse

export type JournalEntry = {
  id: string;
  at: string;
  label: string;
  method: Method;
  amountIn: number;
  amountOut: number;
};

/**
 * Entrées et sorties d'argent réelles de la période : ventes payées tout de suite,
 * remboursements de dettes, dépenses (commerce et maison). Une vente à crédit n'est pas
 * de l'argent reçu : elle entre dans la caisse le jour où le client paie.
 * Une dépense sans moyen de paiement connu est comptée en espèces.
 */
export function cashJournal(
  sales: SaleRow[],
  payments: PaymentRow[],
  expenses: ExpenseRow[],
  labels: { sale: string; payment: (customer: string) => string; expense: (e: ExpenseRow) => string },
): { entries: JournalEntry[]; totals: Record<Method, { in: number; out: number; net: number }> } {
  const entries: JournalEntry[] = [
    ...sales.flatMap((s) =>
      saleShares(s)
        .filter((share) => share.method !== "credit")
        .map((share, i, all) => ({
          // Vente en plusieurs moyens : une ligne par caisse (espèces, Wave…).
          id: all.length > 1 ? `${s.id}:${share.method}` : s.id,
          at: s.at,
          label: [labels.sale, s.items, s.customer].filter(Boolean).join(" · "),
          method: share.method as Method,
          amountIn: share.amount,
          amountOut: 0,
        })),
    ),
    ...payments.map((p) => ({ id: p.id, at: p.at, label: labels.payment(p.customer), method: p.method, amountIn: p.amount, amountOut: 0 })),
    ...expenses.map((e) => ({ id: e.id, at: e.at, label: labels.expense(e), method: e.method ?? "cash", amountIn: 0, amountOut: e.amount })),
  ].sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id));
  const totals = { cash: { in: 0, out: 0, net: 0 }, wave: { in: 0, out: 0, net: 0 }, orange_money: { in: 0, out: 0, net: 0 } };
  for (const e of entries) {
    totals[e.method].in += e.amountIn;
    totals[e.method].out += e.amountOut;
    totals[e.method].net += e.amountIn - e.amountOut;
  }
  return { entries, totals };
}

// ---------------------------------------------------------------- Stock

export type StockRow = { name: string; qty: number; buyPrice: number; sellPrice: number; unit: string | null };

/** Valeur de la marchandise en boutique : au prix d'achat (ce qu'elle a coûté) et au prix de vente. */
export function stockValuation(rows: StockRow[]) {
  const items = rows
    .filter((r) => r.qty > 0)
    .map((r) => ({ ...r, costValue: r.qty * r.buyPrice, sellValue: r.qty * r.sellPrice }))
    .sort((a, b) => b.costValue - a.costValue || a.name.localeCompare(b.name));
  const costValue = items.reduce((a, i) => a + i.costValue, 0);
  const sellValue = items.reduce((a, i) => a + i.sellValue, 0);
  return { items, costValue, sellValue, potentialMargin: sellValue - costValue, missingCost: items.filter((i) => i.buyPrice <= 0).length };
}

// ---------------------------------------------------------------- Dettes

export type DebtRow = {
  id: string;
  customer: string;
  phone: string | null;
  createdAt: string;
  initial: number;
  remaining: number;
  dueDate: string | null;
  status: "open" | "partial" | "paid" | "late";
};

/** Dettes encore dues (les plus en retard d'abord) et mouvements de la période. */
export function debtSummary(all: DebtRow[], payments: PaymentRow[], range: Range) {
  const outstanding = all
    .filter((d) => d.remaining > 0)
    .sort((a, b) => Number(b.status === "late") - Number(a.status === "late") || (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"));
  const granted = all.filter((d) => d.createdAt >= range.start && d.createdAt < range.end);
  return {
    outstanding,
    totalOutstanding: outstanding.reduce((a, d) => a + d.remaining, 0),
    lateTotal: outstanding.filter((d) => d.status === "late").reduce((a, d) => a + d.remaining, 0),
    grantedTotal: granted.reduce((a, d) => a + d.initial, 0),
    grantedCount: granted.length,
    collected: payments.reduce((a, p) => a + p.amount, 0),
  };
}

// ---------------------------------------------------------------- Saisie des dates

/** Saisie au clavier : « 06122026 » → « 06/12/2026 » (barres ajoutées au fil de la frappe). */
export function maskDate(input: string): string {
  const d = input.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4, 8)].filter(Boolean).join("/");
}

/** « 06/12/2026 » → « 2026-12-06 », ou null si la date n'existe pas. */
export function parseFrDate(s: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s.trim());
  if (!m) return null;
  const [, dd, mm, yyyy] = m;
  const iso = `${yyyy}-${mm}-${dd}`;
  const d = new Date(`${iso}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null;
}
