/** Objectif du mois : historique des cibles, rythme, idées d'objectif, bilan et vraie base SQLite. */
import { db } from "@/db/client";
import { goals, sales } from "@/db/schema";
import { setGoal } from "@/data/badges";
import { loadMonthly } from "@/data/monthly";
import { loadSalesGoal } from "@/data/salesGoal";
import { monthGoal, recapText, type MonthRecap } from "@/domain/monthly";
import { daysInMonth, goalHistory, goalPace, goalSuggestions, targetFor, withHistory } from "@/domain/salesGoal";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const NOW = new Date("2026-12-20T10:00:00Z");

describe("historique des objectifs", () => {
  it("lit la note JSON et ignore le reste", () => {
    expect(goalHistory(null)).toEqual({});
    expect(goalHistory("pas du json")).toEqual({});
    expect(goalHistory('{"2026-11": 400000, "x": 3, "2026-12": -5}')).toEqual({ "2026-11": 400000 });
  });

  it("garde une cible par mois, les 24 derniers mois", () => {
    let note = withHistory(null, "2026-11", 400000);
    note = withHistory(note, "2026-12", 500000);
    note = withHistory(note, "2026-12", 550000);
    expect(goalHistory(note)).toEqual({ "2026-11": 400000, "2026-12": 550000 });
    let long: string | null = null;
    for (let i = 0; i < 30; i++) long = withHistory(long, `${2024 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, (i + 1) * 1000);
    const kept = Object.keys(goalHistory(long));
    expect(kept).toHaveLength(24);
    expect(kept[0]).toBe("2024-07");
  });

  it("juge chaque mois avec l'objectif fixé à l'époque", () => {
    const goal = { target: 600000, createdAt: "2026-09-12T08:00:00Z", note: JSON.stringify({ "2026-09": 400000, "2026-11": 600000 }) };
    expect(targetFor(goal, "2026-08")).toBeNull();
    expect(targetFor(goal, "2026-09")).toBe(400000);
    expect(targetFor(goal, "2026-10")).toBe(400000);
    expect(targetFor(goal, "2026-12")).toBe(600000);
    // Ancien objectif sans historique : valable depuis sa création.
    expect(targetFor({ target: 300000, note: null, createdAt: "2026-10-02T00:00:00Z" }, "2026-09")).toBeNull();
    expect(targetFor({ target: 300000, note: null, createdAt: "2026-10-02T00:00:00Z" }, "2026-12")).toBe(300000);
    expect(targetFor(null, "2026-12")).toBeNull();
  });
});

describe("rythme", () => {
  it("le 20 décembre : 12 jours restants, aujourd'hui compris", () => {
    expect(daysInMonth("2026-12")).toBe(31);
    expect(daysInMonth("2028-02")).toBe(29);
    const p = goalPace(500000, 260000, "2026-12", NOW);
    expect(p).toMatchObject({ percent: 52, done: false, left: 240000, daysLeft: 12, perDay: 20000 });
    // À rythme régulier : 500 000 × 20 / 31 = 322 581 F ce soir, arrondi à 100 F.
    expect(p.expected).toBe(322600);
    expect(p.gap).toBe(260000 - 322600);
    expect(p.expectedRatio).toBeCloseTo(20 / 31);
  });

  it("par jour arrondi à 100 F au-dessus ; objectif dépassé", () => {
    expect(goalPace(500000, 260001, "2026-12", NOW).perDay).toBe(20000);
    expect(goalPace(500000, 259999, "2026-12", NOW).perDay).toBe(20100);
    expect(goalPace(500000, 610000, "2026-12", NOW)).toMatchObject({ done: true, left: 0, perDay: 0, ratio: 1, percent: 122 });
  });

  it("mois terminé : plus de jours restants", () => {
    expect(goalPace(500000, 420000, "2026-11", NOW)).toMatchObject({ daysLeft: 0, perDay: 0, expectedRatio: 1, left: 80000 });
  });

  it("idées d'objectif : le mois dernier +10, +20 et +50 %, arrondies à 5 000 F", () => {
    expect(goalSuggestions(412000, 0, "2026-12", NOW)).toEqual([455000, 495000, 620000]);
    expect(goalSuggestions(10000, 0, "2026-12", NOW)).toEqual([50000]);
    // Sans mois dernier : ce mois-ci au rythme actuel (200 000 F en 20 jours → 310 000 F).
    expect(goalSuggestions(0, 200000, "2026-12", NOW)).toEqual([345000, 375000, 465000]);
    expect(goalSuggestions(0, 0, "2026-12", NOW)).toEqual([50000]);
  });
});

describe("base locale", () => {
  beforeEach(() => clearTables(jest.requireMock("@/db/client").sqlite));

  const sale = (id: string, total: number, soldAt: string, reversesId?: string, shopId = "shop") =>
    db.insert(sales).values({ id, shopId, total, paymentMethod: "cash", soldAt, reversesId }).run();

  it("ventes du mois, annulations exclues, et historique des 6 mois", () => {
    sale("a", 150000, "2026-12-02T09:00:00Z");
    sale("b", 110000, "2026-12-19T09:00:00Z");
    sale("c", 50000, "2026-12-19T10:00:00Z");
    sale("c-x", -50000, "2026-12-19T11:00:00Z", "c");
    sale("nov", 412000, "2026-11-15T09:00:00Z");
    sale("other", 999000, "2026-12-10T09:00:00Z", undefined, "other");
    expect(loadSalesGoal("shop", NOW).pace).toBeNull();

    jest.useFakeTimers({ now: NOW });
    setGoal("shop", "sales_amount", 500000);
    jest.useRealTimers();
    const g = loadSalesGoal("shop", NOW);
    expect(g.target).toBe(500000);
    expect(g.months.slice(0, 2)).toEqual([
      { month: "2026-12", sold: 260000 },
      { month: "2026-11", sold: 412000 },
    ]);
    expect(g.months).toHaveLength(6);
    expect(goalHistory(db.select().from(goals).get()!.note)).toEqual({ "2026-12": 500000 });
  });

  it("le bilan dit si l'objectif est atteint, et le message WhatsApp aussi", () => {
    sale("a", 520000, "2026-12-05T09:00:00Z");
    jest.useFakeTimers({ now: NOW });
    setGoal("shop", "sales_amount", 500000);
    jest.useRealTimers();
    expect(loadMonthly("shop", "2026-12", NOW).goal).toEqual({ target: 500000, percent: 104, done: true });
    // Novembre : pas encore d'objectif à l'époque.
    expect(loadMonthly("shop", "2026-11", NOW).goal).toBeNull();

    const t = (k: string, v?: Record<string, string | number>) => `${k}${v ? JSON.stringify(v) : ""}`;
    const recap = { month: "2026-12", revenue: 520000, salesCount: 1, avgBasket: 520000, profit: 0, expenses: 0, top: [], bestDay: null, debts: { outstanding: 0, collected: 0, late: 0 } } as unknown as MonthRecap;
    const text = recapText(recap, { shop: "Boutique", amount: String, day: String, withProfit: false, goal: monthGoal(500000, 520000) }, t);
    expect(text).toContain('🎯 monthly.text_goal_done{"target":"500000","percent":104}');
    expect(recapText(recap, { shop: "Boutique", amount: String, day: String, withProfit: false }, t)).not.toContain("🎯");
  });
});
