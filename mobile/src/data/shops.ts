/** Boutiques du compte gardées sur le téléphone, et leurs ventes du jour. */
import { and, asc, gte, lt, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { sales, shops } from "@/db/schema";
import { periodRange } from "@/domain/periods";
import { shopCards } from "@/domain/shops";

import { notReversed, useDayKey } from "./reports";

export function useShops() {
  return useLiveQuery(db.select().from(shops).orderBy(asc(sql`rowid`))).data;
}

/** Ventes du jour de chaque boutique (données du téléphone, tenues à jour par la synchronisation). */
export function useShopsOverview(activeId: string | null) {
  const list = useShops();
  const day = useDayKey();
  const { start, end } = useMemo(() => periodRange("day"), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = useLiveQuery(
    db
      .select({ shopId: sales.shopId, total: sql<number>`coalesce(sum(${sales.total}), 0)`, count: sql<number>`count(*)` })
      .from(sales)
      .where(and(gte(sales.soldAt, start), lt(sales.soldAt, end), notReversed(sales)))
      .groupBy(sales.shopId),
    [start, end],
  ).data;
  return useMemo(() => shopCards(list, days, activeId), [list, days, activeId]);
}
