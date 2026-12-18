/** Fournisseurs : règles (dû, avance, annulations) et enregistrement sur une vraie base. */
import { db } from "@/db/client";
import { expenses, outbox, products, stockMovements, supplierPurchases, suppliers } from "@/db/schema";
import { loadReport } from "@/data/accounting";
import { createProduct } from "@/data/products";
import {
  cancelSupplierEntry,
  createSupplier,
  loadSupplierBook,
  loadSupplierCard,
  recordPurchase,
  recordRestockPurchase,
  restockNote,
  recordSupplierPayment,
  removeSupplier,
  updateSupplier,
} from "@/data/suppliers";
import { effective, paymentNote, supplierBalances, supplierBook, supplierHistory, userNote, type PurchaseRow } from "@/domain/suppliers";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";

beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

const row = (over: Partial<PurchaseRow>): PurchaseRow => ({ id: "p1", supplierId: "s1", amount: 1000, at: "2026-12-18T08:00:00.000Z", note: null, reversesId: null, ...over });

describe("règles", () => {
  it("dû = achats − paiements ; les paires annulées ne comptent pas", () => {
    const purchases = [row({ id: "a", amount: 150000 }), row({ id: "b", amount: 9000 }), row({ id: "c", amount: 9000, reversesId: "b" })];
    const payments = [{ ...row({ id: "x", amount: 50000 }), method: "wave" as const }];
    expect(effective(purchases).map((p) => p.id)).toEqual(["a"]);
    expect(supplierBalances(purchases, payments).get("s1")).toMatchObject({ purchased: 150000, paid: 50000, owed: 100000 });
  });

  it("payer avant de recevoir donne une avance (dû négatif), sans compter dans le total dû", () => {
    const balances = supplierBalances([], [{ ...row({ id: "x", amount: 20000 }), method: "cash" }]);
    expect(balances.get("s1")!.owed).toBe(-20000);
    const book = supplierBook([{ id: "s1", name: "Boulangerie", phone: null }], balances);
    expect(book.totalOwed).toBe(0);
    expect(book.owedCount).toBe(0);
  });

  it("la liste met en premier ceux à qui on doit le plus", () => {
    const balances = supplierBalances([row({ supplierId: "a", amount: 5000 }), row({ id: "p2", supplierId: "b", amount: 90000 })], []);
    const book = supplierBook(
      [
        { id: "z", name: "Zéro", phone: null },
        { id: "a", name: "Awa", phone: null },
        { id: "b", name: "Bineta", phone: null },
      ],
      balances,
    );
    expect(book.lines.map((l) => l.id)).toEqual(["b", "a", "z"]);
    expect(book.totalOwed).toBe(95000);
    expect(book.owedCount).toBe(2);
  });

  it("historique : écritures annulées barrées, annulations cachées", () => {
    const h = supplierHistory(
      [row({ id: "a", at: "2026-12-18T08:00:00.000Z" }), row({ id: "r", reversesId: "a", at: "2026-12-18T09:00:00.000Z" })],
      [{ ...row({ id: "x", at: "2026-12-18T10:00:00.000Z" }), method: null }],
    );
    expect(h.map((i) => [i.id, i.kind, i.cancelled, i.method])).toEqual([
      ["x", "payment", false, "cash"],
      ["a", "purchase", true, null],
    ]);
  });

  it("la note du paiement garde le nom du fournisseur pour les rapports", () => {
    expect(paymentNote("Sandaga")).toBe("Sandaga");
    expect(paymentNote("Sandaga", " reste du riz ")).toBe("Sandaga · reste du riz");
    expect(userNote("Sandaga", "Sandaga · reste du riz")).toBe("reste du riz");
    expect(userNote("Sandaga", "Sandaga")).toBeNull();
    expect(userNote("Sandaga", "autre")).toBe("autre");
  });
});

