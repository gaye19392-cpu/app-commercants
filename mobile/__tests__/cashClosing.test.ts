/** Clôture de caisse : règles (fond, attendu, écart, billets, recomptage) et enregistrement sur une vraie base. */
import { db } from "@/db/client";
import { cashClosings, customers, debts, expenses, outbox, payments, salePayments, sales } from "@/db/schema";
import { listClosings, loadClosingDraft, recordClosing } from "@/data/cashClosing";
import { cancelSale } from "@/data/sales";
import {
  billsTotal,
  cashFlows,
  closingBase,
  closingResult,
  closingsSummary,
  effectiveClosings,
  todayClosing,
  type ClosingRow,
} from "@/domain/cashClosing";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";
const DAY = "2026-12-18T00:00:00.000Z";
const at = (hhmm: string, day = "2026-12-18") => `${day}T${hhmm}:00.000Z`;

beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

const closing = (over: Partial<ClosingRow>): ClosingRow => ({
  id: "c1",
  periodStart: at("00:00", "2026-12-17"),
  closedAt: at("20:00", "2026-12-17"),
  openingCash: 0,
  cashIn: 30000,
  cashOut: 5000,
  expectedCash: 25000,
  countedCash: 25000,
  withdrawn: 15000,
  note: null,
  replacesId: null,
  ...over,
});

describe("règles", () => {
  it("attendu = fond + entrées − sorties ; écart négatif = il manque de l'argent", () => {
    expect(closingResult({ opening: 10000, cashIn: 45000, cashOut: 5000, counted: 50000 })).toEqual({ expected: 50000, difference: 0, status: "exact" });
    expect(closingResult({ opening: 10000, cashIn: 45000, cashOut: 5000, counted: 48000 })).toMatchObject({ difference: -2000, status: "short" });
    expect(closingResult({ opening: 10000, cashIn: 45000, cashOut: 5000, counted: 51500 })).toMatchObject({ difference: 1500, status: "over" });
  });

  it("comptage billet par billet (francs CFA)", () => {
    expect(billsTotal({ 10000: 3, 5000: 1, 2000: 2, 500: 3, 100: 4, 25: 2 })).toBe(30000 + 5000 + 4000 + 1500 + 400 + 50);
    expect(billsTotal({ 1000: -2 })).toBe(0);
  });

  it("le fond de caisse est le reste de la clôture précédente ; la première part du matin à 0", () => {
    expect(closingBase([], DAY)).toEqual({ periodStart: DAY, opening: 0, previous: null, replaces: null });
    const yesterday = closing({});
    expect(closingBase([yesterday], DAY)).toMatchObject({ periodStart: yesterday.closedAt, opening: 10000, previous: yesterday });
  });

  it("recompter remplace la clôture : même période, même fond ; l'ancienne disparaît de l'historique", () => {
    const yesterday = closing({});
    const today = closing({ id: "c2", periodStart: yesterday.closedAt, closedAt: at("20:00"), openingCash: 10000, countedCash: 38000, expectedCash: 40000, cashIn: 30000, withdrawn: 0 });
    expect(todayClosing([yesterday, today], DAY)?.id).toBe("c2");
    expect(closingBase([yesterday, today], DAY, "c2")).toMatchObject({ periodStart: yesterday.closedAt, opening: 10000, previous: yesterday, replaces: today });

    const recount = { ...today, id: "c3", closedAt: at("20:15"), countedCash: 40000, replacesId: "c2" };
    expect(effectiveClosings([yesterday, today, recount]).map((c) => c.id)).toEqual(["c3", "c1"]);
    expect(closingsSummary([yesterday, today, recount])).toEqual({ count: 2, exact: 2, short: 0, over: 0 });
    expect(closingsSummary([yesterday, today])).toEqual({ count: 2, exact: 1, short: 2000, over: 0 });
  });

  it("entrées et sorties par caisse : la part en espèces d'une vente mixte compte, le crédit non", () => {
    const flows = cashFlows(
      [
        { id: "s1", at: at("09:00"), total: 10000, method: "cash", customer: null, items: null },
        { id: "s2", at: at("10:00"), total: 100000, method: "mixed", customer: "Awa", items: null, parts: [{ method: "cash", amount: 50000 }, { method: "wave", amount: 30000 }] },
        { id: "s3", at: at("11:00"), total: 7000, method: "credit", customer: "Awa", items: null },
      ],
      [{ id: "p1", at: at("12:00"), amount: 4000, method: "cash", customer: "Awa" }],
      [
        { id: "e1", at: at("13:00"), amount: 3000, category: "transport", wallet: "business", note: null, method: null },
        { id: "e2", at: at("14:00"), amount: 2000, category: "food", wallet: "personal", note: null, method: "cash" },
        { id: "e3", at: at("15:00"), amount: 5000, category: "goods", wallet: "business", note: null, method: "orange_money" },
      ],
    );
    expect(flows).toMatchObject({ salesIn: 60000, paymentsIn: 4000, businessOut: 3000, homeOut: 2000, cashIn: 64000, cashOut: 5000 });
    expect(flows.wallets).toEqual({ wave: { in: 30000, out: 0 }, orange_money: { in: 0, out: 5000 } });
  });
});

