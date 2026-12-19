/** Reçus : numéro par boutique (attribué sur le téléphone), données du reçu d'une vente. */
import { and, eq, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { saveLocal } from "@/db/local";
import { customers, debts, receipts, saleItems, salePayments, sales, shops } from "@/db/schema";
import { loyaltyCard, loyaltyProgram } from "@/domain/loyalty";
import { formatReceiptNumber, type ReceiptModel } from "@/domain/receipt";
import { newId } from "@/lib/ids";
import { deviceId } from "@/store/session";

import { loyaltySalesQuery } from "./loyalty";

/** Reçu existant de la vente, ou nouveau reçu avec le numéro suivant de la boutique. */
export function ensureReceipt(saleId: string): string {
  const existing = db.select().from(receipts).where(eq(receipts.saleId, saleId)).get();
  if (existing) return existing.number;
  const sale = db.select().from(sales).where(eq(sales.id, saleId)).get();
  if (!sale) throw new Error("Vente introuvable");
  const last =
    db
      .select({ n: sql<number>`coalesce(max(cast(${receipts.number} as integer)), 0)` })
      .from(receipts)
      .where(eq(receipts.shopId, sale.shopId))
      .get()?.n ?? 0;
  const number = formatReceiptNumber(Number(last) + 1);
  saveLocal("receipts", { id: newId(), shopId: sale.shopId, saleId, number, deviceId: deviceId() });
  return number;
}

export function useReceipt(saleId: string): ReceiptModel | null {
  const sale = useLiveQuery(db.select().from(sales).where(eq(sales.id, saleId)), [saleId]).data[0];
  const lines = useLiveQuery(db.select().from(saleItems).where(eq(saleItems.saleId, saleId)), [saleId]).data;
  const receipt = useLiveQuery(db.select().from(receipts).where(eq(receipts.saleId, saleId)), [saleId]).data[0];
  // La boutique de la vente (le compte peut en avoir plusieurs).
  const shop = useLiveQuery(db.select().from(shops).where(eq(shops.id, sale?.shopId ?? "")), [sale?.shopId]).data[0];
  const debt = useLiveQuery(db.select().from(debts).where(eq(debts.saleId, saleId)), [saleId]).data[0];
  const customer = useLiveQuery(db.select().from(customers).where(eq(customers.id, sale?.customerId ?? "")), [sale?.customerId]).data[0];
  const parts = useLiveQuery(db.select().from(salePayments).where(eq(salePayments.saleId, saleId)), [saleId]).data;
  // Carte de fidélité du client (achats non annulés dans la boutique).
  const history = useLiveQuery(loyaltySalesQuery(sale?.shopId ?? "", sale?.customerId ?? ""), [sale?.shopId, sale?.customerId]).data;
  const reversal = useLiveQuery(db.select({ id: sales.id }).from(sales).where(and(eq(sales.reversesId, saleId))), [saleId]).data[0];
  return useMemo(() => {
    if (!sale || !shop || !receipt) return null;
    const remaining = debt && !debt.deletedAt ? debt.amountRemaining : 0;
    const program = sale.customerId ? loyaltyProgram(shop) : null;
    const card = program ? loyaltyCard(history, program) : null;
    return {
      shopName: shop.name,
      shopPlace: [shop.zone, shop.city].filter(Boolean).join(", ") || null,
      shopPhone: shop.phone,
      shopAddress: shop.address,
      shopIds: [shop.ninea ? `NINEA ${shop.ninea}` : null, shop.rccm ? `RCCM ${shop.rccm}` : null].filter(Boolean).join(" · ") || null,
      shopLogo: shop.logo,
      number: receipt.number,
      date: sale.soldAt,
      lines: lines.map((l) => ({ label: l.label, qty: l.qty, unitPrice: l.unitPrice, originalPrice: l.originalPrice })),
      total: sale.total,
      discount: sale.discount,
      loyaltyReward: sale.loyaltyReward,
      loyalty: program && card ? { stamps: card.stamps, every: program.every, rewards: card.rewards, reward: program.reward } : null,
      paid: sale.total - remaining,
      remaining,
      method: sale.paymentMethod,
      parts: sale.paymentMethod === "mixed" ? mixedParts(sale.total, parts) : undefined,
      customerName: customer?.name ?? null,
      cancelled: Boolean(reversal),
    };
  }, [sale, shop, receipt, debt, customer, lines, reversal, parts, history]);
}

/** Parts d'une vente en plusieurs moyens, dans l'ordre espèces, Wave, Orange Money, puis crédit. */
function mixedParts(total: number, rows: { method: "cash" | "wave" | "orange_money"; amount: number }[]) {
  const order = ["cash", "wave", "orange_money"] as const;
  const paid = order
    .map((method) => ({ method, amount: rows.filter((r) => r.method === method).reduce((a, r) => a + r.amount, 0) }))
    .filter((p) => p.amount > 0);
  const credit = total - paid.reduce((a, p) => a + p.amount, 0);
  return credit > 0 ? [...paid, { method: "credit" as const, amount: credit }] : paid;
}

export function customerPhoneOfSale(saleId: string): string | null {
  const row = db
    .select({ phone: customers.phone })
    .from(sales)
    .innerJoin(customers, eq(customers.id, sales.customerId))
    .where(eq(sales.id, saleId))
    .get();
  return row?.phone ?? null;
}
