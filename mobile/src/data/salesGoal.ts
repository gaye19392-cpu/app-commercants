/** Objectif de ventes du mois : cible (table goals) et ventes du mois, en direct. */
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { goals, sales } from "@/db/schema";
import { monthKey, monthRange, shiftMonth } from "@/domain/monthly";
import { goalPace, targetFor, type GoalPace } from "@/domain/salesGoal";

import { notReversed } from "./reports";

export function salesGoalQuery(shopId: string) {
  return db
    .select()
    .from(goals)
    .where(and(eq(goals.shopId, shopId), eq(goals.type, "sales_amount"), isNull(goals.deletedAt), gte(goals.target, 1)));
}

/** Ventes par mois (« AAAA-MM ») depuis `since`. */
export function salesByMonthQuery(shopId: string, since: string) {
  const month = sql<string>`substr(${sales.soldAt}, 1, 7)`;
  return db
    .select({ month, total: sql<number>`coalesce(sum(${sales.total}), 0)` })
    .from(sales)
    .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, since), notReversed(sales)))
    .groupBy(month);
}

export type GoalRowFull = typeof goals.$inferSelect;

export function goalOf(rows: GoalRowFull[]): GoalRowFull | null {
  return rows[0] ?? null;
}

/** Ventes des `count` derniers mois (le mois en cours compris), du plus récent au plus ancien. */
export function monthsBack(byMonth: { month: string; total: number }[], current: string, count: number) {
  const map = new Map(byMonth.map((r) => [r.month, Number(r.total)]));
  return Array.from({ length: count }, (_, i) => {
    const m = shiftMonth(current, -i);
    return { month: m, sold: map.get(m) ?? 0 };
  });
}

export type SalesGoal = {
  goal: GoalRowFull | null;
  month: string;
  /** Objectif en vigueur ce mois-ci (null : pas d'objectif). */
  target: number | null;
  sold: number;
  pace: GoalPace | null;
  /** Ventes des 6 derniers mois, le mois en cours d'abord. */
  months: { month: string; sold: number }[];
};

export function loadSalesGoal(shopId: string, now = new Date()): SalesGoal {
  const month = monthKey(now);
  const goal = goalOf(salesGoalQuery(shopId).all());
  const months = monthsBack(salesByMonthQuery(shopId, monthRange(shiftMonth(month, -5)).start).all(), month, 6);
  return build(goal, month, months, now);
}

function build(goal: GoalRowFull | null, month: string, months: { month: string; sold: number }[], now: Date): SalesGoal {
  const target = targetFor(goal, month);
  const sold = months[0]?.sold ?? 0;
  return { goal, month, target, sold, pace: target ? goalPace(target, sold, month, now) : null, months };
}

export function useSalesGoal(shopId: string): SalesGoal {
  const month = monthKey();
  const since = monthRange(shiftMonth(month, -5)).start;
  const goalRows = useLiveQuery(salesGoalQuery(shopId), [shopId]).data;
  const byMonth = useLiveQuery(salesByMonthQuery(shopId, since), [shopId, since]).data;
  return useMemo(() => build(goalOf(goalRows), month, monthsBack(byMonth, month, 6), new Date()), [goalRows, byMonth, month]);
}
