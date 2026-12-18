/** Lectures du carnet de dettes, mises à jour en direct (useLiveQuery). */
import { and, desc, eq, isNull, like } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { customers, debts, payments, reminders } from "@/db/schema";
import { bucketTotals, todayIso, worstStatus, type DebtStatus } from "@/domain/debts";

export type CustomerDebtRow = {
  customerId: string;
  name: string;
  phone: string | null;
  remaining: number;
  /** Montant de départ des dettes pas encore soldées (pour la barre « déjà remboursé »). */
  initial: number;
  nextDue: string | null;
  status: DebtStatus;
};

/** Une ligne par client : reste à payer, prochaine échéance, pire statut. */
export function groupByCustomer(
  rows: { customerId: string; name: string; phone: string | null; remaining: number; initial?: number; dueDate: string | null; status: string }[],
): CustomerDebtRow[] {
  const map = new Map<string, CustomerDebtRow & { statuses: DebtStatus[] }>();
  for (const r of rows) {
    const c = map.get(r.customerId) ?? {
      customerId: r.customerId, name: r.name, phone: r.phone, remaining: 0, initial: 0, nextDue: null, status: "paid" as DebtStatus, statuses: [],
    };
    c.remaining += r.remaining;
    if (r.remaining > 0) c.initial += Math.max(r.initial ?? r.remaining, r.remaining);
    c.statuses.push(r.status as DebtStatus);
    if (r.remaining > 0 && r.dueDate && (!c.nextDue || r.dueDate < c.nextDue)) c.nextDue = r.dueDate;
    map.set(r.customerId, c);
  }
  const order: Record<DebtStatus, number> = { late: 0, partial: 1, open: 2, paid: 3 };
  return [...map.values()]
    .map(({ statuses, ...c }) => ({ ...c, status: worstStatus(statuses) }))
    .sort((a, b) => order[a.status] - order[b.status] || (a.nextDue ?? "9999").localeCompare(b.nextDue ?? "9999"));
}

export function useDebtBook(shopId: string) {
  const q = useLiveQuery(
    db
      .select({
        customerId: customers.id,
        name: customers.name,
        phone: customers.phone,
        remaining: debts.amountRemaining,
        initial: debts.amountInitial,
        dueDate: debts.dueDate,
        status: debts.status,
      })
      .from(debts)
      .innerJoin(customers, eq(customers.id, debts.customerId))
      .where(and(eq(debts.shopId, shopId), isNull(debts.deletedAt))),
    [shopId],
  );
  return useMemo(() => {
    const today = todayIso();
    return {
      customers: groupByCustomer(q.data),
      totals: bucketTotals(q.data.map((d) => ({ remaining: d.remaining, dueDate: d.dueDate, status: d.status as DebtStatus })), today),
    };
  }, [q.data]);
}

export function useCustomerSearch(shopId: string, search: string) {
  const q = useLiveQuery(
    db
      .select()
      .from(customers)
      .where(and(eq(customers.shopId, shopId), isNull(customers.deletedAt), like(customers.name, `%${search.trim()}%`)))
      .orderBy(customers.name),
    [shopId, search],
  );
  return q.data;
}

export type HistoryItem = {
  id: string;
  kind: "credit" | "payment" | "payment_cancelled" | "reminder";
  amount: number | null;
  at: string;
  detail: string | null;
  saleId?: string | null;
};

export function useCustomerCard(customerId: string) {
  const customer = useLiveQuery(db.select().from(customers).where(eq(customers.id, customerId)), [customerId]).data[0] ?? null;
  const debtRows = useLiveQuery(
    db.select().from(debts).where(and(eq(debts.customerId, customerId), isNull(debts.deletedAt))).orderBy(desc(debts.createdAt)),
    [customerId],
  ).data;
  const paymentRows = useLiveQuery(
    db.select({ p: payments }).from(payments).innerJoin(debts, eq(debts.id, payments.debtId)).where(eq(debts.customerId, customerId)),
    [customerId],
  ).data.map((r) => r.p);
  const reminderRows = useLiveQuery(
    db.select({ r: reminders }).from(reminders).innerJoin(debts, eq(debts.id, reminders.debtId)).where(eq(debts.customerId, customerId)),
    [customerId],
  ).data.map((r) => r.r);

  return useMemo(() => {
    const initial = debtRows.reduce((s, d) => s + d.amountInitial, 0);
    const remaining = debtRows.reduce((s, d) => s + d.amountRemaining, 0);
    const reversed = new Set(paymentRows.map((p) => p.reversesId).filter(Boolean));
    const history: HistoryItem[] = [
      ...debtRows.map((d) => ({ id: d.id, kind: "credit" as const, amount: d.amountInitial, at: d.createdAt, detail: null, saleId: d.saleId })),
      ...paymentRows
        .filter((p) => !p.reversesId)
        .map((p) => ({
          id: p.id,
          kind: reversed.has(p.id) ? ("payment_cancelled" as const) : ("payment" as const),
          amount: p.amount,
          at: p.paidAt,
          detail: p.method,
        })),
      ...reminderRows.map((r) => ({ id: r.id, kind: "reminder" as const, amount: null, at: r.sentAt ?? r.createdAt, detail: r.channel })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    const openDebts = debtRows.filter((d) => d.amountRemaining > 0);
    const late = openDebts.filter((d) => d.status === "late");
    const oldestLate = late.map((d) => d.dueDate).filter(Boolean).sort()[0] ?? null;
    return {
      customer,
      initial,
      remaining,
      paid: initial - remaining,
      status: worstStatus(debtRows.map((d) => d.status as DebtStatus)),
      lateSince: oldestLate,
      mainDebtId: openDebts[0]?.id ?? null,
      history,
    };
  }, [customer, debtRows, paymentRows, reminderRows]);
}
