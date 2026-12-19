/**
 * Ventes et dépenses : écritures locales (hors ligne) + file d'envoi.
 *
 * - Une vente et ses lignes sont écrites dans UNE transaction.
 * - Le stock local baisse tout de suite (le serveur refait le calcul de son côté).
 * - « Annuler » ne supprime jamais rien : une écriture d'annulation (reverses_id) est créée,
 *   et le stock est remis.
 */
import { and, eq, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { saveManyLocal, type LocalWrite } from "@/db/local";
import { expenses, products, saleItems, sales } from "@/db/schema";
import { newId, nowIso } from "@/lib/ids";
import { deviceId } from "@/store/session";

export type PaymentMethod = "cash" | "wave" | "orange_money" | "credit";
/** Moyen enregistré sur une vente : « mixed » = plusieurs moyens (voir sale_payments). */
export type SaleMethod = PaymentMethod | "mixed";
export type ExpenseCategory = "goods" | "transport" | "rent" | "electricity" | "salary" | "food" | "school" | "other";
export type Wallet = "business" | "personal";
/** Caisse d'où sort ou entre l'argent (le crédit n'en est pas une). */
export type CashMethod = Exclude<PaymentMethod, "credit">;

export type CartLine = {
  /** Vide : ligne libre (service, transport… d'un devis), sans produit ni stock. */
  productId: string;
  label: string;
  qty: number;
  unitPrice: number;
  unitCost: number;
  /** Prix normal quand une promotion a baissé unitPrice. */
  originalPrice?: number | null;
};

export function cartTotal(lines: CartLine[]): number {
  return lines.reduce((sum, l) => sum + l.qty * l.unitPrice, 0);
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Écritures d'une vente (vente + lignes) et mise à jour du stock local, sans les exécuter. */
export function buildSale(input: {
  shopId: string;
  total: number;
  method: SaleMethod;
  lines?: CartLine[];
  customerId?: string | null;
  /** Remise (F) : sur le panier (patron et gérant), ou récompense de fidélité. */
  discount?: number;
  /** La remise contient la récompense de la carte de fidélité du client. */
  loyaltyReward?: boolean;
}): { saleId: string; total: number; writes: LocalWrite[]; updateStock: (tx: Tx) => void } {
  const lines = input.lines?.filter((l) => l.qty > 0) ?? [];
  // Vente au montant libre : seule la récompense de fidélité est déduite du montant tapé.
  const discount = lines.length || input.loyaltyReward ? (input.discount ?? 0) : 0;
  if (!Number.isInteger(discount) || discount < 0) throw new Error("Remise invalide");
  const total = (lines.length ? cartTotal(lines) : input.total) - discount;
  if (!Number.isInteger(total) || total <= 0) throw new Error("Montant invalide");
  const saleId = newId();
  const device = deviceId();
  const writes: LocalWrite[] = [
    {
      table: "sales",
      row: {
        id: saleId,
        shopId: input.shopId,
        total,
        discount,
        loyaltyReward: Boolean(input.loyaltyReward && discount > 0),
        paymentMethod: input.method,
        soldAt: nowIso(),
        customerId: input.customerId ?? null,
        deviceId: device,
      },
    },
    ...lines.map<LocalWrite>((l) => ({
      table: "sale_items",
      row: {
        id: newId(),
        shopId: input.shopId,
        saleId,
        productId: l.productId || null,
        label: l.label,
        qty: l.qty,
        unitPrice: l.unitPrice,
        unitCost: l.unitCost,
        originalPrice: l.originalPrice ?? null,
        deviceId: device,
      },
    })),
  ];
  const updateStock = (tx: Tx) => {
    for (const l of lines) {
      if (!l.productId) continue;
      tx.update(products)
        .set({ stockQty: sql`${products.stockQty} - ${l.qty}` })
        .where(eq(products.id, l.productId))
        .run();
    }
  };
  return { saleId, total, writes, updateStock };
}

export function recordSale(input: {
  shopId: string;
  total: number;
  method: PaymentMethod;
  lines?: CartLine[];
  customerId?: string | null;
  discount?: number;
  loyaltyReward?: boolean;
}): string {
  const sale = buildSale(input);
  saveManyLocal(sale.writes, sale.updateStock);
  return sale.saleId;
}

/** Annule une vente (bouton « Annuler » du message de confirmation). Sans effet si déjà annulée. */
export function cancelSale(saleId: string): string | null {
  const original = db.select().from(sales).where(eq(sales.id, saleId)).get();
  if (!original || original.reversesId) return null;
  const already = db.select({ id: sales.id }).from(sales).where(eq(sales.reversesId, saleId)).get();
  if (already) return null;
  const items = db.select().from(saleItems).where(eq(saleItems.saleId, saleId)).all();
  const reversalId = newId();
  saveManyLocal(
    [
      {
        table: "sales",
        row: {
          id: reversalId,
          shopId: original.shopId,
          total: original.total,
          paymentMethod: original.paymentMethod,
          soldAt: nowIso(),
          customerId: original.customerId,
          reversesId: saleId,
          deviceId: deviceId(),
        },
      },
    ],
    (tx) => {
      for (const item of items) {
        if (!item.productId) continue;
        tx.update(products)
          .set({ stockQty: sql`${products.stockQty} + ${item.qty}` })
          .where(and(eq(products.id, item.productId), eq(products.shopId, original.shopId)))
          .run();
      }
    },
  );
  return reversalId;
}

export function recordExpense(input: {
  shopId: string;
  amount: number;
  category: ExpenseCategory;
  wallet: Wallet;
  note?: string | null;
  /** Caisse d'où sort l'argent (journal de caisse). Espèces par défaut. */
  method?: CashMethod;
}): string {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("Montant invalide");
  const id = newId();
  saveManyLocal([
    {
      table: "expenses",
      row: {
        id,
        shopId: input.shopId,
        amount: input.amount,
        category: input.category,
        wallet: input.wallet,
        method: input.method ?? "cash",
        note: input.note?.trim() || null,
        spentAt: nowIso(),
        deviceId: deviceId(),
      },
    },
  ]);
  return id;
}

export function cancelExpense(expenseId: string): string | null {
  const original = db.select().from(expenses).where(eq(expenses.id, expenseId)).get();
  if (!original || original.reversesId) return null;
  if (db.select({ id: expenses.id }).from(expenses).where(eq(expenses.reversesId, expenseId)).get()) return null;
  const id = newId();
  saveManyLocal([
    {
      table: "expenses",
      row: {
        id,
        shopId: original.shopId,
        amount: original.amount,
        category: original.category,
        wallet: original.wallet,
        method: original.method,
        supplierId: original.supplierId,
        spentAt: nowIso(),
        reversesId: expenseId,
        deviceId: deviceId(),
      },
    },
  ]);
  return id;
}
