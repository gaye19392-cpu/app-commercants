/**
 * Bilan du mois : les chiffres qui comptent (ventes, bénéfice, produits stars, meilleur jour,
 * dettes) comparés au mois d'avant, et un message prêt à partager sur WhatsApp.
 * Calculé sur le téléphone à partir des mêmes données que les rapports (hors ligne).
 */
import type { IncomeStatement, SaleMethod } from "./accounting";

/** « AAAA-MM » du mois qui contient ce jour, ou décalé de `offset` mois. */
export function monthKey(now = new Date(), offset = 0): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return d.toISOString().slice(0, 7);
}

export function shiftMonth(month: string, offset: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toISOString().slice(0, 7);
}

/** Bornes [1er du mois, 1er du mois suivant[ en ISO. */
export function monthRange(month: string): { start: string; end: string } {
  return { start: `${month}-01T00:00:00.000Z`, end: `${shiftMonth(month, 1)}-01T00:00:00.000Z` };
}

/** Mois proposé à l'ouverture : le mois dernier pendant la première semaine, sinon le mois en cours. */
export const defaultMonth = (now = new Date()) => monthKey(now, now.getUTCDate() <= 7 ? -1 : 0);

/** Prochain 1er du mois à 9 h (heure de Dakar = UTC). */
export function nextFirstOfMonth(now = new Date(), hour = 9): Date {
  const thisMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, hour));
  return thisMonth > now ? thisMonth : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, hour));
}

export type Change = { percent: number; up: boolean } | null;

/** Évolution en % (arrondie), null si rien à comparer ou si l'écart n'a plus de sens (> 999 %). */
export function change(current: number, previous: number): Change {
  if (previous <= 0) return null;
  const percent = Math.round(((current - previous) / previous) * 100);
  if (Math.abs(percent) > 999) return null;
  return { percent: Math.abs(percent), up: percent >= 0 };
}

/**
 * Période du mois d'avant à comparer : le mois entier, ou, pour le mois en cours, les mêmes
 * jours (du 1er au 20 novembre si on est le 20 décembre) pour comparer ce qui se compare.
 */
export function previousRange(month: string, now = new Date()): { start: string; end: string } {
  const prev = monthRange(shiftMonth(month, -1));
  if (month !== monthKey(now)) return prev;
  const elapsed = now.getTime() - Date.parse(monthRange(month).start);
  const end = Math.min(Date.parse(prev.start) + elapsed, Date.parse(prev.end));
  return { start: prev.start, end: new Date(end).toISOString() };
}

export type RecapInput = {
  income: IncomeStatement;
  sales: { at: string; total: number }[];
  topProducts: { label: string; qty: number; amount: number }[];
  debts: { totalOutstanding: number; lateTotal: number; collected: number; grantedTotal: number };
};

export type MonthRecap = {
  month: string;
  revenue: number;
  salesCount: number;
  avgBasket: number;
  expenses: number;
  profit: number;
  /** Marge sur les produits dont le prix d'achat est connu (null : aucun). */
  margin: number | null;
  revenueChange: Change;
  profitChange: Change;
  top: { label: string; qty: number; amount: number }[];
  bestDay: { day: string; total: number } | null;
  daysWithSales: number;
  byMethod: Record<SaleMethod, number>;
  discounts: number;
  debts: { outstanding: number; late: number; collected: number; granted: number };
};

