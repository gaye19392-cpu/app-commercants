/**
 * Ventes et dépenses sur une VRAIE base SQLite (better-sqlite3 + Drizzle, mêmes migrations
 * que sur le téléphone) : écriture atomique, outbox, stock, annulation, bénéfice.
 */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { customers, outbox, products, saleItems, sales } from "@/db/schema";
import { cancelExpense, cancelSale, recordExpense, recordSale } from "@/data/sales";
import { combineSummary, recentSalesQuery, summaryQueries } from "@/data/reports";
import { groupByCustomer } from "@/data/home";
import { loyaltySalesQuery } from "@/data/loyalty";
import { loyaltyCard } from "@/domain/loyalty";
import { periodRange } from "@/domain/periods";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
// Les hooks React (useLiveQuery) ne servent pas ici : on exécute les requêtes directement.
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";

function seedProduct(id: string, stockQty: number, sellPrice = 2500, buyPrice = 2000) {
  db.insert(products).values({ id, shopId: SHOP, name: id, sellPrice, buyPrice, stockQty }).run();
}

const today = () => {
  const { start, end } = periodRange("day");
  const q = summaryQueries(SHOP, start, end);
  return combineSummary(q.sales.all(), q.wallets.all());
};

beforeEach(() => {
  clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite);
});

describe("vente au montant libre (2 touches)", () => {
  it("enregistre la vente et la met dans l'outbox au format du serveur", () => {
    const id = recordSale({ shopId: SHOP, total: 2500, method: "wave" });
    expect(db.select().from(sales).where(eq(sales.id, id)).get()).toMatchObject({ total: 2500, paymentMethod: "wave" });
    const queued = db.select().from(outbox).all();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ tableName: "sales", rowId: id, op: "upsert" });
    expect(queued[0]!.payload).toMatchObject({ total: 2500, payment_method: "wave", shop_id: SHOP, device_id: "test-device" });
    expect(typeof queued[0]!.payload.sold_at).toBe("string");
  });

  it("refuse un montant nul sans rien écrire", () => {
    expect(() => recordSale({ shopId: SHOP, total: 0, method: "cash" })).toThrow();
    expect(db.select().from(sales).all()).toHaveLength(0);
    expect(db.select().from(outbox).all()).toHaveLength(0);
  });
});

describe("vente par produit", () => {
  it("calcule le total, écrit les lignes et baisse le stock", () => {
    seedProduct("riz", 12, 2500, 2000);
    seedProduct("huile", 8, 3500, 3000);
    const id = recordSale({
      shopId: SHOP,
      total: 0,
      method: "cash",
      lines: [
        { productId: "riz", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 },
        { productId: "huile", label: "Huile", qty: 1, unitPrice: 3500, unitCost: 3000 },
        { productId: "riz", label: "ignoré", qty: 0, unitPrice: 2500, unitCost: 0 },
      ],
    });
    expect(db.select().from(sales).where(eq(sales.id, id)).get()?.total).toBe(8500);
    expect(db.select().from(saleItems).where(eq(saleItems.saleId, id)).all()).toHaveLength(2);
    expect(db.select().from(products).where(eq(products.id, "riz")).get()?.stockQty).toBe(10);
    expect(db.select().from(products).where(eq(products.id, "huile")).get()?.stockQty).toBe(7);
    // 1 vente + 2 lignes dans l'outbox ; le stock n'y est PAS (le serveur le recalcule).
    expect(db.select().from(outbox).all().map((o) => o.tableName)).toEqual(["sales", "sale_items", "sale_items"]);
  });
});

describe("promotion et remise", () => {
  it("enregistre le prix normal, la remise et le total payé", () => {
    seedProduct("riz", 12, 1000, 700);
    const id = recordSale({
      shopId: SHOP,
      total: 0,
      method: "cash",
      discount: 300,
      lines: [{ productId: "riz", label: "Riz", qty: 3, unitPrice: 900, unitCost: 700, originalPrice: 1000 }],
    });
    expect(db.select().from(sales).where(eq(sales.id, id)).get()).toMatchObject({ total: 2400, discount: 300 });
    expect(db.select().from(saleItems).where(eq(saleItems.saleId, id)).get()).toMatchObject({ unitPrice: 900, originalPrice: 1000 });
    const queued = db.select().from(outbox).all();
    expect(queued[0]!.payload).toMatchObject({ total: 2400, discount: 300 });
    expect(queued[1]!.payload).toMatchObject({ unit_price: 900, original_price: 1000 });
  });

  it("refuse une remise de tout le panier", () => {
    seedProduct("riz", 12, 1000, 700);
    const lines = [{ productId: "riz", label: "Riz", qty: 1, unitPrice: 1000, unitCost: 700 }];
    expect(() => recordSale({ shopId: SHOP, total: 0, method: "cash", discount: 1000, lines })).toThrow();
    expect(db.select().from(sales).all()).toHaveLength(0);
  });
});

describe("annuler la dernière action", () => {
  it("crée une écriture d'annulation, remet le stock, ne s'applique qu'une fois", () => {
    seedProduct("sucre", 5, 1500);
    const id = recordSale({
      shopId: SHOP,
      total: 0,
      method: "cash",
      lines: [{ productId: "sucre", label: "Sucre", qty: 3, unitPrice: 1500, unitCost: 1200 }],
    });
    expect(today().sales).toBe(4500);
    const reversal = cancelSale(id);
    expect(reversal).not.toBeNull();
    expect(db.select().from(sales).where(eq(sales.id, reversal!)).get()?.reversesId).toBe(id);
    expect(db.select().from(products).where(eq(products.id, "sucre")).get()?.stockQty).toBe(5);
    expect(today()).toMatchObject({ sales: 0, count: 0, profit: 0 });
    expect(cancelSale(id)).toBeNull();
    expect(cancelSale(reversal!)).toBeNull();
    // L'original n'a jamais été modifié : rien ne se perd.
    expect(db.select().from(sales).where(eq(sales.id, id)).get()?.total).toBe(4500);
  });
});