describe("enregistrement (vraie base)", () => {
  const seedDay = () => {
    db.insert(sales).values({ id: "s1", shopId: SHOP, total: 10000, paymentMethod: "cash", soldAt: at("09:00") }).run();
    db.insert(sales).values({ id: "s2", shopId: SHOP, total: 20000, paymentMethod: "mixed", soldAt: at("10:00") }).run();
    db.insert(salePayments).values({ id: "sp1", shopId: SHOP, saleId: "s2", method: "cash", amount: 15000 }).run();
    db.insert(salePayments).values({ id: "sp2", shopId: SHOP, saleId: "s2", method: "wave", amount: 5000 }).run();
    db.insert(customers).values({ id: "awa", shopId: SHOP, name: "Awa" }).run();
    db.insert(debts).values({ id: "d1", shopId: SHOP, customerId: "awa", amountInitial: 8000, amountRemaining: 3000 }).run();
    db.insert(payments).values({ id: "p1", shopId: SHOP, debtId: "d1", amount: 5000, method: "cash", paidAt: at("11:00") }).run();
    db.insert(expenses).values({ id: "e1", shopId: SHOP, amount: 4000, category: "transport", wallet: "business", spentAt: at("12:00") }).run();
    // Hier : ne compte pas dans la caisse d'aujourd'hui.
    db.insert(sales).values({ id: "old", shopId: SHOP, total: 99000, paymentMethod: "cash", soldAt: at("18:00", "2026-12-17") }).run();
  };

  it("première clôture : depuis ce matin, attendu calculé, envoyée au serveur", () => {
    seedDay();
    const draft = loadClosingDraft(SHOP, null, new Date(at("20:00")));
    expect(draft).toMatchObject({ periodStart: DAY, opening: 0, previous: null });
    expect(draft.flows).toMatchObject({ salesIn: 25000, paymentsIn: 5000, businessOut: 4000, cashIn: 30000, cashOut: 4000 });

    recordClosing({ shopId: SHOP, draft, opening: 2000, counted: 27000, withdrawn: 20000, note: "  Billet de 1 000 perdu  " });
    const [row] = listClosings(SHOP);
    expect(row).toMatchObject({ periodStart: DAY, closedAt: at("20:00"), openingCash: 2000, cashIn: 30000, cashOut: 4000, expectedCash: 28000, countedCash: 27000, withdrawn: 20000, note: "Billet de 1 000 perdu" });
    const sent = db.select().from(outbox).all().find((o) => o.tableName === "cash_closings");
    expect(sent?.payload).toMatchObject({ expected_cash: 28000, counted_cash: 27000, opening_cash: 2000, replaces_id: null });
  });

  it("le lendemain : fond = reste d'hier, seules les opérations depuis la clôture comptent", () => {
    seedDay();
    recordClosing({ shopId: SHOP, draft: loadClosingDraft(SHOP, null, new Date(at("20:00"))), opening: 0, counted: 26000, withdrawn: 20000 });
    // Vente après la clôture (21 h) et le lendemain matin.
    db.insert(sales).values({ id: "late", shopId: SHOP, total: 3000, paymentMethod: "cash", soldAt: at("21:00") }).run();
    db.insert(sales).values({ id: "next", shopId: SHOP, total: 7000, paymentMethod: "cash", soldAt: at("09:00", "2026-12-19") }).run();
    const draft = loadClosingDraft(SHOP, null, new Date(at("20:00", "2026-12-19")));
    expect(draft).toMatchObject({ periodStart: at("20:00"), opening: 6000 });
    expect(draft.flows.cashIn).toBe(10000);
  });

  it("recompter : nouvelle clôture qui remplace l'ancienne ; une vente annulée ne compte pas", () => {
    seedDay();
    cancelSale("s1");
    const first = loadClosingDraft(SHOP, null, new Date(at("20:00")));
    expect(first.flows.salesIn).toBe(15000);
    recordClosing({ shopId: SHOP, draft: first, opening: 0, counted: 10000, withdrawn: 0 });
    const original = listClosings(SHOP)[0]!;

    const draft = loadClosingDraft(SHOP, original.id, new Date(at("20:10")));
    expect(draft.replaces?.id).toBe(original.id);
    recordClosing({ shopId: SHOP, draft, opening: 0, counted: 16000, withdrawn: 0 });
    const all = listClosings(SHOP);
    expect(all).toHaveLength(2);
    expect(effectiveClosings(all)).toEqual([expect.objectContaining({ countedCash: 16000, replacesId: original.id, periodStart: DAY })]);
  });

  it("refuse un retrait plus grand que l'argent compté", () => {
    const draft = loadClosingDraft(SHOP, null, new Date(at("20:00")));
    expect(() => recordClosing({ shopId: SHOP, draft, opening: 0, counted: 5000, withdrawn: 6000 })).toThrow();
    expect(db.select().from(cashClosings).all()).toHaveLength(0);
  });
});
