/** Bilan du mois : dates, comparaison au mois d'avant, message WhatsApp, et calcul sur une vraie base. */
import { db } from "@/db/client";
import { products, shops } from "@/db/schema";
import { loadMonthly } from "@/data/monthly";
import { recordExpense, recordSale } from "@/data/sales";
import { change, defaultMonth, previousRange, monthKey, monthLabel, monthRange, monthRecap, nextFirstOfMonth, recapText, shiftMonth } from "@/domain/monthly";
import { i18n } from "@/i18n";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const t = (key: string, vars?: Record<string, string | number>) => i18n.t(key, vars ?? {});

describe("dates", () => {
  it("mois, décalage, bornes, mois proposé et prochain 1er", () => {
    expect(monthKey(new Date("2026-12-20T10:00:00Z"))).toBe("2026-12");
    expect(monthKey(new Date("2026-01-15T10:00:00Z"), -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(monthRange("2026-02")).toEqual({ start: "2026-02-01T00:00:00.000Z", end: "2026-03-01T00:00:00.000Z" });
    expect(defaultMonth(new Date("2026-12-03T10:00:00Z"))).toBe("2026-11");
    expect(defaultMonth(new Date("2026-12-20T10:00:00Z"))).toBe("2026-12");
    expect(nextFirstOfMonth(new Date("2026-12-20T10:00:00Z")).toISOString()).toBe("2027-01-01T09:00:00.000Z");
    expect(nextFirstOfMonth(new Date("2027-01-01T08:00:00Z")).toISOString()).toBe("2027-01-01T09:00:00.000Z");
    expect(monthLabel("2026-11", t)).toBe("Novembre 2026");
  });

  it("évolution en %", () => {
    expect(change(120, 100)).toEqual({ percent: 20, up: true });
    expect(change(75, 100)).toEqual({ percent: 25, up: false });
    expect(change(50, 0)).toBeNull();
    expect(change(287500, 1500)).toBeNull();
  });

  it("mois en cours : comparé aux mêmes jours du mois d'avant", () => {
    const now = new Date("2026-12-20T10:00:00Z");
    expect(previousRange("2026-12", now)).toEqual({ start: "2026-11-01T00:00:00.000Z", end: "2026-11-20T10:00:00.000Z" });
    expect(previousRange("2026-11", now)).toEqual(monthRange("2026-10"));
    // 31 mars : février s'arrête à sa fin.
    expect(previousRange("2027-03", new Date("2027-03-31T12:00:00Z")).end).toBe("2027-03-01T00:00:00.000Z");
  });
});

describe("bilan sur une vraie base", () => {
  const SHOP = "shop-1";
  beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));
  afterEach(() => jest.useRealTimers());

  const at = (iso: string) => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }).setSystemTime(new Date(iso));

  it("ventes, bénéfice, produits stars, meilleur jour, comparés au mois d'avant", () => {
    db.insert(shops).values({ id: SHOP, ownerId: "u", name: "Boutique Awa", activityType: "food" }).run();
    db.insert(products).values({ id: "riz", shopId: SHOP, name: "Riz", sellPrice: 2500, buyPrice: 2000, stockQty: 100 }).run();
    db.insert(products).values({ id: "the", shopId: SHOP, name: "Thé", sellPrice: 500, buyPrice: 300, stockQty: 100 }).run();

    at("2026-10-10T10:00:00Z");
    recordSale({ shopId: SHOP, total: 10000, method: "cash" });
    at("2026-11-05T10:00:00Z");
    recordSale({ shopId: SHOP, total: 0, method: "cash", lines: [{ productId: "riz", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }] });
    at("2026-11-14T10:00:00Z");
    recordSale({ shopId: SHOP, total: 0, method: "wave", lines: [{ productId: "the", label: "Thé", qty: 4, unitPrice: 500, unitCost: 300 }] });
    recordSale({ shopId: SHOP, total: 0, method: "cash", lines: [{ productId: "riz", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }] });
    recordExpense({ shopId: SHOP, amount: 1000, category: "transport", wallet: "business" });
    at("2026-12-02T10:00:00Z");
    recordSale({ shopId: SHOP, total: 99000, method: "cash" });

    const { recap } = loadMonthly(SHOP, "2026-11");
    expect(recap).toMatchObject({ revenue: 12000, salesCount: 3, avgBasket: 4000, expenses: 1000, profit: 11000, daysWithSales: 2 });
    expect(recap.revenueChange).toEqual({ percent: 20, up: true });
    expect(recap.profitChange).toEqual({ percent: 10, up: true });
    expect(recap.top.map((p) => p.label)).toEqual(["Riz", "Thé"]);
    expect(recap.bestDay).toEqual({ day: "2026-11-14", total: 7000 });
    expect(recap.byMethod).toMatchObject({ cash: 10000, wave: 2000 });

    const text = recapText(recap, { shop: "Boutique Awa", amount: (n) => `${n} F`, day: (d) => d, withProfit: true }, t);
    expect(text).toContain("Boutique Awa");
    expect(text).toContain("Novembre 2026");
    expect(text).toContain("12000 F (+20 %)");
    expect(text).toContain("11000 F");
    expect(text).toContain("1. Riz");
    expect(text).toContain("2026-11-14");
    const noProfit = recapText(recap, { shop: "Boutique Awa", amount: (n) => `${n} F`, day: (d) => d, withProfit: false }, t);
    expect(noProfit).not.toContain("11000 F");
  });

  it("mois sans vente : rien à comparer", () => {
    const empty = monthRecap(
      "2026-11",
      {
        income: {
          revenue: 0,
          salesCount: 0,
          byMethod: { cash: 0, wave: 0, orange_money: 0, credit: 0 },
          expenses: [],
          totalExpenses: 0,
          result: 0,
          personal: 0,
          margin: { revenue: 0, cost: 0, margin: 0 },
          discounts: { promos: 0, discounts: 0, total: 0 },
        },
        sales: [],
        topProducts: [],
        debts: { totalOutstanding: 0, lateTotal: 0, collected: 0, grantedTotal: 0 },
      },
      { revenue: 0, profit: 0 },
    );
    expect(empty).toMatchObject({ salesCount: 0, avgBasket: 0, margin: null, bestDay: null, revenueChange: null, profitChange: null });
  });
});
