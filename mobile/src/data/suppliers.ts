/**
 * Fournisseurs : fiches, achats, paiements (sur le téléphone, hors ligne, puis envoyés au
 * serveur). Un paiement est une dépense « marchandise » du commerce liée au fournisseur :
 * la caisse, la clôture et le bénéfice le comptent sans rien changer ailleurs.
 */
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { deleteLocal, saveLocal, saveManyLocal, type LocalWrite } from "@/db/local";
import { expenses, products, supplierPurchases, suppliers } from "@/db/schema";
import {
  paymentNote,
  supplierBalances,
  supplierBook,
  supplierHistory,
  userNote,
  type PurchaseRow,
  type SupplierPaymentRow,
} from "@/domain/suppliers";
import { newId, nowIso } from "@/lib/ids";
import { deviceId } from "@/store/session";

import { cancelExpense } from "./sales";
import { prepareMovements } from "./stockMovements";

export type PaidMethod = "cash" | "wave" | "orange_money";

const cleanNote = (note?: string | null) => (note?.trim() ? note.trim().slice(0, 200) : null);

export function createSupplier(input: { shopId: string; name: string; phone: string | null; notes?: string | null }): string {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Nom obligatoire");
  const id = newId();
  saveLocal("suppliers", {
    id,
    shopId: input.shopId,
    name,
    phone: input.phone,
    notes: input.notes?.trim() || null,
    deviceId: deviceId(),
  });
  return id;
}

export function updateSupplier(id: string, input: { name: string; phone: string | null; notes?: string | null }): void {
  const s = db.select().from(suppliers).where(eq(suppliers.id, id)).get();
  const name = input.name.trim().slice(0, 80);
  if (!s || !name) return;
  saveLocal(
    "suppliers",
    { ...s, name, phone: input.phone, notes: input.notes?.trim() || null },
    { changedFields: ["name", "phone", "notes"], baseVersion: s.version },
  );
}

/** Retire un fournisseur de la liste (seulement s'il ne reste rien à lui payer). */
export function removeSupplier(id: string): boolean {
  const s = db.select().from(suppliers).where(eq(suppliers.id, id)).get();
  if (!s) return false;
  const balance = supplierBalances(purchasesOf(s.shopId, id), paymentsOf(s.shopId, id)).get(id);
  if (balance && balance.owed !== 0) return false;
  deleteLocal("suppliers", id);
  return true;
}

function paymentRow(input: { id: string; shopId: string; supplierId: string; supplierName: string; amount: number; method: PaidMethod; note?: string | null }): LocalWrite {
  return {
    table: "expenses",
    row: {
      id: input.id,
      shopId: input.shopId,
      amount: input.amount,
      category: "goods",
      wallet: "business",
      method: input.method,
      note: paymentNote(input.supplierName, input.note),
      spentAt: nowIso(),
      supplierId: input.supplierId,
      deviceId: deviceId(),
    },
  };
}

const valid = (n: number) => Number.isInteger(n) && n > 0;

function supplierName(id: string): string {
  const s = db.select({ name: suppliers.name }).from(suppliers).where(eq(suppliers.id, id)).get();
  if (!s) throw new Error("Fournisseur introuvable");
  return s.name;
}

type PurchaseInput = {
  shopId: string;
  supplierId: string;
  amount: number;
  paidNow: number;
  method: PaidMethod;
  note?: string | null;
};

/** Lignes d'un achat (et de la part payée tout de suite), sans les écrire. */
function purchaseWrites(input: PurchaseInput): { writes: LocalWrite[]; purchaseId: string; paymentId: string | null } {
  if (!valid(input.amount)) throw new Error("Montant invalide");
  if (!Number.isInteger(input.paidNow) || input.paidNow < 0 || input.paidNow > input.amount) throw new Error("Montant payé invalide");
  const name = supplierName(input.supplierId);
  const purchaseId = newId();
  const paymentId = input.paidNow > 0 ? newId() : null;
  const writes: LocalWrite[] = [
    {
      table: "supplier_purchases",
      row: {
        id: purchaseId,
        shopId: input.shopId,
        supplierId: input.supplierId,
        amount: input.amount,
        purchasedAt: nowIso(),
        note: cleanNote(input.note),
        deviceId: deviceId(),
      },
    },
  ];
  if (paymentId) {
    writes.push(paymentRow({ id: paymentId, shopId: input.shopId, supplierId: input.supplierId, supplierName: name, amount: input.paidNow, method: input.method, note: input.note }));
  }
  return { writes, purchaseId, paymentId };
}

