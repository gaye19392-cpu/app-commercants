/**
 * Carnet de dettes (module 2) : écritures locales hors ligne + file d'envoi.
 *
 * - Vente à crédit = une vente « credit » + une dette, dans UNE transaction.
 * - Un paiement est réparti sur les dettes du client (la plus ancienne échéance d'abord).
 * - Le reste à payer et le statut sont recalculés sur le téléphone avec la même règle que le
 *   serveur, qui refait le calcul de son côté (ces champs ne sont jamais envoyés).
 * - Un paiement ne se modifie jamais : « Annuler » crée une écriture d'annulation.
 */
import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { saveLocal, saveManyLocal, type LocalWrite } from "@/db/local";
import { customers, debts, payments } from "@/db/schema";
import { creditOf, type CustomerCredit } from "@/domain/customerCredit";
import { allocatePayment, computeDebtState, todayIso } from "@/domain/debts";
import { splitParts, splitState, type SplitAmounts } from "@/domain/split";
import { newId, nowIso } from "@/lib/ids";
import { deviceId } from "@/store/session";

import { buildSale, cartTotal, recordSale, type CartLine } from "./sales";

export type PaymentMethodPaid = "cash" | "wave" | "orange_money";
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export function createCustomer(input: { shopId: string; name: string; phone: string | null; smsConsent: boolean; promoConsent?: boolean }): string {
  const name = input.name.trim();
  if (!name) throw new Error("Nom obligatoire");
  const id = newId();
  saveLocal("customers", {
    id,
    shopId: input.shopId,
    name,
    phone: input.phone,
    smsConsent: input.smsConsent && Boolean(input.phone),
    smsConsentAt: input.smsConsent && input.phone ? nowIso() : null,
    promoConsent: Boolean(input.promoConsent && input.phone),
    promoConsentAt: input.promoConsent && input.phone ? nowIso() : null,
    deviceId: deviceId(),
  });
  return id;
}

/** Consentement du client aux rappels SMS (loi sénégalaise : explicite, horodaté, révocable). */
export function setSmsConsent(customerId: string, consent: boolean): void {
  const c = db.select().from(customers).where(eq(customers.id, customerId)).get();
  if (!c) return;
  saveLocal(
    "customers",
    { ...c, smsConsent: consent, smsConsentAt: consent ? nowIso() : null },
    { changedFields: ["smsConsent", "smsConsentAt"], baseVersion: c.version },
  );
}

/** Accord du client pour recevoir promos et nouveautés (explicite, horodaté, révocable). */
export function setPromoConsent(customerId: string, consent: boolean): void {
  const c = db.select().from(customers).where(eq(customers.id, customerId)).get();
  if (!c || (consent && !c.phone)) return;
  saveLocal(
    "customers",
    { ...c, promoConsent: consent, promoConsentAt: consent ? nowIso() : null },
    { changedFields: ["promoConsent", "promoConsentAt"], baseVersion: c.version },
  );
}

/** Recalcule localement le reste à payer et le statut (mise à jour locale, pas d'envoi). */
export function recomputeDebtLocal(tx: Tx, debtId: string, today = todayIso()): void {
  const debt = tx.select().from(debts).where(eq(debts.id, debtId)).get();
  if (!debt) return;
  const reversed = tx
    .select({ id: payments.reversesId })
    .from(payments)
    .where(sql`${payments.reversesId} IS NOT NULL`)
    .all()
    .map((r) => r.id!)
    .filter(Boolean);
  const paid =
    tx
      .select({ total: sql<number>`coalesce(sum(${payments.amount}), 0)` })
      .from(payments)
      .where(and(eq(payments.debtId, debtId), isNull(payments.reversesId), reversed.length ? notInArray(payments.id, reversed) : undefined))
      .get()?.total ?? 0;
  const state = computeDebtState(debt.amountInitial, Number(paid), debt.dueDate, today);
  tx.update(debts).set({ amountRemaining: state.remaining, status: state.status }).where(eq(debts.id, debtId)).run();
}

