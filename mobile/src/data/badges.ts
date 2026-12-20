/** Chiffres qui alimentent les badges et les objectifs (SQLite, en direct). */
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { deleteLocal, saveLocal } from "@/db/local";
import { expenses, goals, payments, products, sales, tontines } from "@/db/schema";
import { GOAL_PERIOD, type BadgeStats, type GoalType } from "@/domain/badges";
import { monthKey } from "@/domain/monthly";
import { periodRange } from "@/domain/periods";
import { withHistory } from "@/domain/salesGoal";
import { LESSONS, completedCount } from "@/domain/trainings";
import { newId } from "@/lib/ids";
import { useLearning } from "@/store/learning";
import { deviceId } from "@/store/session";

const kept = (table: typeof sales | typeof expenses | typeof payments) =>
  and(isNull(table.reversesId), sql`${table.id} NOT IN (SELECT reverses_id FROM ${table} WHERE reverses_id IS NOT NULL)`);

/** Requêtes (réutilisées telles quelles par les tests sur une vraie base SQLite). */
export function statsQueries(shopId: string, monthStart: string) {
  const count = sql<number>`count(*)`;
  return {
    sales: db.select({ n: count, month: sql<number>`coalesce(sum(CASE WHEN ${sales.soldAt} >= ${monthStart} THEN ${sales.total} END), 0)` }).from(sales).where(and(eq(sales.shopId, shopId), kept(sales))),
    expenses: db.select({ n: count }).from(expenses).where(and(eq(expenses.shopId, shopId), kept(expenses))),
    payments: db.select({ n: count, month: sql<number>`coalesce(sum(CASE WHEN ${payments.paidAt} >= ${monthStart} THEN ${payments.amount} END), 0)` }).from(payments).where(and(eq(payments.shopId, shopId), kept(payments))),
    products: db.select({ n: count }).from(products).where(and(eq(products.shopId, shopId), isNull(products.deletedAt))),
    tontines: db.select({ n: count }).from(tontines).where(and(eq(tontines.shopId, shopId), isNull(tontines.deletedAt))),
    saleDays: db.selectDistinct({ day: sql<string>`substr(${sales.soldAt}, 1, 10)` }).from(sales).where(and(eq(sales.shopId, shopId), kept(sales))),
    expenseDays: db.selectDistinct({ day: sql<string>`substr(${expenses.spentAt}, 1, 10)` }).from(expenses).where(and(eq(expenses.shopId, shopId), kept(expenses))),
  };
}

type Rows = { [K in keyof ReturnType<typeof statsQueries>]: Awaited<ReturnType<ReturnType<typeof statsQueries>[K]["all"]>> };

export function combineStats(rows: Rows, lessonsDone: number): BadgeStats {
  return {
    salesCount: Number(rows.sales[0]?.n ?? 0),
    expensesCount: Number(rows.expenses[0]?.n ?? 0),
    paymentsCount: Number(rows.payments[0]?.n ?? 0),
    productsCount: Number(rows.products[0]?.n ?? 0),
    tontinesCount: Number(rows.tontines[0]?.n ?? 0),
    lessonsDone,
    lessonsTotal: LESSONS.length,
    recordDays: [...new Set([...rows.saleDays, ...rows.expenseDays].map((r) => r.day))],
    monthSales: Number(rows.sales[0]?.month ?? 0),
    monthCollected: Number(rows.payments[0]?.month ?? 0),
  };
}

export function useBadgeStats(shopId: string): BadgeStats {
  const monthStart = periodRange("month").start;
  const q = useMemo(() => statsQueries(shopId, monthStart), [shopId, monthStart]);
  const rows: Rows = {
    sales: useLiveQuery(q.sales, [q]).data,
    expenses: useLiveQuery(q.expenses, [q]).data,
    payments: useLiveQuery(q.payments, [q]).data,
    products: useLiveQuery(q.products, [q]).data,
    tontines: useLiveQuery(q.tontines, [q]).data,
    saleDays: useLiveQuery(q.saleDays, [q]).data,
    expenseDays: useLiveQuery(q.expenseDays, [q]).data,
  };
  const lessonsDone = useLearning((s) => completedCount(s.lessons));
  return combineStats(rows, lessonsDone);
}

// ---------------------------------------------------------------- Objectifs

export function goalsQuery(shopId: string) {
  return db.select().from(goals).where(and(eq(goals.shopId, shopId), isNull(goals.deletedAt), gte(goals.target, 1)));
}

export function useGoals(shopId: string) {
  return useLiveQuery(goalsQuery(shopId), [shopId]).data;
}

/** Un seul objectif par type : on remplace la cible s'il existe déjà. */
export function setGoal(shopId: string, type: GoalType, target: number): void {
  if (!Number.isInteger(target) || target < 1) throw new Error("target_required");
  const existing = goalsQuery(shopId).all().find((g) => g.type === type);
  // Ventes du mois : on garde la cible de chaque mois (bilans des mois passés).
  const month = monthKey();
  if (existing) {
    const note = type === "sales_amount" ? withHistory(existing.note, month, target) : existing.note;
    saveLocal("goals", { ...existing, target, note }, { changedFields: ["target", "note"], baseVersion: existing.version });
  } else {
    const note = type === "sales_amount" ? withHistory(null, month, target) : null;
    saveLocal("goals", { id: newId(), shopId, type, target, period: GOAL_PERIOD[type], progress: 0, note, deviceId: deviceId() });
  }
}

export function removeGoal(id: string): void {
  deleteLocal("goals", id);
}
