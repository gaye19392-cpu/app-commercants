/**
 * Devis et factures : enregistrés sur le téléphone (hors ligne), envoyés au serveur par la
 * synchronisation. Quand le client accepte, une vente est enregistrée (payée ou à crédit)
 * avec ses articles : stock, caisse, dettes et rapports suivent comme pour une vente normale.
 */
import { and, desc, eq, isNull } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { saveLocal } from "@/db/local";
import { customers, invoices, products, shops } from "@/db/schema";
import { addDays, todayIso } from "@/domain/debts";
import {
  invoiceError,
  invoiceState,
  invoiceSubtotal,
  nextNumber,
  parseItems,
  serializeItems,
  type InvoiceDoc,
  type InvoiceKind,
  type InvoiceLine,
} from "@/domain/invoices";
import { phoneKey } from "@/domain/orders";
import { newId } from "@/lib/ids";
import { deviceId } from "@/store/session";

import { createCustomer, recordCreditSale } from "./debts";
import { recordSale, type CartLine, type PaymentMethod } from "./sales";

export type Invoice = typeof invoices.$inferSelect;

export type InvoiceInput = {
  shopId: string;
  kind: InvoiceKind;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  lines: InvoiceLine[];
  discount: number;
  issuedOn: string;
  dueOn: string | null;
  note: string | null;
};

/** Numéro suivant pour ce type de document et cette année (numéros du téléphone). */
export function nextInvoiceNumber(shopId: string, kind: InvoiceKind, day: string = todayIso()): string {
  const numbers = db
    .select({ number: invoices.number })
    .from(invoices)
    .where(and(eq(invoices.shopId, shopId), eq(invoices.kind, kind)))
    .all()
    .map((r) => r.number);
  return nextNumber(kind, Number(day.slice(0, 4)), numbers);
}

function fields(input: InvoiceInput) {
  const error = invoiceError(input);
  if (error) throw new Error(error);
  const lines = input.lines.map((l) => ({ ...l, label: l.label.trim().slice(0, 120) }));
  return {
    customerId: input.customerId,
    customerName: input.customerName.trim().slice(0, 80),
    customerPhone: input.customerPhone,
    items: serializeItems(lines),
    discount: input.discount,
    total: invoiceSubtotal(lines) - input.discount,
    issuedOn: input.issuedOn,
    dueOn: input.dueOn && input.dueOn >= input.issuedOn ? input.dueOn : null,
    note: input.note?.trim() ? input.note.trim().slice(0, 300) : null,
  };
}

export function createInvoice(input: InvoiceInput): string {
  const id = newId();
  saveLocal("invoices", {
    id,
    shopId: input.shopId,
    kind: input.kind,
    number: nextInvoiceNumber(input.shopId, input.kind, input.issuedOn),
    status: "open",
    saleId: null,
    ...fields(input),
    deviceId: deviceId(),
  });
  return id;
}

/** Modifie un document encore en attente (un document accepté ou annulé ne bouge plus). */
export function updateInvoice(id: string, input: InvoiceInput): void {
  const current = db.select().from(invoices).where(eq(invoices.id, id)).get();
  if (!current || current.status !== "open") return;
  const next = fields(input);
  const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== current[k]);
  if (!changed.length) return;
  saveLocal("invoices", { ...current, ...next, deviceId: deviceId() }, { changedFields: changed, baseVersion: current.version });
}

function setStatus(current: Invoice, patch: Partial<Pick<Invoice, "status" | "saleId">>): void {
  const changed = (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => patch[k] !== current[k]);
  if (!changed.length) return;
  saveLocal("invoices", { ...current, ...patch, deviceId: deviceId() }, { changedFields: changed, baseVersion: current.version });
}

export function cancelInvoice(id: string): void {
  const current = db.select().from(invoices).where(eq(invoices.id, id)).get();
  if (current?.status === "open") setStatus(current, { status: "cancelled" });
}

/** Client de la boutique pour ce document : celui choisi, sinon même numéro, sinon nouveau. */
function customerFor(inv: Invoice): string {
  if (inv.customerId && db.select({ id: customers.id }).from(customers).where(eq(customers.id, inv.customerId)).get()) return inv.customerId;
  const key = phoneKey(inv.customerPhone);
  const found = key
    ? db
        .select({ id: customers.id, phone: customers.phone })
        .from(customers)
        .where(and(eq(customers.shopId, inv.shopId), isNull(customers.deletedAt)))
        .all()
        .find((c) => phoneKey(c.phone) === key)
    : undefined;
  return found?.id ?? createCustomer({ shopId: inv.shopId, name: inv.customerName, phone: inv.customerPhone, smsConsent: false });
}