/** Vente à crédit : la vente et la dette sont enregistrées ensemble, ou pas du tout. */
export function recordCreditSale(input: {
  shopId: string;
  customerId: string;
  amount: number;
  dueDate: string | null;
  lines?: CartLine[];
  discount?: number;
  loyaltyReward?: boolean;
}): { saleId: string; debtId: string } {
  const sale = buildSale({
    shopId: input.shopId,
    total: input.amount,
    method: "credit",
    lines: input.lines,
    customerId: input.customerId,
    discount: input.discount,
    loyaltyReward: input.loyaltyReward,
  });
  const debtId = newId();
  const debt: LocalWrite = {
    table: "debts",
    row: {
      id: debtId,
      shopId: input.shopId,
      customerId: input.customerId,
      saleId: sale.saleId,
      amountInitial: sale.total,
      amountRemaining: sale.total,
      dueDate: input.dueDate,
      status: "open",
      deviceId: deviceId(),
    },
  };
  saveManyLocal([...sale.writes, debt], (tx) => {
    sale.updateStock(tx);
    recomputeDebtLocal(tx, debtId);
  });
  return { saleId: sale.saleId, debtId };
}

/**
 * Vente payée en plusieurs moyens (ex. 50 000 en espèces + 30 000 par Wave + 20 000 à crédit).
 * La vente, ses parts payées et la dette de la part à crédit sont enregistrées ensemble,
 * ou pas du tout. Une seule part = vente classique, enregistrée comme avant.
 */
export function recordSplitSale(input: {
  shopId: string;
  /** Montant tapé (vente au montant libre), avant la remise. */
  total: number;
  amounts: SplitAmounts;
  lines?: CartLine[];
  customerId?: string | null;
  dueDate?: string | null;
  discount?: number;
  loyaltyReward?: boolean;
}): { saleId: string; debtId: string | null } {
  const lines = input.lines?.filter((l) => l.qty > 0) ?? [];
  const discount = lines.length || input.loyaltyReward ? (input.discount ?? 0) : 0;
  const loyaltyReward = input.loyaltyReward;
  // Montant à payer (après remise) : c'est lui que se partagent les moyens de paiement.
  const total = (lines.length ? cartTotal(lines) : input.total) - discount;
  const state = splitState(total, input.amounts);
  if (!state.complete) throw new Error("La somme des parts doit être égale au total");
  if (state.needsCustomer && !input.customerId) throw new Error("Client obligatoire pour la part à crédit");
  const parts = splitParts(input.amounts);

  if (parts.length === 1) {
    const only = parts[0]!;
    if (only.method === "credit") {
      return recordCreditSale({ shopId: input.shopId, customerId: input.customerId!, amount: input.total, dueDate: input.dueDate ?? null, lines, discount, loyaltyReward });
    }
    const saleId = recordSale({ shopId: input.shopId, total: input.total, method: only.method, lines, customerId: input.customerId ?? null, discount, loyaltyReward });
    return { saleId, debtId: null };
  }

  const sale = buildSale({ shopId: input.shopId, total: input.total, method: "mixed", lines, customerId: input.customerId ?? null, discount, loyaltyReward });
  const device = deviceId();
  const writes: LocalWrite[] = [
    ...sale.writes,
    ...parts
      .filter((p) => p.method !== "credit")
      .map<LocalWrite>((p) => ({
        table: "sale_payments",
        row: { id: newId(), shopId: input.shopId, saleId: sale.saleId, method: p.method, amount: p.amount, deviceId: device },
      })),
  ];
  const debtId = state.credit > 0 ? newId() : null;
  if (debtId) {
    writes.push({
      table: "debts",
      row: {
        id: debtId,
        shopId: input.shopId,
        customerId: input.customerId!,
        saleId: sale.saleId,
        amountInitial: state.credit,
        amountRemaining: state.credit,
        dueDate: input.dueDate ?? null,
        status: "open",
        deviceId: device,
      },
    });
  }
  saveManyLocal(writes, (tx) => {
    sale.updateStock(tx);
    if (debtId) recomputeDebtLocal(tx, debtId);
  });
  return { saleId: sale.saleId, debtId };
}

function openDebtsOf(customerId: string) {
  return db
    .select()
    .from(debts)
    .where(and(eq(debts.customerId, customerId), isNull(debts.deletedAt), sql`${debts.amountRemaining} > 0`))
    .orderBy(asc(debts.dueDate))
    .all();
}

export function customerName(customerId: string): string | null {
  return db.select({ name: customers.name }).from(customers).where(eq(customers.id, customerId)).get()?.name ?? null;
}

export function customerRemaining(customerId: string): number {
  return openDebtsOf(customerId).reduce((s, d) => s + d.amountRemaining, 0);
}