/**
 * Achat reçu. `paidNow` : la part payée tout de suite (0 = tout à crédit), enregistrée comme
 * un paiement en même temps (une seule transaction).
 */
export function recordPurchase(input: PurchaseInput): { purchaseId: string; paymentId: string | null } {
  const { writes, purchaseId, paymentId } = purchaseWrites(input);
  saveManyLocal(writes);
  return { purchaseId, paymentId };
}

/** Note d'un achat fait au réassort : « 10 × Riz parfumé 5 kg ». */
export function restockNote(qty: number, productName: string): string {
  return `${qty} × ${productName}`.slice(0, 200);
}

/**
 * Réassort acheté chez un fournisseur : le stock monte (mouvement « réassort » noté avec le
 * nom du fournisseur), l'achat et la part payée sont enregistrés, le tout en UNE transaction.
 * `stockAlreadySet` : nouveau produit créé avec son stock de départ (pas de mouvement).
 */
export function recordRestockPurchase(
  input: Omit<PurchaseInput, "note"> & { productId: string; qty: number; stockAlreadySet?: boolean },
): { purchaseId: string; paymentId: string | null } {
  if (!Number.isInteger(input.qty) || input.qty <= 0) throw new Error("invalid_qty");
  const product = db.select({ name: products.name }).from(products).where(eq(products.id, input.productId)).get();
  if (!product) throw new Error("unknown_product");
  const purchase = purchaseWrites({ ...input, note: restockNote(input.qty, product.name) });
  const writes = [...purchase.writes];
  let applyStock: Parameters<typeof saveManyLocal>[1];
  if (!input.stockAlreadySet) {
    const moves = prepareMovements(input.shopId, [
      { productId: input.productId, kind: "restock", qtyDelta: input.qty, note: supplierName(input.supplierId) },
    ]);
    writes.unshift(...moves.writes);
    applyStock = moves.applyStock;
  }
  saveManyLocal(writes, applyStock);
  return { purchaseId: purchase.purchaseId, paymentId: purchase.paymentId };
}

/** Fournisseur tout juste créé depuis un autre écran (réassort) : choisi au retour. */
let picked: string | null = null;
export function setPickedSupplier(id: string): void {
  picked = id;
}
export function takePickedSupplier(): string | null {
  const id = picked;
  picked = null;
  return id;
}

/** Paiement à un fournisseur (dépense « marchandise » du commerce). */
export function recordSupplierPayment(input: { shopId: string; supplierId: string; amount: number; method: PaidMethod; note?: string | null }): string {
  if (!valid(input.amount)) throw new Error("Montant invalide");
  const id = newId();
  saveManyLocal([paymentRow({ ...input, id, supplierName: supplierName(input.supplierId) })]);
  return id;
}

export function cancelPurchase(purchaseId: string): string | null {
  const original = db.select().from(supplierPurchases).where(eq(supplierPurchases.id, purchaseId)).get();
  if (!original || original.reversesId) return null;
  if (db.select({ id: supplierPurchases.id }).from(supplierPurchases).where(eq(supplierPurchases.reversesId, purchaseId)).get()) return null;
  const id = newId();
  saveLocal("supplier_purchases", {
    id,
    shopId: original.shopId,
    supplierId: original.supplierId,
    amount: original.amount,
    purchasedAt: nowIso(),
    reversesId: purchaseId,
    deviceId: deviceId(),
  });
  return id;
}

/** Annule un achat ou un paiement (écriture inverse, rien n'est effacé). */
export function cancelSupplierEntry(kind: "purchase" | "payment", id: string): string | null {
  return kind === "purchase" ? cancelPurchase(id) : cancelExpense(id);
}

