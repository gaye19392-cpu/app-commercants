/**
 * Chiffres de l'accueil, lus dans SQLite et mis à jour en direct (useLiveQuery).
 * Les paires « vente + annulation » ne comptent pas, comme côté serveur.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { customers, debts, products } from "@/db/schema";

export { useSummary } from "./reports";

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