/**
 * Le client accepte : vente payée (espèces, Wave, Orange Money) ou à crédit (dette avec
 * l'échéance du document). Une seule fois : le document garde le lien vers la vente.
 */
export function acceptInvoice(id: string, method: PaymentMethod): string {
  const inv = db.select().from(invoices).where(eq(invoices.id, id)).get();
  if (!inv) throw new Error("not_found");
  if (inv.saleId) return inv.saleId;
  if (inv.status !== "open") throw new Error("closed");
  const cost = (productId: string) => db.select({ c: products.buyPrice }).from(products).where(eq(products.id, productId)).get()?.c ?? 0;
  const lines: CartLine[] = parseItems(inv.items).map((l) => ({
    productId: l.productId ?? "",
    label: l.label,
    qty: l.qty,
    unitPrice: l.unitPrice,
    unitCost: l.productId ? cost(l.productId) : 0,
  }));
  const credit = method === "credit";
  // Vente à crédit : un client est obligatoire ; payée : on garde le client s'il est connu.
  const customerId = credit ? customerFor(inv) : inv.customerId;
  const today = todayIso();
  const saleId = credit
    ? recordCreditSale({
        shopId: inv.shopId,
        customerId: customerId!,
        amount: inv.total,
        dueDate: inv.dueOn && inv.dueOn >= today ? inv.dueOn : null,
        lines,
        discount: inv.discount,
      }).saleId
    : recordSale({ shopId: inv.shopId, total: 0, method, lines, customerId, discount: inv.discount });
  setStatus(inv, { status: "done", saleId });
  return saleId;
}

/** Le devis accepté devient une facture (mêmes lignes, échéance à 30 jours). */
export function invoiceFromQuote(quoteId: string): string {
  const quote = db.select().from(invoices).where(eq(invoices.id, quoteId)).get();
  if (!quote || quote.kind !== "quote" || quote.status !== "open") throw new Error("closed");
  const today = todayIso();
  const id = createInvoice({
    shopId: quote.shopId,
    kind: "invoice",
    customerId: quote.customerId,
    customerName: quote.customerName,
    customerPhone: quote.customerPhone,
    lines: parseItems(quote.items),
    discount: quote.discount,
    issuedOn: today,
    dueOn: addDays(today, 30),
    note: quote.note ? `${quote.note}\nSuite au devis n° ${quote.number}.` : `Suite au devis n° ${quote.number}.`,
  });
  setStatus(quote, { status: "done" });
  return id;
}

export function useInvoices(shopId: string, kind: InvoiceKind): Invoice[] {
  return useLiveQuery(
    db
      .select()
      .from(invoices)
      .where(and(eq(invoices.shopId, shopId), eq(invoices.kind, kind), isNull(invoices.deletedAt)))
      .orderBy(desc(invoices.issuedOn), desc(invoices.number)),
    [shopId, kind],
  ).data;
}

export function useInvoice(id: string): Invoice | null {
  return useLiveQuery(db.select().from(invoices).where(eq(invoices.id, id)), [id]).data[0] ?? null;
}

/** Le document prêt à imprimer (en-tête de la boutique, NINEA, logo). */
export function useInvoiceDoc(inv: Invoice | null): InvoiceDoc | null {
  const shop = useLiveQuery(db.select().from(shops).where(eq(shops.id, inv?.shopId ?? "")), [inv?.shopId]).data[0];
  return useMemo(() => {
    if (!inv || !shop) return null;
    return {
      kind: inv.kind,
      number: inv.number,
      issuedOn: inv.issuedOn,
      dueOn: inv.dueOn,
      customerName: inv.customerName,
      customerPhone: inv.customerPhone,
      lines: parseItems(inv.items),
      discount: inv.discount,
      total: inv.total,
      note: inv.note,
      state: invoiceState(inv, todayIso()),
      shopName: shop.name,
      shopPlace: [shop.zone, shop.city].filter(Boolean).join(", ") || null,
      shopPhone: shop.phone,
      shopAddress: shop.address,
      shopEmail: shop.email,
      shopIds: [shop.ninea ? `NINEA ${shop.ninea}` : null, shop.rccm ? `RCCM ${shop.rccm}` : null].filter(Boolean).join(" · ") || null,
      shopLogo: shop.logo,
    };
  }, [inv, shop]);
}
