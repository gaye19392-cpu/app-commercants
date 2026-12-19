/** Comptabilité : périodes, compte de résultat, journal de caisse, stock, dettes (+ lecture sur une vraie base SQLite). */
import { db } from "@/db/client";
import { products, shops } from "@/db/schema";
import { loadReport, topItems } from "@/data/accounting";
import { createCustomer, recordCreditSale, recordPayment } from "@/data/debts";
import { cancelSale, recordExpense, recordSale } from "@/data/sales";
import {
  cashJournal,
  customRange,
  debtSummary,
  incomeStatement,
  rangeLabel,
  reportRange,
  stockValuation,
  type ExpenseRow,
  type SaleRow,
} from "@/domain/accounting";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const NOW = new Date("2026-12-06T10:30:00.000Z"); // dimanche

describe("périodes", () => {
  it("jour, semaine (lundi → dimanche), mois, année", () => {
    expect(reportRange("day", 0, NOW)).toEqual({ start: "2026-12-06T00:00:00.000Z", end: "2026-12-07T00:00:00.000Z" });
    expect(reportRange("week", 0, NOW)).toEqual({ start: "2026-11-30T00:00:00.000Z", end: "2026-12-07T00:00:00.000Z" });
    expect(reportRange("month", 0, NOW)).toEqual({ start: "2026-12-01T00:00:00.000Z", end: "2027-01-01T00:00:00.000Z" });
    expect(reportRange("year", 0, NOW)).toEqual({ start: "2026-01-01T00:00:00.000Z", end: "2027-01-01T00:00:00.000Z" });
  });

  it("recule d'une période (veille, mois dernier à cheval sur l'année)", () => {
    expect(reportRange("day", -1, NOW).start).toBe("2026-12-05T00:00:00.000Z");
    expect(reportRange("month", -12, NOW)).toEqual({ start: "2025-12-01T00:00:00.000Z", end: "2026-01-01T00:00:00.000Z" });
    expect(reportRange("week", -1, NOW).start).toBe("2026-11-23T00:00:00.000Z");
  });

  it("dates au choix : dernier jour inclus, ordre corrigé", () => {
    expect(customRange("2026-12-10", "2026-12-01")).toEqual({ start: "2026-12-01T00:00:00.000Z", end: "2026-12-11T00:00:00.000Z" });
  });

  it("titres lisibles", () => {
    expect(rangeLabel("day", reportRange("day", 0, NOW))).toBe("Dimanche 6 décembre 2026");
    expect(rangeLabel("week", reportRange("week", 0, NOW))).toBe("Semaine du 30 novembre 2026 au 6 décembre 2026");
    expect(rangeLabel("month", reportRange("month", 0, NOW))).toBe("Décembre 2026");
    expect(rangeLabel("year", reportRange("year", 0, NOW))).toBe("Année 2026");
    expect(rangeLabel("custom", customRange("2026-12-01", "2026-12-05"))).toBe("Du 1 décembre 2026 au 5 décembre 2026");
  });
});

const sale = (id: string, total: number, method: SaleRow["method"], at = "2026-12-06T09:00:00.000Z"): SaleRow => ({ id, at, total, method, customer: null, items: null });
const expense = (id: string, amount: number, category: string, wallet: ExpenseRow["wallet"] = "business"): ExpenseRow => ({
  id, at: "2026-12-06T08:00:00.000Z", amount, category, wallet, note: null,
});

describe("compte de résultat", () => {
  it("résultat = ventes − dépenses du commerce ; maison à part ; dépenses triées", () => {
    const r = incomeStatement(
      [sale("a", 10000, "cash"), sale("b", 5000, "wave"), sale("c", 3000, "credit")],
      [expense("x", 2000, "transport"), expense("y", 6000, "goods"), expense("z", 1500, "food", "personal"), expense("w", 500, "transport")],
      [{ label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }, { label: "Libre", qty: 1, unitPrice: 1000, unitCost: 0 }],
    );
    expect(r).toMatchObject({ revenue: 18000, salesCount: 3, totalExpenses: 8500, result: 9500, personal: 1500 });
    expect(r.byMethod).toEqual({ cash: 10000, wave: 5000, orange_money: 0, credit: 3000 });
    expect(r.expenses).toEqual([{ category: "goods", amount: 6000 }, { category: "transport", amount: 2500 }]);
    expect(r.margin).toEqual({ revenue: 5000, cost: 4000, margin: 1000 });
  });

  it("compte les remises et les retire de la marge", () => {
    const r = incomeStatement(
      [{ ...sale("a", 2600, "cash"), discount: 400 }, sale("b", 900, "cash")],
      [],
      [
        { label: "Riz", qty: 2, unitPrice: 900, unitCost: 700, saleId: "a", originalPrice: 1000 },
        { label: "Huile", qty: 1, unitPrice: 1200, unitCost: 1000, saleId: "a" },
        { label: "Riz", qty: 1, unitPrice: 900, unitCost: 700, saleId: "b", originalPrice: 1000 },
      ],
    );
    expect(r.discounts).toEqual({ promos: 300, discounts: 400, total: 700 });
    // 3 900 F d'articles − 400 F de remise = 3 500 F encaissés ; coût 3 100 F.
    expect(r.margin).toEqual({ revenue: 3500, cost: 3100, margin: 400 });
  });
});