describe("enregistrement", () => {
  it("achat payé en partie : un achat et un paiement (dépense marchandise) dans la file d'envoi", () => {
    const id = createSupplier({ shopId: SHOP, name: "  Grossiste Sandaga ", phone: "+221770000000" });
    const { purchaseId, paymentId } = recordPurchase({ shopId: SHOP, supplierId: id, amount: 150000, paidNow: 50000, method: "wave", note: "10 sacs" });
    expect(paymentId).not.toBeNull();
    const pay = db.select().from(expenses).get()!;
    expect(pay).toMatchObject({ amount: 50000, category: "goods", wallet: "business", method: "wave", supplierId: id, note: "Grossiste Sandaga · 10 sacs" });
    expect(db.select().from(supplierPurchases).get()).toMatchObject({ id: purchaseId, amount: 150000, note: "10 sacs" });
    expect(db.select().from(outbox).all().map((o) => o.tableName)).toEqual(["suppliers", "supplier_purchases", "expenses"]);
    const sent = db.select().from(outbox).all().find((o) => o.tableName === "expenses")!.payload as Record<string, unknown>;
    expect(sent.supplier_id).toBe(id);

    const card = loadSupplierCard(SHOP, id);
    expect(card).toMatchObject({ purchased: 150000, paid: 50000, owed: 100000 });
    expect(card.history.find((h) => h.kind === "payment")!.note).toBe("10 sacs");
    expect(loadSupplierBook(SHOP)).toMatchObject({ totalOwed: 100000, owedCount: 1 });
  });

  it("le paiement sort de la caisse et compte comme achat de marchandise dans les rapports", () => {
    const id = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    recordPurchase({ shopId: SHOP, supplierId: id, amount: 30000, paidNow: 0, method: "cash" });
    recordSupplierPayment({ shopId: SHOP, supplierId: id, amount: 10000, method: "cash" });
    const report = loadReport(SHOP, { start: "2000-01-01T00:00:00.000Z", end: "2100-01-01T00:00:00.000Z" });
    expect(report.expenses.map((e) => [e.amount, e.category])).toEqual([[10000, "goods"]]);
    expect(loadSupplierCard(SHOP, id).owed).toBe(20000);
  });

  it("annuler un achat ou un paiement rétablit le dû, une seule fois", () => {
    const id = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    const { purchaseId } = recordPurchase({ shopId: SHOP, supplierId: id, amount: 30000, paidNow: 0, method: "cash" });
    const pay = recordSupplierPayment({ shopId: SHOP, supplierId: id, amount: 10000, method: "orange_money" });
    expect(cancelSupplierEntry("payment", pay)).not.toBeNull();
    expect(cancelSupplierEntry("payment", pay)).toBeNull();
    const reversal = db.select().from(expenses).all().find((e) => e.reversesId === pay)!;
    expect(reversal).toMatchObject({ supplierId: id, method: "orange_money", category: "goods" });
    expect(loadSupplierCard(SHOP, id).owed).toBe(30000);
    expect(cancelSupplierEntry("purchase", purchaseId)).not.toBeNull();
    expect(loadSupplierCard(SHOP, id).owed).toBe(0);
    expect(loadSupplierCard(SHOP, id).history.map((h) => h.cancelled)).toEqual([true, true]);
  });

  it("montants refusés", () => {
    const id = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    expect(() => recordPurchase({ shopId: SHOP, supplierId: id, amount: 0, paidNow: 0, method: "cash" })).toThrow();
    expect(() => recordPurchase({ shopId: SHOP, supplierId: id, amount: 100, paidNow: 200, method: "cash" })).toThrow();
    expect(() => recordSupplierPayment({ shopId: SHOP, supplierId: id, amount: 1.5, method: "cash" })).toThrow();
    expect(() => createSupplier({ shopId: SHOP, name: "  ", phone: null })).toThrow();
  });

  it("modifier, puis retirer seulement quand il ne reste rien à payer", () => {
    const id = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    updateSupplier(id, { name: "Sandaga Modou", phone: "+221770000001", notes: "Livre le lundi" });
    expect(db.select().from(suppliers).get()).toMatchObject({ name: "Sandaga Modou", phone: "+221770000001", notes: "Livre le lundi" });
    recordPurchase({ shopId: SHOP, supplierId: id, amount: 5000, paidNow: 0, method: "cash" });
    expect(removeSupplier(id)).toBe(false);
    recordSupplierPayment({ shopId: SHOP, supplierId: id, amount: 5000, method: "cash" });
    expect(removeSupplier(id)).toBe(true);
    expect(loadSupplierBook(SHOP).lines).toEqual([]);
    expect(loadSupplierCard(SHOP, id).supplier).toBeNull();
  });
});

describe("réassort acheté chez un fournisseur", () => {
  const rice = () =>
    createProduct(SHOP, { name: "Riz parfumé 5 kg", buyPrice: 2000, sellPrice: 2500, stockQty: 4, lowStockThreshold: 3 });

  it("le stock monte, l'achat et la part payée sont enregistrés ensemble", () => {
    const supplier = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    const product = rice();
    recordRestockPurchase({ shopId: SHOP, productId: product, qty: 10, supplierId: supplier, amount: 20000, paidNow: 5000, method: "wave" });
    expect(db.select().from(products).get()!.stockQty).toBe(14);
    expect(db.select().from(stockMovements).get()).toMatchObject({ kind: "restock", qtyDelta: 10, qtyBefore: 4, note: "Sandaga", unitCost: 2000 });
    expect(db.select().from(supplierPurchases).get()).toMatchObject({ amount: 20000, note: "10 × Riz parfumé 5 kg" });
    expect(db.select().from(expenses).get()).toMatchObject({ amount: 5000, method: "wave", supplierId: supplier, category: "goods" });
    expect(loadSupplierCard(SHOP, supplier).owed).toBe(15000);
    expect(db.select().from(outbox).all().map((o) => o.tableName).slice(-3)).toEqual(["stock_movements", "supplier_purchases", "expenses"]);
  });

  it("nouveau produit : son stock de départ est déjà compté, seul l'achat est ajouté", () => {
    const supplier = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    const product = rice();
    recordRestockPurchase({ shopId: SHOP, productId: product, qty: 4, supplierId: supplier, amount: 8000, paidNow: 0, method: "cash", stockAlreadySet: true });
    expect(db.select().from(products).get()!.stockQty).toBe(4);
    expect(db.select().from(stockMovements).all()).toEqual([]);
    expect(db.select().from(expenses).all()).toEqual([]);
    expect(loadSupplierCard(SHOP, supplier).owed).toBe(8000);
  });

  it("rien n'est écrit si l'achat est invalide (tout ou rien)", () => {
    const supplier = createSupplier({ shopId: SHOP, name: "Sandaga", phone: null });
    const product = rice();
    expect(() => recordRestockPurchase({ shopId: SHOP, productId: product, qty: 5, supplierId: supplier, amount: 0, paidNow: 0, method: "cash" })).toThrow();
    expect(() => recordRestockPurchase({ shopId: SHOP, productId: product, qty: 0, supplierId: supplier, amount: 100, paidNow: 0, method: "cash" })).toThrow();
    expect(db.select().from(products).get()!.stockQty).toBe(4);
    expect(db.select().from(stockMovements).all()).toEqual([]);
    expect(db.select().from(supplierPurchases).all()).toEqual([]);
    expect(restockNote(3, "x".repeat(300))).toHaveLength(200);
  });
});
