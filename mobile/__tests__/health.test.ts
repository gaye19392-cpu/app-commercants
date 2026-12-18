/** Santé de ma boutique : règles de chaque signal, note sur 100, conseil, et lecture sur une vraie base. */
import { db } from "@/db/client";
import { cashClosings, customers, debts, expenses, products, saleItems, sales } from "@/db/schema";
import { loadHealthInput } from "@/data/health";
import {
  cashIndicator,
  debtsIndicator,
  marginIndicator,
  profitIndicator,
  regularityIndicator,
  shopHealth,
  stockIndicator,
  type HealthInput,
} from "@/domain/health";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("expo-router", () => ({ useFocusEffect: jest.fn() }));

beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

const month = (over: Partial<HealthInput["month"]> = {}): HealthInput["month"] => ({
  revenue: 300000,
  businessExpenses: 200000,
  salesCount: 40,
  marginRevenue: 250000,
  marginCost: 190000,
  ...over,
});

const healthy: HealthInput = {
  month: month(),
  previousResult: 80000,
  debts: { outstanding: 20000, late: 0 },
  stock: { products: 12, out: 0, low: 0 },
  closings: [0, 0, 500],
  activeDays: 6,
};

describe("signaux", () => {
  it("bénéfice : perte = à corriger, en baisse = à surveiller", () => {
    expect(profitIndicator(month(), 80000).status).toBe("good");
    expect(profitIndicator(month(), 150000)).toMatchObject({ status: "watch", values: { result: 100000, previous: 150000 } });
    expect(profitIndicator(month({ businessExpenses: 300000 }), 0).status).toBe("bad");
    expect(profitIndicator(month({ salesCount: 0, revenue: 0 }), 0).status).toBe("none");
  });

  it("marge : 20 % et plus = bien, moins de 10 % = à corriger, sans prix d'achat = pas de données", () => {
    expect(marginIndicator(month())).toMatchObject({ status: "good", values: { percent: 24 } });
    expect(marginIndicator(month({ marginCost: 215000 }))).toMatchObject({ status: "watch", values: { percent: 14 } });
    expect(marginIndicator(month({ marginCost: 240000 })).status).toBe("bad");
    expect(marginIndicator(month({ marginRevenue: 0, marginCost: 0 })).status).toBe("none");
  });

  it("crédits : retards ou dettes trop lourdes face aux ventes", () => {
    expect(debtsIndicator({ outstanding: 0, late: 0 }, 0).status).toBe("good");
    expect(debtsIndicator({ outstanding: 20000, late: 0 }, 300000).status).toBe("good");
    expect(debtsIndicator({ outstanding: 20000, late: 2000 }, 300000).status).toBe("watch");
    expect(debtsIndicator({ outstanding: 80000, late: 0 }, 300000).status).toBe("watch");
    expect(debtsIndicator({ outstanding: 20000, late: 10000 }, 300000).status).toBe("bad");
    expect(debtsIndicator({ outstanding: 160000, late: 0 }, 300000).status).toBe("bad");
  });

  it("stock, caisse, ventes notées", () => {
    expect(stockIndicator({ products: 0, out: 0, low: 0 }).status).toBe("none");
    expect(stockIndicator({ products: 5, out: 0, low: 2 }).status).toBe("watch");
    expect(stockIndicator({ products: 5, out: 3, low: 0 }).status).toBe("bad");
    expect(cashIndicator([]).status).toBe("none");
    expect(cashIndicator([0, 1000]).status).toBe("good");
    expect(cashIndicator([0, -2000])).toMatchObject({ status: "watch", values: { short: 1, amount: 2000 } });
    expect(cashIndicator([-500, -1500, 0])).toMatchObject({ status: "bad", values: { count: 3, short: 2, amount: 2000 } });
    expect([7, 4, 1].map((d) => regularityIndicator(d).status)).toEqual(["good", "watch", "bad"]);
  });
});