describe("journal de caisse", () => {
  it("le crédit n'entre pas en caisse ; remboursements et dépenses par moyen de paiement", () => {
    const j = cashJournal(
      [sale("a", 10000, "cash", "2026-12-06T09:00:00.000Z"), sale("b", 4000, "credit")],
      [{ id: "p", at: "2026-12-06T11:00:00.000Z", amount: 2000, method: "wave", customer: "Awa" }],
      [expense("x", 3000, "rent"), { ...expense("y", 1000, "transport"), method: "orange_money" }],
      { sale: "Vente", payment: (c) => `Remboursement · ${c}`, expense: (e) => e.category },
    );
    expect(j.entries.map((e) => [e.label, e.amountIn, e.amountOut])).toEqual([
      ["rent", 0, 3000],
      ["transport", 0, 1000],
      ["Vente", 10000, 0],
      ["Remboursement · Awa", 2000, 0],
    ]);
    expect(j.totals).toEqual({
      cash: { in: 10000, out: 3000, net: 7000 },
      wave: { in: 2000, out: 0, net: 2000 },
      orange_money: { in: 0, out: 1000, net: -1000 },
    });
  });
});

describe("stock et dettes", () => {
  it("valeur au prix d'achat et au prix de vente, articles épuisés ignorés", () => {
    const s = stockValuation([
      { name: "Riz", qty: 10, buyPrice: 2000, sellPrice: 2500, unit: "sac" },
      { name: "Huile", qty: 0, buyPrice: 1000, sellPrice: 1300, unit: null },
      { name: "Savon", qty: 4, buyPrice: 0, sellPrice: 300, unit: null },
    ]);
    expect(s).toMatchObject({ costValue: 20000, sellValue: 26200, potentialMargin: 6200, missingCost: 1 });
    expect(s.items.map((i) => i.name)).toEqual(["Riz", "Savon"]);
  });

  it("dettes dues (retards d'abord), crédits accordés et encaissés sur la période", () => {
    const range = reportRange("month", 0, NOW);
    const d = debtSummary(
      [
        { id: "1", customer: "A", phone: null, createdAt: "2026-12-02T00:00:00.000Z", initial: 5000, remaining: 3000, dueDate: "2026-12-20", status: "partial" },
        { id: "2", customer: "B", phone: null, createdAt: "2026-10-02T00:00:00.000Z", initial: 8000, remaining: 8000, dueDate: "2026-11-01", status: "late" },
        { id: "3", customer: "C", phone: null, createdAt: "2026-12-03T00:00:00.000Z", initial: 1000, remaining: 0, dueDate: null, status: "paid" },
      ],
      [{ id: "p", at: "2026-12-04T00:00:00.000Z", amount: 3000, method: "cash", customer: "A" }],
      range,
    );
    expect(d.outstanding.map((x) => x.id)).toEqual(["2", "1"]);
    expect(d).toMatchObject({ totalOutstanding: 11000, lateTotal: 8000, grantedTotal: 6000, grantedCount: 2, collected: 3000 });
  });

  it("produits les plus vendus, par montant", () => {
    expect(topItems([
      { label: "Riz", qty: 1, unitPrice: 2500, unitCost: 0 },
      { label: "Pain", qty: 10, unitPrice: 150, unitCost: 0 },
      { label: "Riz", qty: 2, unitPrice: 2500, unitCost: 0 },
    ])).toEqual([{ label: "Riz", qty: 3, amount: 7500 }, { label: "Pain", qty: 10, amount: 1500 }]);
  });
});

describe("loadReport (vraie base)", () => {
  const SHOP = "shop-1";
  beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

  it("rassemble ventes, dépenses, remboursements, dettes et stock ; ignore les ventes annulées", () => {
    db.insert(shops).values({ id: SHOP, ownerId: "u", name: "Boutique Awa", activityType: "food", zone: "Médina", city: "Dakar", phone: "+221770000000", ninea: "012345678", address: "Marché Tilène" }).run();
    db.insert(products).values({ id: "riz", shopId: SHOP, name: "Riz", sellPrice: 2500, buyPrice: 2000, stockQty: 10 }).run();
    recordSale({ shopId: SHOP, total: 0, method: "cash", lines: [{ productId: "riz", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }] });
    const cancelled = recordSale({ shopId: SHOP, total: 9000, method: "wave" });
    cancelSale(cancelled);
    recordExpense({ shopId: SHOP, amount: 1000, category: "transport", wallet: "business" });
    recordExpense({ shopId: SHOP, amount: 700, category: "electricity", wallet: "business", method: "wave" });
    const awa = createCustomer({ shopId: SHOP, name: "Awa", phone: null, smsConsent: false });
    recordCreditSale({ shopId: SHOP, customerId: awa, amount: 4000, dueDate: "2099-01-01" });
    recordPayment({ shopId: SHOP, customerId: awa, amount: 1500, method: "orange_money" });

    const r = loadReport(SHOP, reportRange("day"));
    expect(r.header).toMatchObject({ name: "Boutique Awa", place: "Médina, Dakar", phone: "+221770000000", ninea: "012345678", address: "Marché Tilène", logo: null });
    expect(r.sales.map((s) => [s.total, s.method, s.items])).toEqual([[5000, "cash", "2 × Riz"], [4000, "credit", null]]);
    expect(r.journal.totals.wave).toEqual({ in: 0, out: 700, net: -700 });
    expect(r.income).toMatchObject({ revenue: 9000, totalExpenses: 1700, result: 7300, margin: { revenue: 5000, cost: 4000, margin: 1000 } });
    expect(r.journal.totals.cash).toEqual({ in: 5000, out: 1000, net: 4000 });
    expect(r.journal.totals.orange_money.in).toBe(1500);
    expect(r.debts).toMatchObject({ totalOutstanding: 2500, grantedTotal: 4000, collected: 1500 });
    expect(r.stock).toMatchObject({ costValue: 16000, sellValue: 20000 });
  });
});
