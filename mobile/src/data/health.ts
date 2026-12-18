/**
 * Santé de la boutique : rassemble les chiffres des 30 derniers jours sur le téléphone
 * (hors ligne) et les passe aux règles de domain/health.
 */
import { useFocusEffect } from "expo-router";
import { and, eq, isNull } from "drizzle-orm";
import { useCallback, useMemo, useState } from "react";

import { db } from "@/db/client";
import { products } from "@/db/schema";
import { effectiveClosings } from "@/domain/cashClosing";
import { shopHealth, type Health, type HealthInput } from "@/domain/health";

import { loadReport } from "./accounting";
import { dayStartIso, listClosings } from "./cashClosing";

const DAY = 86_400_000;

export function loadHealthInput(shopId: string, now = new Date()): HealthInput {
  const end = new Date(Date.parse(dayStartIso(now)) + DAY); // fin de la journée en cours
  const start = new Date(end.getTime() - 30 * DAY);
  const before = new Date(start.getTime() - 30 * DAY);
  const month = loadReport(shopId, { start: start.toISOString(), end: end.toISOString() });
  const previous = loadReport(shopId, { start: before.toISOString(), end: start.toISOString() });

  const today = dayStartIso(now).slice(0, 10);
  const outstanding = month.debts.outstanding;
  const late = outstanding
    .filter((d) => d.status === "late" || (d.dueDate !== null && d.dueDate < today))
    .reduce((a, d) => a + d.remaining, 0);

  const stockRows = db
    .select({ qty: products.stockQty, threshold: products.lowStockThreshold })
    .from(products)
    .where(and(eq(products.shopId, shopId), isNull(products.deletedAt)))
    .all();
  // Seuls les produits suivis (seuil d'alerte renseigné) comptent pour les ruptures.
  const tracked = stockRows.filter((p) => p.threshold > 0);

  const weekStart = new Date(end.getTime() - 7 * DAY).toISOString();
  const activeDays = new Set(month.sales.filter((s) => s.at >= weekStart).map((s) => s.at.slice(0, 10))).size;

  const twoWeeksAgo = new Date(end.getTime() - 14 * DAY).toISOString();
  const closings = effectiveClosings(listClosings(shopId))
    .filter((c) => c.closedAt >= twoWeeksAgo)
    .slice(0, 7)
    .map((c) => c.countedCash - c.expectedCash);

  return {
    month: {
      revenue: month.income.revenue,
      businessExpenses: month.income.totalExpenses,
      salesCount: month.income.salesCount,
      marginRevenue: month.income.margin.revenue,
      marginCost: month.income.margin.cost,
    },
    previousResult: previous.income.result,
    debts: { outstanding: month.debts.totalOutstanding, late },
    stock: {
      products: stockRows.length,
      out: tracked.filter((p) => p.qty <= 0).length,
      low: tracked.filter((p) => p.qty > 0 && p.qty <= p.threshold).length,
    },
    closings,
    activeDays,
  };
}

/** Santé recalculée à chaque retour sur l'écran (une vente a pu être ajoutée entre-temps). */
export function useShopHealth(shopId: string): Health {
  const [tick, setTick] = useState(0);
  useFocusEffect(useCallback(() => setTick((n) => n + 1), []));
  return useMemo(() => shopHealth(loadHealthInput(shopId)), [shopId, tick]); // eslint-disable-line react-hooks/exhaustive-deps
}
