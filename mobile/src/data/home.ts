/**
 * Chiffres de l'accueil, lus dans SQLite et mis à jour en direct (useLiveQuery).
 * Les paires « vente + annulation » ne comptent pas, comme côté serveur.
 */
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { customers, debts, expenses, products, sales } from "@/db/schema";

/** Début du jour à Dakar (UTC+0 toute l'année) au format ISO. */
export function startOfTodayIso(now = new Date()): string {
  return `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;
}

const notReversed = (table: typeof sales | typeof expenses) =>
  and(
    isNull(table.reversesId),
    sql`${table.id} NOT IN (SELECT reverses_id FROM ${table} WHERE reverses_id IS NOT NULL)`,
  );

export function useTodaySummary(shopId: string) {
  const since = startOfTodayIso();
  const salesQ = useLiveQuery(
    db
      .select({ total: sql<number>`coalesce(sum(${sales.total}), 0)` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, since), notReversed(sales))),
    [shopId, since],
  );
  const expensesQ = useLiveQuery(
    db
      .select({ total: sql<number>`coalesce(sum(${expenses.amount}), 0)` })
      .from(expenses)
      .where(
        and(eq(expenses.shopId, shopId), eq(expenses.wallet, "business"), gte(expenses.spentAt, since), notReversed(expenses)),
      ),
    [shopId, since],
  );
  const salesTotal = Number(salesQ.data[0]?.total ?? 0);
  const expensesTotal = Number(expensesQ.data[0]?.total ?? 0);
  return { sales: salesTotal, expenses: expensesTotal, profit: salesTotal - expensesTotal };
}

export function useDebtsSummary(shopId: string) {
  const q = useLiveQuery(
    db
      .select({
        id: debts.id,
        name: customers.name,
        remaining: debts.amountRemaining,
        status: debts.status,
        dueDate: debts.dueDate,
      })
      .from(debts)
      .innerJoin(customers, eq(customers.id, debts.customerId))
      .where(and(eq(debts.shopId, shopId), isNull(debts.deletedAt), sql`${debts.status} != 'paid'`))
      .orderBy(sql`${debts.status} = 'late' DESC`, debts.dueDate),
    [shopId],
  );
  const rows = q.data;
  return {
    total: rows.reduce((sum, r) => sum + r.remaining, 0),
    late: rows.filter((r) => r.status === "late").length,
    top: rows.slice(0, 3),
  };
}

export function useLowStockCount(shopId: string) {
  const q = useLiveQuery(
    db
      .select({ n: sql<number>`count(*)` })
      .from(products)
      .where(
        and(
          eq(products.shopId, shopId),
          isNull(products.deletedAt),
          sql`${products.lowStockThreshold} > 0 AND ${products.stockQty} <= ${products.lowStockThreshold}`,
        ),
      ),
    [shopId],
  );
  return Number(q.data[0]?.n ?? 0);
}
