/**
 * Dates de péremption : lots notés au réassort (ou à la création du produit), alertes
 * calculées sur le téléphone, en direct et hors ligne.
 */
import { and, asc, eq, isNull } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { deleteLocal, saveLocal } from "@/db/local";
import { productLots, products } from "@/db/schema";
import { todayIso } from "@/domain/debts";
import { expiryAlerts, lotsLeft, nextAlertDay, type ExpiryAlert, type Lot, type LotLeft } from "@/domain/expiry";
import { newId } from "@/lib/ids";
import { deviceId } from "@/store/session";

export function addLot(shopId: string, productId: string, qty: number, expiresOn: string): string {
  if (!Number.isInteger(qty) || qty <= 0) throw new Error("lot_qty");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn)) throw new Error("lot_date");
  const id = newId();
  saveLocal("product_lots", { id, shopId, productId, qty, expiresOn, deviceId: deviceId() });
  return id;
}

/** Lot retiré (tout vendu, jeté ou date saisie par erreur). */
export function removeLot(id: string): void {
  deleteLocal("product_lots", id);
}

/** Requêtes (réutilisées par les tests sur une vraie base SQLite). */
export function expiryQueries(shopId: string) {
  return {
    products: db
      .select({ id: products.id, name: products.name, unit: products.unit, stockQty: products.stockQty, buyPrice: products.buyPrice, localPhotoUri: products.localPhotoUri })
      .from(products)
      .where(and(eq(products.shopId, shopId), isNull(products.deletedAt))),
    lots: db
      .select({ id: productLots.id, productId: productLots.productId, qty: productLots.qty, expiresOn: productLots.expiresOn })
      .from(productLots)
      .where(and(eq(productLots.shopId, shopId), isNull(productLots.deletedAt))),
  };
}

export function loadExpiry(shopId: string, today = todayIso()): { alerts: ExpiryAlert[]; nextDay: string | null } {
  const q = expiryQueries(shopId);
  const list = q.products.all();
  const lots = q.lots.all();
  return { alerts: expiryAlerts(list, lots, today), nextDay: nextAlertDay(list, lots, today) };
}

/** Produits à écouler vite (périmés ou qui périment dans 7 jours). */
export function useExpiryAlerts(shopId: string): ExpiryAlert[] {
  const q = useMemo(() => expiryQueries(shopId), [shopId]);
  const list = useLiveQuery(q.products, [shopId]).data;
  const lots = useLiveQuery(q.lots, [shopId]).data;
  return useMemo(() => expiryAlerts(list, lots, todayIso()), [list, lots]);
}

/** Lots d'un produit avec ce qu'il en reste (fiche produit). */
export function useProductLots(productId: string, stockQty: number): LotLeft[] {
  const lots: Lot[] = useLiveQuery(
    db
      .select({ id: productLots.id, productId: productLots.productId, qty: productLots.qty, expiresOn: productLots.expiresOn })
      .from(productLots)
      .where(and(eq(productLots.productId, productId), isNull(productLots.deletedAt)))
      .orderBy(asc(productLots.expiresOn)),
    [productId],
  ).data;
  return useMemo(() => lotsLeft(lots, stockQty, todayIso()), [lots, stockQty]);
}
