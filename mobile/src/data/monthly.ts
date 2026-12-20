/** Bilan du mois : données du mois (comme les rapports) et chiffres du mois d'avant. */
import { combineSummary, summaryQueries } from "@/data/reports";
import { monthRange, monthRecap, previousRange, type MonthRecap } from "@/domain/monthly";

import { loadReport, type ReportData } from "./accounting";

export type MonthlyData = { recap: MonthRecap; report: ReportData };

export function loadMonthly(shopId: string, month: string, now = new Date()): MonthlyData {
  const report = loadReport(shopId, monthRange(month));
  const prevRange = previousRange(month, now);
  const q = summaryQueries(shopId, prevRange.start, prevRange.end);
  const prev = combineSummary(q.sales.all(), q.wallets.all());
  return { report, recap: monthRecap(month, report, { revenue: prev.sales, profit: prev.profit }) };
}