// ---------------------------------------------------------------- Lectures

const purchasesQuery = (shopId: string, supplierId?: string) =>
  db
    .select({
      id: supplierPurchases.id,
      supplierId: supplierPurchases.supplierId,
      amount: supplierPurchases.amount,
      at: supplierPurchases.purchasedAt,
      note: supplierPurchases.note,
      reversesId: supplierPurchases.reversesId,
    })
    .from(supplierPurchases)
    .where(
      and(
        eq(supplierPurchases.shopId, shopId),
        isNull(supplierPurchases.deletedAt),
        supplierId ? eq(supplierPurchases.supplierId, supplierId) : undefined,
      ),
    );

const paymentsQuery = (shopId: string, supplierId?: string) =>
  db
    .select({
      id: expenses.id,
      supplierId: expenses.supplierId,
      amount: expenses.amount,
      at: expenses.spentAt,
      note: expenses.note,
      reversesId: expenses.reversesId,
      method: expenses.method,
    })
    .from(expenses)
    .where(
      and(
        eq(expenses.shopId, shopId),
        isNull(expenses.deletedAt),
        supplierId ? eq(expenses.supplierId, supplierId) : isNotNull(expenses.supplierId),
      ),
    );

const suppliersQuery = (shopId: string) =>
  db
    .select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone, notes: suppliers.notes, createdAt: suppliers.createdAt })
    .from(suppliers)
    .where(and(eq(suppliers.shopId, shopId), isNull(suppliers.deletedAt)))
    .orderBy(desc(suppliers.createdAt));

const asPayments = (rows: { supplierId: string | null }[]) => rows as SupplierPaymentRow[];

function purchasesOf(shopId: string, supplierId?: string): PurchaseRow[] {
  return purchasesQuery(shopId, supplierId).all();
}

function paymentsOf(shopId: string, supplierId?: string): SupplierPaymentRow[] {
  return asPayments(paymentsQuery(shopId, supplierId).all());
}

/** Liste et total dû (lecture directe, pour les tests et les calculs ponctuels). */
export function loadSupplierBook(shopId: string) {
  return supplierBook(suppliersQuery(shopId).all(), supplierBalances(purchasesOf(shopId), paymentsOf(shopId)));
}

export function useSupplierBook(shopId: string) {
  const list = useLiveQuery(suppliersQuery(shopId), [shopId]).data;
  const purchases = useLiveQuery(purchasesQuery(shopId), [shopId]).data;
  const payments = useLiveQuery(paymentsQuery(shopId), [shopId]).data;
  return useMemo(() => supplierBook(list ?? [], supplierBalances(purchases ?? [], asPayments(payments ?? []))), [list, purchases, payments]);
}

export function loadSupplierCard(shopId: string, supplierId: string) {
  return supplierCard(
    db.select().from(suppliers).where(eq(suppliers.id, supplierId)).get() ?? null,
    purchasesOf(shopId, supplierId),
    paymentsOf(shopId, supplierId),
  );
}

function supplierCard(supplier: typeof suppliers.$inferSelect | null, purchases: PurchaseRow[], payments: SupplierPaymentRow[]) {
  const balance = (supplier && supplierBalances(purchases, payments).get(supplier.id)) || { purchased: 0, paid: 0, owed: 0, lastAt: null };
  const history = supplierHistory(purchases, payments).map((h) => ({
    ...h,
    note: h.kind === "payment" && supplier ? userNote(supplier.name, h.note) : h.note,
  }));
  return { supplier: supplier && !supplier.deletedAt ? supplier : null, ...balance, history };
}

export function useSupplierCard(shopId: string, supplierId: string) {
  const s = useLiveQuery(db.select().from(suppliers).where(eq(suppliers.id, supplierId)), [supplierId]).data;
  const purchases = useLiveQuery(purchasesQuery(shopId, supplierId), [shopId, supplierId]).data;
  const payments = useLiveQuery(paymentsQuery(shopId, supplierId), [shopId, supplierId]).data;
  return useMemo(() => supplierCard(s?.[0] ?? null, purchases ?? [], asPayments(payments ?? [])), [s, purchases, payments]);
}
