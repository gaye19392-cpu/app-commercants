/** Bilan du mois : données du mois (comme les rapports) et chiffres du mois d'avant. */
import { combineSummary, summaryQueries } from "@/data/reports";
import { monthGoal, monthRange, monthRecap, previousRange, type MonthGoal, type MonthRecap } from "@/domain/monthly";
import { targetFor } from "@/domain/salesGoal";

import { loadReport, type ReportData } from "./accounting";
import { goalOf, salesGoalQuery } from "./salesGoal";

export type MonthlyData = { recap: MonthRecap; report: ReportData; goal: MonthGoal | null };

export function loadMonthly(shopId: string, month: string, now = new Date()): MonthlyData {
  const report = loadReport(shopId, monthRange(month));
  const prevRange = previousRange(month, now);
  const q = summaryQueries(shopId, prevRange.start, prevRange.end);
  const prev = combineSummary(q.sales.all(), q.wallets.all());
  const recap = monthRecap(month, report, { revenue: prev.sales, profit: prev.profit });
  // Objectif de ventes en vigueur ce mois-là (celui fixé à l'époque).
  const target = targetFor(goalOf(salesGoalQuery(shopId).all()), month);
  return { report, recap, goal: target ? monthGoal(target, recap.revenue) : null };
}
