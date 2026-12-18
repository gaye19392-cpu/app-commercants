/**
 * Chiffres du module 1, calculés sur le téléphone (fonctionne hors ligne) et mis à jour
 * en direct. Même règle que le serveur : bénéfice = ventes − dépenses du commerce, les paires
 * « écriture + annulation » ne comptent pas.
 */
import { and, desc, eq, gte, isNull, like, lt, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { customers, expenses, products, saleItems, sales } from "@/db/schema";
import { fillSeries, last7Days, periodRange, yesterdayRange, type Period } from "@/domain/periods";

export const notReversed = (table: typeof sales | typeof expenses) =>
  and(
    isNull(table.reversesId),
    sql`${table.id} NOT IN (SELECT reverses_id FROM ${table} WHERE reverses_id IS NOT NULL)`,
  );

/** Clé qui change chaque minute : les bornes « aujourd'hui » suivent le passage à minuit. */
export function useDayKey() {
  return new Date().toISOString().slice(0, 10);
}

/** Requêtes du résumé (réutilisées par les tests sur une vraie base SQLite). */
export function summaryQueries(shopId: string, start: string, end: string) {
  return {
    sales: db
      .select({ total: sql<number>`coalesce(sum(${sales.total}), 0)`, count: sql<number>`count(*)` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, start), lt(sales.soldAt, end), notReversed(sales))),
    wallets: db
      .select({ wallet: expenses.wallet, total: sql<number>`sum(${expenses.amount})` })
      .from(expenses)
      .where(and(eq(expenses.shopId, shopId), gte(expenses.spentAt, start), lt(expenses.spentAt, end), notReversed(expenses)))
      .groupBy(expenses.wallet),
  };
}

/** Bénéfice = ventes − dépenses du commerce ; la maison est à part. */
export function combineSummary(
  salesRows: { total: number; count: number }[],
  walletRows: { wallet: string; total: number }[],
) {
  const salesTotal = Number(salesRows[0]?.total ?? 0);
  const wallets = Object.fromEntries(walletRows.map((w) => [w.wallet, Number(w.total)]));
  const business = wallets.business ?? 0;
  return {
    sales: salesTotal,
    count: Number(salesRows[0]?.count ?? 0),
    expenses: business,
    personal: wallets.personal ?? 0,
    profit: salesTotal - business,
  };
}

export function useSummary(shopId: string, period: Period) {
  const day = useDayKey();
  const { start, end } = useMemo(() => periodRange(period), [period, day]); // eslint-disable-line react-hooks/exhaustive-deps
  const queries = useMemo(() => summaryQueries(shopId, start, end), [shopId, start, end]);
  const salesQ = useLiveQuery(queries.sales, [shopId, start, end]);
  const walletsQ = useLiveQuery(queries.wallets, [shopId, start, end]);
  return combineSummary(salesQ.data, walletsQ.data);
}

/** Bénéfice de la veille (comparaison affichée sur l'accueil). */
export function useYesterdayProfit(shopId: string) {
  const day = useDayKey();
  const { start, end } = useMemo(() => yesterdayRange(), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const queries = useMemo(() => summaryQueries(shopId, start, end), [shopId, start, end]);
  const salesQ = useLiveQuery(queries.sales, [shopId, start, end]);
  const walletsQ = useLiveQuery(queries.wallets, [shopId, start, end]);
  return combineSummary(salesQ.data, walletsQ.data).profit;
}

/** Dernières ventes de la période (plus récentes d'abord), avec le client et le premier article. */
export function recentSalesQuery(shopId: string, start: string, end: string, limit: number) {
  return db
    .select({
      id: sales.id,
      total: sales.total,
      method: sales.paymentMethod,
      soldAt: sales.soldAt,
      note: sales.note,
      customer: customers.name,
      firstItem: sql<string | null>`(SELECT label FROM sale_items WHERE sale_id = ${sales.id} ORDER BY rowid LIMIT 1)`,
      items: sql<number>`(SELECT count(*) FROM sale_items WHERE sale_id = ${sales.id})`,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, start), lt(sales.soldAt, end), notReversed(sales)))
    .orderBy(desc(sales.soldAt))
    .limit(limit);
}

export type RecentSale = Awaited<ReturnType<ReturnType<typeof recentSalesQuery>["all"]>>[number];

export function useTodaySales(shopId: string, limit = 5): RecentSale[] {
  const day = useDayKey();
  const { start, end } = useMemo(() => periodRange("day"), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = useLiveQuery(recentSalesQuery(shopId, start, end, limit), [shopId, start, end, limit]);
  return q.data;
}

export function useLast7Days(shopId: string) {
  const day = useDayKey();
  const days = useMemo(() => last7Days(), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const since = `${days[0]!.date}T00:00:00.000Z`;
  const s = useLiveQuery(
    db
      .select({ day: sql<string>`substr(${sales.soldAt}, 1, 10)`, total: sql<number>`sum(${sales.total})` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, since), notReversed(sales)))
      .groupBy(sql`substr(${sales.soldAt}, 1, 10)`),
    [shopId, since],
  );
  const e = useLiveQuery(
    db
      .select({ day: sql<string>`substr(${expenses.spentAt}, 1, 10)`, total: sql<number>`sum(${expenses.amount})` })
      .from(expenses)
      .where(and(eq(expenses.shopId, shopId), eq(expenses.wallet, "business"), gte(expenses.spentAt, since), notReversed(expenses)))
      .groupBy(sql`substr(${expenses.spentAt}, 1, 10)`),
    [shopId, since],
  );
  return fillSeries(days, s.data, e.data);
}

export function useTopProducts(shopId: string, period: Period) {
  const day = useDayKey();
  const { start, end } = useMemo(() => periodRange(period), [period, day]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = useLiveQuery(
    db
      .select({ label: saleItems.label, qty: sql<number>`sum(${saleItems.qty})` })
      .from(saleItems)
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, start), lt(sales.soldAt, end), notReversed(sales)))
      .groupBy(saleItems.label)
      .orderBy(desc(sql`sum(${saleItems.qty})`), saleItems.label)
      .limit(3),
    [shopId, start, end],
  );
  return q.data.map((r) => ({ label: r.label, qty: Number(r.qty) }));
}

/** Produits proposés dans « Vente par produit » (les plus vendus d'abord, puis par nom). */
export function useSellableProducts(shopId: string, search: string) {
  const q = useLiveQuery(
    db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), isNull(products.deletedAt), like(products.name, `%${search.trim()}%`)))
      .orderBy(products.name),
    [shopId, search],
  );
  return q.data;
}