export function monthRecap(month: string, cur: RecapInput, prev: { revenue: number; profit: number }): MonthRecap {
  const byDay = new Map<string, number>();
  for (const s of cur.sales) byDay.set(s.at.slice(0, 10), (byDay.get(s.at.slice(0, 10)) ?? 0) + s.total);
  let bestDay: MonthRecap["bestDay"] = null;
  for (const [day, total] of byDay) if (total > 0 && (!bestDay || total > bestDay.total)) bestDay = { day, total };
  const { income } = cur;
  return {
    month,
    revenue: income.revenue,
    salesCount: income.salesCount,
    avgBasket: income.salesCount ? Math.round(income.revenue / income.salesCount) : 0,
    expenses: income.totalExpenses,
    profit: income.result,
    margin: income.margin.cost > 0 ? income.margin.margin : null,
    revenueChange: change(income.revenue, prev.revenue),
    profitChange: prev.profit > 0 ? change(income.result, prev.profit) : null,
    top: cur.topProducts.slice(0, 3),
    bestDay,
    daysWithSales: [...byDay.values()].filter((v) => v > 0).length,
    byMethod: income.byMethod,
    discounts: income.discounts.total,
    debts: {
      outstanding: cur.debts.totalOutstanding,
      late: cur.debts.lateTotal,
      collected: cur.debts.collected,
      granted: cur.debts.grantedTotal,
    },
  };
}

type T = (key: string, vars?: Record<string, string | number>) => string;

/** « Novembre 2026 » (noms des mois traduits). */
export function monthLabel(month: string, t: T): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return t("monthly.month_label", { month: t(`monthly.m${m}`), year: y });
}

export type MonthGoal = { target: number; percent: number; done: boolean };

export function monthGoal(target: number, revenue: number): MonthGoal {
  return { target, percent: Math.round((revenue / target) * 100), done: revenue >= target };
}

/**
 * Message WhatsApp du bilan. `withProfit` : bénéfice et marge (cachés si on partage avec
 * quelqu'un qui ne doit pas les voir).
 */
export function recapText(r: MonthRecap, o: { shop: string; amount: (n: number) => string; day: (iso: string) => string; withProfit: boolean; goal?: MonthGoal | null }, t: T): string {
  const pct = (c: Change) => (c ? ` (${c.up ? "+" : "−"}${c.percent} %)` : "");
  const lines = [
    `📊 *${t("monthly.text_title", { shop: o.shop, month: monthLabel(r.month, t) })}*`,
    "",
    `💰 ${t("monthly.text_sales", { amount: o.amount(r.revenue) })}${pct(r.revenueChange)}`,
    `🧾 ${t("monthly.text_count", { count: r.salesCount, basket: o.amount(r.avgBasket) })}`,
  ];
  if (o.goal) {
    lines.push(`🎯 ${t(o.goal.done ? "monthly.text_goal_done" : "monthly.text_goal", { target: o.amount(o.goal.target), percent: o.goal.percent })}`);
  }
  if (o.withProfit) {
    lines.push(`📈 ${t("monthly.text_profit", { amount: o.amount(r.profit) })}${pct(r.profitChange)}`);
    lines.push(`💸 ${t("monthly.text_expenses", { amount: o.amount(r.expenses) })}`);
  }
  if (r.top.length) {
    lines.push("", `🏆 ${t("monthly.text_top")}`);
    r.top.forEach((p, i) => lines.push(`${i + 1}. ${p.label} : ${t("monthly.text_sold", { count: p.qty })} (${o.amount(p.amount)})`));
  }
  if (r.bestDay) lines.push("", `📅 ${t("monthly.text_best_day", { day: o.day(r.bestDay.day), amount: o.amount(r.bestDay.total) })}`);
  if (r.debts.outstanding > 0 || r.debts.collected > 0) {
    lines.push("");
    if (r.debts.outstanding > 0) {
      lines.push(
        `📒 ${r.debts.late > 0 ? t("monthly.text_debts_late", { amount: o.amount(r.debts.outstanding), late: o.amount(r.debts.late) }) : t("monthly.text_debts", { amount: o.amount(r.debts.outstanding) })}`,
      );
    }
    if (r.debts.collected > 0) lines.push(`✅ ${t("monthly.text_collected", { amount: o.amount(r.debts.collected) })}`);
  }
  lines.push("", `— ${t("monthly.text_signature")}`);
  return lines.join("\n");
}
