/**
 * Lecture des données d'un rapport (ventes, dépenses, dettes, caisse, stock) sur la base du
 * téléphone : fonctionne hors ligne. Les écritures annulées et leurs annulations ne comptent pas.
 */
import { and, asc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { formatAmount } from "@/lib/format";
import { customers, debts, expenses, payments, products, saleItems, salePayments, sales, shops } from "@/db/schema";
import {
  cashJournal,
  saleShares,
  debtSummary,
  incomeStatement,
  stockValuation,
  type DebtRow,
  type ExpenseRow,
  type ItemRow,
  type PaymentRow,
  type Range,
  type SaleRow,
} from "@/domain/accounting";
import { lossSummary } from "@/domain/stockMovements";

import { listMovements } from "./stockMovements";

const notReversed = (table: typeof sales | typeof expenses | typeof payments) =>
  and(
    isNull(table.reversesId),
    sql`${table.id} NOT IN (SELECT reverses_id FROM ${table} WHERE reverses_id IS NOT NULL)`,
  );

export type ShopHeader = {
  name: string;
  place: string | null;
  phone: string | null;
  address?: string | null;
  email?: string | null;
  ninea?: string | null;
  rccm?: string | null;
  logo?: string | null;
};

export type ReportData = ReturnType<typeof loadReport>;

/** Libellés en français : les rapports imprimés sont des documents comptables. */
export const CATEGORY_LABELS: Record<string, string> = {
  goods: "Achat de marchandises",
  transport: "Transport",
  rent: "Loyer",
  electricity: "Électricité, eau",
  salary: "Salaires",
  food: "Nourriture",
  school: "École",
  other: "Autres dépenses",
};
export const METHOD_LABELS = { cash: "Espèces", wave: "Wave", orange_money: "OM", credit: "À crédit" } as const;

/** Moyen de paiement d'une vente pour les rapports (ex. « Espèces 50 000 F + Wave 30 000 F »). */
export function saleMethodLabel(s: SaleRow): string {
  if (s.method !== "mixed") return METHOD_LABELS[s.method];
  return saleShares(s)
    .map((p) => `${METHOD_LABELS[p.method]} ${formatAmount(p.amount)}`)
    .join(" + ");
}

export function loadReport(shopId: string, range: Range) {
  const shop = db.select().from(shops).where(eq(shops.id, shopId)).get();
  const header: ShopHeader = {
    name: shop?.name ?? "Mon commerce",
    place: [shop?.zone, shop?.city].filter(Boolean).join(", ") || null,
    phone: shop?.phone ?? null,
    address: shop?.address ?? null,
    email: shop?.email ?? null,
    ninea: shop?.ninea ?? null,
    rccm: shop?.rccm ?? null,
    logo: shop?.logo ?? null,
  };

  const saleRows: SaleRow[] = db
    .select({
      id: sales.id,
      at: sales.soldAt,
      total: sales.total,
      method: sales.paymentMethod,
      discount: sales.discount,
      customer: customers.name,
      items: sql<string | null>`(SELECT group_concat(CASE WHEN qty > 1 THEN qty || ' × ' || label ELSE label END, ', ') FROM sale_items WHERE sale_id = ${sales.id})`,
    })
    .from(sales)
    .leftJoin(customers, eq(customers.id, sales.customerId))
    .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, range.start), lt(sales.soldAt, range.end), notReversed(sales)))
    .orderBy(asc(sales.soldAt))
    .all();
  // Ventes en plusieurs moyens : on joint leurs parts payées.
  const mixedIds = saleRows.filter((s) => s.method === "mixed").map((s) => s.id);
  if (mixedIds.length) {
    const parts = db
      .select({ saleId: salePayments.saleId, method: salePayments.method, amount: salePayments.amount })
      .from(salePayments)
      .where(inArray(salePayments.saleId, mixedIds))
      .all();
    for (const s of saleRows) if (s.method === "mixed") s.parts = parts.filter((p) => p.saleId === s.id).map(({ method, amount }) => ({ method, amount }));
  }

  const itemRows: ItemRow[] = db
    .select({
      label: saleItems.label,
      qty: saleItems.qty,
      unitPrice: saleItems.unitPrice,
      unitCost: saleItems.unitCost,
      saleId: saleItems.saleId,
      originalPrice: saleItems.originalPrice,
    })
    .from(saleItems)
    .innerJoin(sales, eq(sales.id, saleItems.saleId))
    .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, range.start), lt(sales.soldAt, range.end), notReversed(sales)))
    .all();

  const expenseRows: ExpenseRow[] = db
    .select({ id: expenses.id, at: expenses.spentAt, amount: expenses.amount, category: expenses.category, wallet: expenses.wallet, note: expenses.note, method: expenses.method })
    .from(expenses)
    .where(and(eq(expenses.shopId, shopId), gte(expenses.spentAt, range.start), lt(expenses.spentAt, range.end), notReversed(expenses)))
    .orderBy(asc(expenses.spentAt))
    .all();

  const paymentRows: PaymentRow[] = db
    .select({ id: payments.id, at: payments.paidAt, amount: payments.amount, method: payments.method, customer: customers.name })
    .from(payments)
    .innerJoin(debts, eq(debts.id, payments.debtId))
    .innerJoin(customers, eq(customers.id, debts.customerId))
    .where(and(eq(payments.shopId, shopId), gte(payments.paidAt, range.start), lt(payments.paidAt, range.end), notReversed(payments)))
    .orderBy(asc(payments.paidAt))
    .all();

  const debtRows: DebtRow[] = db
    .select({
      id: debts.id,
      customer: customers.name,
      phone: customers.phone,
      createdAt: debts.createdAt,
      initial: debts.amountInitial,
      remaining: debts.amountRemaining,
      dueDate: debts.dueDate,
      status: debts.status,
    })
    .from(debts)
    .innerJoin(customers, eq(customers.id, debts.customerId))
    .where(and(eq(debts.shopId, shopId), isNull(debts.deletedAt)))
    .all();

  const stockRows = db
    .select({ name: products.name, qty: products.stockQty, buyPrice: products.buyPrice, sellPrice: products.sellPrice, unit: products.unit })
    .from(products)
    .where(and(eq(products.shopId, shopId), isNull(products.deletedAt)))
    .all();

  const topProducts = topItems(itemRows);
  // Pertes, inventaires et réassorts de la période (au prix d'achat du moment).
  const movements = listMovements(shopId, range);

  return {
    header,
    range,
    sales: saleRows,
    expenses: expenseRows,
    payments: paymentRows,
    income: incomeStatement(saleRows, expenseRows, itemRows),
    journal: cashJournal(saleRows, paymentRows, expenseRows, {
      sale: "Vente",
      payment: (c) => `Remboursement · ${c}`,
      expense: (e) => [e.wallet === "personal" ? "Maison" : CATEGORY_LABELS[e.category] ?? e.category, e.note].filter(Boolean).join(" · "),
    }),
    debts: debtSummary(debtRows, paymentRows, range),
    stock: stockValuation(stockRows),
    movements,
    losses: lossSummary(movements),
    topProducts,
  };
}

/** Produits les plus vendus de la période (quantité et montant). */
export function topItems(items: ItemRow[], limit = 10) {
  const map = new Map<string, { label: string; qty: number; amount: number }>();
  for (const i of items) {
    const p = map.get(i.label) ?? { label: i.label, qty: 0, amount: 0 };
    p.qty += i.qty;
    p.amount += i.qty * i.unitPrice;
    map.set(i.label, p);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label)).slice(0, limit);
}
