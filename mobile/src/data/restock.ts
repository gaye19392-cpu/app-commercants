/**
 * Réassort : produits à racheter, calculés sur le téléphone à partir des ventes des
 * 14 derniers jours (hors ligne, en direct).
 */
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { products, saleItems, sales, suppliers } from "@/db/schema";
import { WINDOW_DAYS, restockLines, type RestockLine, type RestockProduct, type SupplierInfo } from "@/domain/restock";

import { notReversed } from "./reports";

export const restockSince = (now: Date = new Date()) => new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString();

/** Requêtes (réutilisées par les tests sur une vraie base SQLite). */
export function restockQueries(shopId: string, since: string) {
  return {
    products: db
      .select({
        id: products.id,
        name: products.name,
        unit: products.unit,
        stockQty: products.stockQty,
        lowStockThreshold: products.lowStockThreshold,
        buyPrice: products.buyPrice,
        supplierId: products.supplierId,
      })
      .from(products)
      .where(and(eq(products.shopId, shopId), isNull(products.deletedAt))),
    sold: db
      .select({ productId: saleItems.productId, qty: sql<number>`sum(${saleItems.qty})` })
      .from(saleItems)
      .innerJoin(sales, eq(sales.id, saleItems.saleId))
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, since), notReversed(sales)))
      .groupBy(saleItems.productId),
    suppliers: db
      .select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone })
      .from(suppliers)
      .where(and(eq(suppliers.shopId, shopId), isNull(suppliers.deletedAt))),
  };
}

type Product = Omit<RestockProduct, "sold">;

export function combineRestock(items: Product[], sold: { productId: string | null; qty: number }[]): RestockLine[] {
  const byProduct = new Map(sold.map((s) => [s.productId, Number(s.qty) || 0]));
  return restockLines(items.map((p) => ({ ...p, sold: byProduct.get(p.id) ?? 0 })));
}

/** Calcul ponctuel (notification du matin). */
export function loadRestock(shopId: string, now: Date = new Date()): RestockLine[] {
  const q = restockQueries(shopId, restockSince(now));
  return combineRestock(q.products.all(), q.sold.all());
}

/** Liste en direct pour l'écran et l'accueil (la fenêtre suit le jour). */
export function useRestock(shopId: string): { lines: RestockLine[]; suppliers: SupplierInfo[] } {
  const day = new Date().toISOString().slice(0, 10);
  const since = useMemo(() => restockSince(new Date(`${day}T00:00:00Z`)), [day]);
  const q = useMemo(() => restockQueries(shopId, since), [shopId, since]);
  const items = useLiveQuery(q.products, [q]).data;
  const sold = useLiveQuery(q.sold, [q]).data;
  const list = useLiveQuery(q.suppliers, [q]).data;
  return useMemo(() => ({ lines: combineRestock(items ?? [], sold ?? []), suppliers: list ?? [] }), [items, sold, list]);
}
