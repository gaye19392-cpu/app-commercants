/**
 * Clôture de caisse : lecture des clôtures, calcul de la période à compter et enregistrement
 * (sur le téléphone, hors ligne, puis envoyé au serveur comme toute écriture financière).
 */
import { desc, eq } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { saveLocal } from "@/db/local";
import { cashClosings } from "@/db/schema";
import { closingBase, closingResult, cashFlows, type CashFlows, type ClosingBase, type ClosingRow } from "@/domain/cashClosing";
import { newId } from "@/lib/ids";
import { deviceId } from "@/store/session";

import { loadReport } from "./accounting";

const columns = {
  id: cashClosings.id,
  periodStart: cashClosings.periodStart,
  closedAt: cashClosings.closedAt,
  openingCash: cashClosings.openingCash,
  cashIn: cashClosings.cashIn,
  cashOut: cashClosings.cashOut,
  expectedCash: cashClosings.expectedCash,
  countedCash: cashClosings.countedCash,
  withdrawn: cashClosings.withdrawn,
  note: cashClosings.note,
  replacesId: cashClosings.replacesId,
};

const closingsQuery = (shopId: string) =>
  db.select(columns).from(cashClosings).where(eq(cashClosings.shopId, shopId)).orderBy(desc(cashClosings.closedAt));

export function listClosings(shopId: string): ClosingRow[] {
  return closingsQuery(shopId).all();
}

export function useClosings(shopId: string): ClosingRow[] {
  return useLiveQuery(closingsQuery(shopId), [shopId]).data;
}

/** Début de la journée (Dakar = UTC). */
export function dayStartIso(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
}

export type ClosingDraft = ClosingBase & { flows: CashFlows; now: string };

/**
 * Ce qu'il faut compter maintenant : période, fond de caisse proposé, entrées et sorties.
 * Recompter reprend la période de la clôture remplacée, jusqu'à maintenant.
 */
export function loadClosingDraft(shopId: string, recountId?: string | null, now = new Date()): ClosingDraft {
  const base = closingBase(listClosings(shopId), dayStartIso(now), recountId);
  // [début inclus, fin exclue) : la clôture suivante repart exactement d'ici, rien n'est compté deux fois.
  const report = loadReport(shopId, { start: base.periodStart, end: now.toISOString() });
  return { ...base, flows: cashFlows(report.sales, report.payments, report.expenses), now: now.toISOString() };
}

/** Enregistre le comptage. Recompter : la nouvelle clôture remplace l'ancienne. */
export function recordClosing(input: {
  shopId: string;
  draft: ClosingDraft;
  opening: number;
  counted: number;
  withdrawn: number;
  note?: string | null;
}): string {
  const { draft } = input;
  const ok = (n: number) => Number.isInteger(n) && n >= 0;
  if (!ok(input.opening) || !ok(input.counted) || !ok(input.withdrawn)) throw new Error("Montant invalide");
  if (input.withdrawn > input.counted) throw new Error("Retrait plus grand que l'argent compté");
  const { expected } = closingResult({ opening: input.opening, cashIn: draft.flows.cashIn, cashOut: draft.flows.cashOut, counted: input.counted });
  const id = newId();
  saveLocal("cash_closings", {
    id,
    shopId: input.shopId,
    periodStart: draft.periodStart,
    closedAt: draft.now,
    openingCash: input.opening,
    cashIn: draft.flows.cashIn,
    cashOut: draft.flows.cashOut,
    expectedCash: expected,
    countedCash: input.counted,
    withdrawn: input.withdrawn,
    note: input.note?.trim() ? input.note.trim().slice(0, 200) : null,
    replacesId: draft.replaces?.id ?? null,
    deviceId: deviceId(),
  });
  return id;
}