/** Plafond, reste à payer, retard et plus grosse dette remboursée d'un client. */
export function customerCredit(customerId: string, today = todayIso()): CustomerCredit {
  const limit = db.select({ l: customers.creditLimit }).from(customers).where(eq(customers.id, customerId)).get()?.l ?? null;
  const rows = db
    .select({ amountInitial: debts.amountInitial, amountRemaining: debts.amountRemaining, dueDate: debts.dueDate })
    .from(debts)
    .where(and(eq(debts.customerId, customerId), isNull(debts.deletedAt)))
    .all();
  return creditOf(limit, rows, today);
}

/** Plafond de crédit du client (null : pas de plafond). Réservé au patron et au gérant. */
export function setCustomerCreditLimit(customerId: string, limit: number | null): void {
  const c = db.select().from(customers).where(eq(customers.id, customerId)).get();
  if (!c) return;
  const value = limit !== null && limit > 0 ? Math.round(limit) : null;
  if (value === c.creditLimit) return;
  saveLocal("customers", { ...c, creditLimit: value }, { changedFields: ["creditLimit"], baseVersion: c.version });
}

/**
 * Paiement reçu d'un client : réparti sur ses dettes. Renvoie les paiements créés et
 * le reste à payer du client après le paiement.
 */
export function recordPayment(input: {
  shopId: string;
  customerId: string;
  amount: number;
  method: PaymentMethodPaid;
}): { paymentIds: string[]; remaining: number } {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("Montant invalide");
  const open = openDebtsOf(input.customerId);
  const parts = allocatePayment(
    input.amount,
    open.map((d) => ({ id: d.id, remaining: d.amountRemaining, dueDate: d.dueDate, createdAt: d.createdAt })),
  );
  if (parts.length === 0) throw new Error("Aucune dette à payer");
  const paidAt = nowIso();
  const writes: LocalWrite[] = parts.map((p) => ({
    table: "payments",
    row: { id: newId(), shopId: input.shopId, debtId: p.debtId, amount: p.amount, method: input.method, paidAt, deviceId: deviceId() },
  }));
  saveManyLocal(writes, (tx) => {
    for (const p of parts) recomputeDebtLocal(tx, p.debtId);
  });
  return { paymentIds: writes.map((w) => w.row.id), remaining: customerRemaining(input.customerId) };
}

/** Annule des paiements (bouton « Annuler » juste après l'enregistrement). */
export function cancelPayments(paymentIds: string[]): void {
  if (paymentIds.length === 0) return;
  const originals = db.select().from(payments).where(inArray(payments.id, paymentIds)).all();
  const already = new Set(
    db.select({ id: payments.reversesId }).from(payments).where(inArray(payments.reversesId, paymentIds)).all().map((r) => r.id),
  );
  const todo = originals.filter((p) => !p.reversesId && !already.has(p.id));
  if (todo.length === 0) return;
  saveManyLocal(
    todo.map<LocalWrite>((p) => ({
      table: "payments",
      row: { id: newId(), shopId: p.shopId, debtId: p.debtId, amount: p.amount, method: p.method, paidAt: nowIso(), reversesId: p.id, deviceId: deviceId() },
    })),
    (tx) => {
      for (const p of todo) recomputeDebtLocal(tx, p.debtId);
    },
  );
}

/** Dettes dont l'échéance est passée → « en retard » (sur le téléphone, sans réseau). */
export function refreshLateLocal(shopId: string, today = todayIso()): void {
  db.update(debts)
    .set({ status: "late" })
    .where(
      and(
        eq(debts.shopId, shopId),
        inArray(debts.status, ["open", "partial"]),
        sql`${debts.dueDate} IS NOT NULL AND ${debts.dueDate} < ${today}`,
        sql`${debts.amountRemaining} > 0`,
      ),
    )
    .run();
}

/** Rappel envoyé par WhatsApp depuis le téléphone du commerçant (journal). */
export function logWhatsAppReminder(shopId: string, debtId: string): void {
  saveLocal("reminders", { id: newId(), shopId, debtId, channel: "whatsapp", status: "sent", sentAt: nowIso(), deviceId: deviceId() });
  db.update(debts).set({ lastReminderAt: nowIso() }).where(eq(debts.id, debtId)).run();
}

/** Rappel SMS : envoyé par le serveur dès la synchronisation, seulement avec consentement. */
export function requestSmsReminder(shopId: string, debtId: string): void {
  saveLocal("reminders", { id: newId(), shopId, debtId, channel: "sms", status: "pending", deviceId: deviceId() });
}
