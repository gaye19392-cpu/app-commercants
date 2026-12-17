/** Vente payée en plusieurs moyens : règles, enregistrement sur une vraie base, caisse, rapports, reçu. */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { debts, outbox, products, salePayments, sales, shops } from "@/db/schema";
import { loadReport, saleMethodLabel } from "@/data/accounting";
import { createCustomer, recordSplitSale } from "@/data/debts";
import { cancelSale } from "@/data/sales";
import { reportRange } from "@/domain/accounting";
import { receiptHtml, receiptText, type ReceiptModel } from "@/domain/receipt";
import { emptySplit, fillRest, splitState } from "@/domain/split";
import { formatAmount as F } from "@/lib/format";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";
const split = (a: Partial<ReturnType<typeof emptySplit>>) => ({ ...emptySplit(), ...a });

beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

describe("règles de répartition", () => {
  it("reste à répartir, trop, complet", () => {
    expect(splitState(100000, split({ cash: 50000 }))).toMatchObject({ left: 50000, complete: false });
    expect(splitState(100000, split({ cash: 80000, wave: 30000 }))).toMatchObject({ left: -10000, complete: false });
    expect(splitState(100000, split({ cash: 50000, wave: 30000, credit: 20000 }))).toMatchObject({
      left: 0,
      complete: true,
      needsCustomer: true,
      credit: 20000,
    });
    expect(splitState(0, emptySplit()).complete).toBe(false);
  });

  it("« Le reste ici » met ce qui manque sur le moyen choisi", () => {
    expect(fillRest(100000, split({ cash: 50000, wave: 30000 }), "credit")).toEqual(split({ cash: 50000, wave: 30000, credit: 20000 }));
    // Déjà trop sur les autres moyens : rien de négatif.
    expect(fillRest(10000, split({ cash: 12000 }), "wave").wave).toBe(0);
  });
});

describe("enregistrement (vraie base)", () => {
  it("espèces + Wave + crédit : une vente « mixed », ses parts et la dette du client, ensemble", () => {
    db.insert(products).values({ id: "huile", shopId: SHOP, name: "Huile 5 L", sellPrice: 7000, stockQty: 20 }).run();
    const fatou = createCustomer({ shopId: SHOP, name: "Fatou Diop", phone: null, smsConsent: false });
    const lines = [{ productId: "huile", label: "Huile 5 L", qty: 4, unitPrice: 7000, unitCost: 6000 }];
    const { saleId, debtId } = recordSplitSale({
      shopId: SHOP,
      total: 0,
      lines,
      amounts: split({ cash: 15000, wave: 8000, credit: 5000 }),
      customerId: fatou,
      dueDate: "2099-01-01",
    });
    expect(db.select().from(sales).where(eq(sales.id, saleId)).get()).toMatchObject({ paymentMethod: "mixed", total: 28000, customerId: fatou });
    expect(db.select().from(salePayments).all().map((p) => [p.method, p.amount])).toEqual([["cash", 15000], ["wave", 8000]]);
    expect(db.select().from(debts).where(eq(debts.id, debtId!)).get()).toMatchObject({ saleId, amountInitial: 5000, amountRemaining: 5000 });
    expect(db.select().from(products).where(eq(products.id, "huile")).get()?.stockQty).toBe(16);
    // Envoyés au serveur dans le bon ordre : la vente avant ses parts et sa dette.
    expect(db.select().from(outbox).all().map((o) => o.tableName)).toEqual([
      "customers", "sales", "sale_items", "sale_payments", "sale_payments", "debts",
    ]);
  });

  it("espèces + Orange Money, sans crédit : pas de client, pas de dette", () => {
    const { saleId, debtId } = recordSplitSale({ shopId: SHOP, total: 12000, amounts: split({ cash: 2000, orange_money: 10000 }) });
    expect(debtId).toBeNull();
    expect(db.select().from(sales).where(eq(sales.id, saleId)).get()?.paymentMethod).toBe("mixed");
  });

  it("une seule part : vente classique, enregistrée comme avant", () => {
    const { saleId } = recordSplitSale({ shopId: SHOP, total: 5000, amounts: split({ wave: 5000 }) });
    expect(db.select().from(sales).where(eq(sales.id, saleId)).get()?.paymentMethod).toBe("wave");
    expect(db.select().from(salePayments).all()).toEqual([]);
  });

  it("refuse une répartition incomplète ou une part à crédit sans client", () => {
    expect(() => recordSplitSale({ shopId: SHOP, total: 5000, amounts: split({ cash: 4000 }) })).toThrow();
    expect(() => recordSplitSale({ shopId: SHOP, total: 5000, amounts: split({ cash: 4000, credit: 1000 }) })).toThrow(/Client/);
    expect(db.select().from(sales).all()).toEqual([]);
  });
});

describe("caisse et rapports", () => {
  it("chaque part entre dans sa caisse ; la part à crédit n'entre pas ; une vente annulée ne compte pas", () => {
    db.insert(shops).values({ id: SHOP, ownerId: "u", name: "Boutique Fatou", activityType: "food" }).run();
    const fatou = createCustomer({ shopId: SHOP, name: "Fatou Diop", phone: null, smsConsent: false });
    recordSplitSale({ shopId: SHOP, total: 100000, amounts: split({ cash: 50000, wave: 30000, credit: 20000 }), customerId: fatou });
    const cancelled = recordSplitSale({ shopId: SHOP, total: 9000, amounts: split({ cash: 4000, wave: 5000 }) });
    cancelSale(cancelled.saleId);

    const r = loadReport(SHOP, reportRange("day"));
    expect(r.income.revenue).toBe(100000);
    expect(r.income.byMethod).toEqual({ cash: 50000, wave: 30000, orange_money: 0, credit: 20000 });
    expect(r.journal.totals.cash.in).toBe(50000);
    expect(r.journal.totals.wave.in).toBe(30000);
    expect(r.journal.entries.filter((e) => e.amountIn > 0)).toHaveLength(2);
    expect(saleMethodLabel(r.sales[0]!)).toBe(`Espèces ${F(50000)} + Wave ${F(30000)} + À crédit ${F(20000)}`);
  });
});

describe("reçu", () => {
  const model: ReceiptModel = {
    shopName: "Boutique Fatou",
    shopPlace: null,
    shopPhone: null,
    number: "0007",
    date: "2026-12-17T10:00:00.000Z",
    lines: [],
    total: 100000,
    paid: 80000,
    remaining: 20000,
    method: "mixed",
    parts: [
      { method: "cash", amount: 50000 },
      { method: "wave", amount: 30000 },
      { method: "credit", amount: 20000 },
    ],
    customerName: "Fatou Diop",
    cancelled: false,
  };

  it("texte et PDF : le détail des moyens, puis le reste à payer", () => {
    const text = receiptText(model);
    expect(text).toContain(`Espèces : ${F(50000)}`);
    expect(text).toContain(`Wave : ${F(30000)}`);
    expect(text).toContain(`À crédit : ${F(20000)}`);
    expect(text).toContain(`Reste à payer : ${F(20000)}`);
    const html = receiptHtml(model);
    for (const label of ["Espèces", "Wave", "À crédit", F(30000)]) expect(html).toContain(label);
  });

  it("tout payé en plusieurs moyens", () => {
    const paid: ReceiptModel = { ...model, paid: 100000, remaining: 0, parts: [{ method: "cash", amount: 50000 }, { method: "wave", amount: 50000 }] };
    expect(receiptText(paid)).toContain("Payé en plusieurs moyens");
  });
});
