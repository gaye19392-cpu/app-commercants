/**
 * Chiffres de l'accueil, lus dans SQLite et mis à jour en direct (useLiveQuery).
 * Les paires « vente + annulation » ne comptent pas, comme côté serveur.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { customers, debts, products } from "@/db/schema";

export { useSummary, useTodaySales, useYesterdayProfit } from "./reports";

export function useDebtsSummary(shopId: string) {
  const q = useLiveQuery(
    db
      .select({
        id: debts.id,
        customerId: debts.customerId,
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
    byCustomer: groupByCustomer(rows),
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

/** Une pastille par client : total dû, en retard si une de ses dettes l'est. Retards d'abord,
 *  puis les plus grosses sommes. */
export function groupByCustomer(rows: { customerId: string; name: string; remaining: number; status: string }[]) {
  const map = new Map<string, { customerId: string; name: string; remaining: number; late: boolean }>();
  for (const r of rows) {
    const c = map.get(r.customerId) ?? { customerId: r.customerId, name: r.name, remaining: 0, late: false };
    c.remaining += r.remaining;
    c.late ||= r.status === "late";
    map.set(r.customerId, c);
  }
  return [...map.values()].sort((a, b) => Number(b.late) - Number(a.late) || b.remaining - a.remaining);
}