describe("bénéfice du jour (même règle que le serveur)", () => {
  it("ventes 42 000 − dépenses commerce 23 500 = 18 500 F ; la maison est à part", () => {
    recordSale({ shopId: SHOP, total: 25000, method: "cash" });
    recordSale({ shopId: SHOP, total: 17000, method: "orange_money" });
    recordExpense({ shopId: SHOP, amount: 20000, category: "goods", wallet: "business" });
    recordExpense({ shopId: SHOP, amount: 3500, category: "transport", wallet: "business" });
    recordExpense({ shopId: SHOP, amount: 5000, category: "food", wallet: "personal" });
    const cancelled = recordExpense({ shopId: SHOP, amount: 9999, category: "other", wallet: "business" });
    cancelExpense(cancelled);
    expect(today()).toEqual({ sales: 42000, count: 2, expenses: 23500, personal: 5000, profit: 18500 });
  });

  it("le bénéfice peut être négatif", () => {
    recordSale({ shopId: SHOP, total: 2000, method: "cash" });
    recordExpense({ shopId: SHOP, amount: 10000, category: "rent", wallet: "business" });
    expect(today().profit).toBe(-8000);
  });
});

describe("ventes du jour sur l'accueil", () => {
  it("plus récentes d'abord, avec client et premier article ; les annulées n'y sont pas", () => {
    seedProduct("riz", 10);
    db.insert(customers).values({ id: "c1", shopId: SHOP, name: "Awa Diop" }).run();
    const a = recordSale({ shopId: SHOP, total: 2500, method: "cash" });
    const b = recordSale({ shopId: SHOP, total: 0, method: "wave", lines: [{ productId: "riz", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }] });
    const c = recordSale({ shopId: SHOP, total: 4000, method: "credit", customerId: "c1" });
    const cancelled = recordSale({ shopId: SHOP, total: 999, method: "cash" });
    cancelSale(cancelled);
    const { start } = periodRange("day");
    [a, b, c].forEach((id, i) => db.update(sales).set({ soldAt: start.replace("00:00:00", `${String(i + 8).padStart(2, "0")}:15:00`) }).where(eq(sales.id, id)).run());

    const { end } = periodRange("day");
    const rows = recentSalesQuery(SHOP, start, end, 5).all();
    expect(rows.map((r) => r.id)).toEqual([c, b, a]);
    expect(rows[0]).toMatchObject({ customer: "Awa Diop", method: "credit", total: 4000 });
    expect(rows[1]).toMatchObject({ firstItem: "Riz", items: 1, total: 5000 });
    expect(rows[2]).toMatchObject({ customer: null, firstItem: null, items: 0 });
    expect(recentSalesQuery(SHOP, start, end, 2).all()).toHaveLength(2);
  });
});

describe("clients qui vous doivent (pastilles de l'accueil)", () => {
  it("une pastille par client, retards d'abord puis les plus grosses sommes", () => {
    const rows = [
      { customerId: "a", name: "Awa", remaining: 5000, status: "open" },
      { customerId: "b", name: "Bineta", remaining: 2000, status: "late" },
      { customerId: "a", name: "Awa", remaining: 10000, status: "partial" },
      { customerId: "c", name: "Cheikh", remaining: 20000, status: "open" },
    ];
    expect(groupByCustomer(rows)).toEqual([
      { customerId: "b", name: "Bineta", remaining: 2000, late: true },
      { customerId: "c", name: "Cheikh", remaining: 20000, late: false },
      { customerId: "a", name: "Awa", remaining: 15000, late: false },
    ]);
  });
});

describe("carte de fidélité (base locale)", () => {
  it("compte les achats du client, sans les ventes annulées, et enregistre la récompense", () => {
    db.insert(customers).values({ id: "awa", shopId: SHOP, name: "Awa" }).run();
    const P = { every: 2, reward: 1000, minAmount: 1000 };
    recordSale({ shopId: SHOP, total: 1500, method: "cash", customerId: "awa" });
    const cancelled = recordSale({ shopId: SHOP, total: 2000, method: "cash", customerId: "awa" });
    cancelSale(cancelled);
    recordSale({ shopId: SHOP, total: 500, method: "cash", customerId: "awa" }); // trop petit
    recordSale({ shopId: SHOP, total: 3000, method: "wave", customerId: "awa" });
    expect(loyaltyCard(loyaltySalesQuery(SHOP, "awa").all(), P)).toMatchObject({ rewards: 1, stamps: 0 });
    // Récompense utilisée sur une vente au montant libre : 4 000 − 1 000 = 3 000 F payés.
    const id = recordSale({ shopId: SHOP, total: 4000, method: "cash", customerId: "awa", discount: 1000, loyaltyReward: true });
    expect(db.select().from(sales).where(eq(sales.id, id)).get()).toMatchObject({ total: 3000, discount: 1000, loyaltyReward: true });
    expect(db.select().from(outbox).all().at(-1)!.payload).toMatchObject({ loyalty_reward: true, discount: 1000 });
    expect(loyaltyCard(loyaltySalesQuery(SHOP, "awa").all(), P)).toMatchObject({ rewards: 0, stamps: 0, used: 1 });
  });
});