describe("note et conseil", () => {
  it("tout va bien : 100, bonne santé, pas de conseil", () => {
    expect(shopHealth(healthy)).toMatchObject({ score: 100, level: "good", tip: null });
  });

  it("la note ignore les signaux sans données ; le conseil vise le pire signal, l'argent d'abord", () => {
    const h = shopHealth({ ...healthy, closings: [-3000, -1000], debts: { outstanding: 20000, late: 10000 }, stock: { products: 0, out: 0, low: 0 } });
    // profit 100, marge 100, crédits 20, caisse 20, ventes notées 100 (stock sans données) → 68
    expect(h).toMatchObject({ score: 68, level: "watch" });
    expect(h.tip?.key).toBe("cash");
  });

  it("boutique fragile", () => {
    const h = shopHealth({ ...healthy, month: month({ businessExpenses: 400000, marginCost: 245000 }), activeDays: 1, debts: { outstanding: 200000, late: 100000 } });
    expect(h.level).toBe("fragile");
    expect(h.tip?.key).toBe("debts");
  });

  it("boutique toute neuve : pas de note", () => {
    expect(shopHealth({ ...healthy, month: month({ salesCount: 0, revenue: 0 }), activeDays: 0 })).toMatchObject({ score: null, level: null });
  });
});

describe("lecture sur une vraie base", () => {
  it("rassemble les chiffres des 30 derniers jours", () => {
    const now = new Date("2026-12-18T15:00:00.000Z");
    const SHOP = "shop-1";
    db.insert(products).values([
      { id: "riz", shopId: SHOP, name: "Riz", sellPrice: 2500, buyPrice: 2000, stockQty: 0, lowStockThreshold: 3 },
      { id: "huile", shopId: SHOP, name: "Huile", sellPrice: 7000, stockQty: 2, lowStockThreshold: 5 },
      { id: "sucre", shopId: SHOP, name: "Sucre", sellPrice: 1000, stockQty: 50, lowStockThreshold: 5 },
    ]).run();
    for (const [id, day, total] of [["a", "2026-12-18", 5000], ["b", "2026-12-17", 3000], ["c", "2026-12-15", 2000], ["d", "2026-12-01", 10000], ["old", "2026-11-10", 50000]] as const) {
      db.insert(sales).values({ id, shopId: SHOP, total, paymentMethod: "cash", soldAt: `${day}T10:00:00.000Z` }).run();
    }
    db.insert(saleItems).values({ id: "i1", shopId: SHOP, saleId: "a", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }).run();
    db.insert(expenses).values({ id: "e1", shopId: SHOP, amount: 4000, category: "transport", wallet: "business", spentAt: "2026-12-10T10:00:00.000Z" }).run();
    db.insert(customers).values({ id: "awa", shopId: SHOP, name: "Awa" }).run();
    db.insert(debts).values([
      { id: "d1", shopId: SHOP, customerId: "awa", amountInitial: 6000, amountRemaining: 6000, dueDate: "2026-12-01" },
      { id: "d2", shopId: SHOP, customerId: "awa", amountInitial: 4000, amountRemaining: 4000, dueDate: "2027-01-10" },
    ]).run();
    db.insert(cashClosings).values({ id: "k1", shopId: SHOP, periodStart: "2026-12-17T00:00:00.000Z", closedAt: "2026-12-17T20:00:00.000Z", openingCash: 0, cashIn: 3000, cashOut: 0, expectedCash: 3000, countedCash: 2500, withdrawn: 0 }).run();

    expect(loadHealthInput(SHOP, now)).toEqual({
      month: { revenue: 20000, businessExpenses: 4000, salesCount: 4, marginRevenue: 5000, marginCost: 4000 },
      previousResult: 50000,
      // d1 est échue (1er décembre) même si son statut n'a pas encore été recalculé.
      debts: { outstanding: 10000, late: 6000 },
      stock: { products: 3, out: 1, low: 1 },
      closings: [-500],
      activeDays: 3,
    });
  });
});
