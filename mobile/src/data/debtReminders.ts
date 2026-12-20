/** Rappels de dettes du jour : dettes ouvertes, rappels envoyés et paiements, en direct. */
import { and, eq, gt, gte, isNull, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { customers, debts, payments, reminders } from "@/db/schema";
import { addDays, todayIso } from "@/domain/debts";
import { reminderEffect, reminderList, type OpenDebtRow, type PaymentRow, type ReminderRow } from "@/domain/debtReminders";

/** Fenêtre de « l'effet des rappels ». */
export const EFFECT_WINDOW_DAYS = 30;

export function openDebtsQuery(shopId: string) {
  return db
    .select({ id: debts.id, customerId: debts.customerId, name: customers.name, phone: customers.phone, remaining: debts.amountRemaining, dueDate: debts.dueDate, createdAt: debts.createdAt })
    .from(debts)
    .innerJoin(customers, eq(customers.id, debts.customerId))
    .where(and(eq(debts.shopId, shopId), isNull(debts.deletedAt), gt(debts.amountRemaining, 0)));
}

/** Rappels envoyés (WhatsApp, ou SMS parti) depuis `since`, avec le client de la dette. */
export function remindersQuery(shopId: string, since: string) {
  const at = sql<string>`coalesce(${reminders.sentAt}, ${reminders.createdAt})`;
  return db
    .select({ customerId: debts.customerId, at })
    .from(reminders)
    .innerJoin(debts, eq(debts.id, reminders.debtId))
    .where(and(eq(reminders.shopId, shopId), isNull(reminders.deletedAt), sql`${reminders.status} IN ('sent', 'pending')`, gte(at, since)));
}

/** Paiements de dettes depuis `since` (les paires paiement + annulation ne comptent pas). */
export function paymentsQuery(shopId: string, since: string) {
  return db
    .select({ customerId: debts.customerId, amount: payments.amount, at: payments.paidAt })
    .from(payments)
    .innerJoin(debts, eq(debts.id, payments.debtId))
    .where(
      and(
        eq(payments.shopId, shopId),
        gte(payments.paidAt, since),
        isNull(payments.reversesId),
        sql`${payments.id} NOT IN (SELECT reverses_id FROM payments WHERE reverses_id IS NOT NULL)`,
      ),
    );
}

const sinceOf = (today: string) => addDays(today, -EFFECT_WINDOW_DAYS);

function build(open: OpenDebtRow[], sent: ReminderRow[], paid: PaymentRow[], today: string) {
  return { ...reminderList(open, sent, today), effect: reminderEffect(sent, paid, sinceOf(today)) };
}

export type DebtReminders = ReturnType<typeof build>;

export function loadDebtReminders(shopId: string, today = todayIso()): DebtReminders {
  const since = sinceOf(today);
  return build(openDebtsQuery(shopId).all(), remindersQuery(shopId, since).all(), paymentsQuery(shopId, since).all(), today);
}

export function useDebtReminders(shopId: string): DebtReminders {
  const today = todayIso();
  const since = sinceOf(today);
  const open = useLiveQuery(openDebtsQuery(shopId), [shopId]).data;
  const sent = useLiveQuery(remindersQuery(shopId, since), [shopId, since]).data;
  const paid = useLiveQuery(paymentsQuery(shopId, since), [shopId, since]).data;
  return useMemo(() => build(open, sent, paid, today), [open, sent, paid, today]);
}
