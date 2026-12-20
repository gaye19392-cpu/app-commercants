/** Historique des prix des produits : écrit à chaque changement, lu par la fiche et les alertes. */
import { and, desc, eq, gte, isNull } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import type { LocalWrite } from "@/db/local";
import { priceChanges, products, suppliers } from "@/db/schema";
import { MARGIN_ALERT_DAYS, marginAlerts, priceChangeOf, type MarginAlert, type PriceChange, type PriceSource } from "@/domain/priceChanges";
import { newId, nowIso } from "@/lib/ids";
import { deviceId } from "@/store/session";
import { useSettings } from "@/store/settings";

export type PriceContext = { source: PriceSource; supplierId?: string | null };

/** Ligne d'historique à écrire avec la fiche produit (rien si aucun prix n'a changé). */
export function priceChangeWrite(
  shopId: string,
  productId: string,
  before: { buyPrice: number; sellPrice: number },
  after: { buyPrice: number; sellPrice: number },
  context: PriceContext,
  at = nowIso(),
): LocalWrite | null {
  const diff = priceChangeOf(before, after);
  if (!diff) return null;
  return {
    table: "price_changes",
    row: { id: newId(), shopId, productId, ...diff, source: context.source, supplierId: context.supplierId ?? null, changedAt: at, deviceId: deviceId() },
  };
}

export function productPricesQuery(productId: string) {
  return db
    .select()
    .from(priceChanges)
    .where(and(eq(priceChanges.productId, productId), isNull(priceChanges.deletedAt)))
    .orderBy(desc(priceChanges.changedAt))
    .limit(20);
}

/** Historique des prix d'un produit, le plus récent d'abord. */
export function useProductPrices(productId: string | undefined): PriceChange[] {
  return useLiveQuery(productPricesQuery(productId ?? ""), [productId]).data as PriceChange[];
}

export function recentChangesQuery(shopId: string, since: string) {
  return db
    .select()
    .from(priceChanges)
    .where(and(eq(priceChanges.shopId, shopId), gte(priceChanges.changedAt, since), isNull(priceChanges.deletedAt)))
    .orderBy(desc(priceChanges.changedAt));
}

export function alertProductsQuery(shopId: string) {
  return db
    .select({ id: products.id, name: products.name, buyPrice: products.buyPrice, sellPrice: products.sellPrice, supplierId: products.supplierId })
    .from(products)
    .where(and(eq(products.shopId, shopId), isNull(products.deletedAt)));
}

const sinceIso = (now: Date) => new Date(now.getTime() - MARGIN_ALERT_DAYS * 86_400_000).toISOString().slice(0, 10);

export function loadMarginAlerts(shopId: string, now = new Date()): MarginAlert[] {
  const changes = recentChangesQuery(shopId, sinceIso(now)).all() as PriceChange[];
  return marginAlerts(alertProductsQuery(shopId).all(), changes, useSettings.getState().priceDismissed, now);
}

/** Alertes « marge en baisse » et changements de prix des 60 derniers jours, en direct. */
export function useMarginAlerts(shopId: string): { alerts: MarginAlert[]; recent: PriceChange[]; names: Map<string, string> } {
  const since = sinceIso(new Date());
  const recent = useLiveQuery(recentChangesQuery(shopId, since), [shopId, since]).data as PriceChange[];
  const list = useLiveQuery(alertProductsQuery(shopId), [shopId]).data;
  const dismissed = useSettings((s) => s.priceDismissed);
  return useMemo(
    () => ({ alerts: marginAlerts(list, recent, dismissed), recent, names: new Map(list.map((p) => [p.id, p.name])) }),
    [list, recent, dismissed],
  );
}

/** « Garder mon prix » : l'alerte de ce changement disparaît (sur ce téléphone). */
export function dismissMarginAlert(changeId: string): void {
  useSettings.getState().dismissPrice(changeId);
}

/** Noms des fournisseurs (supprimés compris : l'historique garde le nom). */
export function useSupplierNames(shopId: string): Map<string, string> {
  const rows = useLiveQuery(db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(eq(suppliers.shopId, shopId)), [shopId]).data;
  return useMemo(() => new Map(rows.map((r) => [r.id, r.name])), [rows]);
}
