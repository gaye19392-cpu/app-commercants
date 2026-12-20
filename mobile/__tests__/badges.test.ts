/** Badges et objectifs : règles pures, puis chiffres lus dans une vraie base SQLite. */
import { db } from "@/db/client";
import { goals, outbox } from "@/db/schema";
import { combineStats, removeGoal, setGoal, statsQueries } from "@/data/badges";
import { currentStreak, evaluateBadges, goalProgress, longestStreak, newlyEarned, suggestedSalesTarget, type BadgeStats } from "@/domain/badges";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("@/store/learning", () => ({ useLearning: jest.fn() }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const empty: BadgeStats = {
  salesCount: 0, expensesCount: 0, paymentsCount: 0, productsCount: 0, tontinesCount: 0,
  lessonsDone: 0, lessonsTotal: 5, recordDays: [], monthSales: 0, monthCollected: 0,
};

describe("règles", () => {
  it("suites de jours : la plus longue et celle en cours", () => {
    const days = ["2026-11-01", "2026-11-02", "2026-11-03", "2026-11-05", "2026-11-26", "2026-11-27", "2026-11-28"];
    expect(longestStreak(days)).toBe(3);
    expect(longestStreak([])).toBe(0);
    expect(currentStreak(days, "2026-11-28")).toBe(3);
    // Rien noté aujourd'hui : la suite d'hier compte encore, la journée n'est pas finie.
    expect(currentStreak(days, "2026-11-29")).toBe(3);
    expect(currentStreak(days, "2026-11-30")).toBe(0);
  });

  it("aucun badge au départ, puis gagnés avec leur progression", () => {
    expect(evaluateBadges(empty).filter((b) => b.earned)).toEqual([]);
    const week = Array.from({ length: 7 }, (_, i) => `2026-11-${String(10 + i).padStart(2, "0")}`);
    const badges = evaluateBadges({ ...empty, salesCount: 40, recordDays: week, productsCount: 2, lessonsDone: 5 });
    const byCode = Object.fromEntries(badges.map((b) => [b.code, b]));
    expect(byCode.first_sale!.earned).toBe(true);
    expect(byCode.streak_7!.earned).toBe(true);
    expect(byCode.sales_100).toMatchObject({ earned: false, current: 40, target: 100, ratio: 0.4 });
    expect(byCode.stock_5).toMatchObject({ earned: false, current: 2 });
    expect(byCode.all_lessons!.earned).toBe(true);
  });

  it("un badge déjà fêté n'est plus proposé", () => {
    const badges = evaluateBadges({ ...empty, salesCount: 1, tontinesCount: 1 });
    expect(newlyEarned(badges, [])).toEqual(["first_sale", "tontine"]);
    expect(newlyEarned(badges, ["first_sale"])).toEqual(["tontine"]);
  });

  it("objectifs : progression, reste à faire, jours de la semaine en cours", () => {
    const stats = { ...empty, monthSales: 420000, recordDays: ["2026-11-20", "2026-11-23", "2026-11-24", "2026-11-25"] };
    expect(goalProgress("sales_amount", 600000, stats, "2026-11-23")).toEqual({ current: 420000, target: 600000, ratio: 0.7, done: false, left: 180000 });
    expect(goalProgress("record_days", 3, stats, "2026-11-23")).toMatchObject({ current: 3, done: true, left: 0, ratio: 1 });
    expect(suggestedSalesTarget(0)).toBe(50000);
    expect(suggestedSalesTarget(420000)).toBe(465000);
  });
});

describe("chiffres SQLite", () => {
  beforeEach(() => {
    const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
    clearTables(sqlite);
    sqlite.exec("DELETE FROM goals; DELETE FROM tontines;");
    sqlite.exec(`
      INSERT INTO sales (id, shop_id, total, payment_method, sold_at) VALUES
        ('a', 's1', 5000, 'cash', '2026-11-27T09:00:00Z'),
        ('b', 's1', 3000, 'cash', '2026-11-28T10:00:00Z'),
        ('b-x', 's1', -3000, 'cash', '2026-11-28T10:05:00Z'),
        ('c', 's1', 2000, 'wave', '2026-10-30T10:00:00Z'),
        ('z', 'other', 9999, 'cash', '2026-11-28T10:00:00Z');
      UPDATE sales SET reverses_id = 'b' WHERE id = 'b-x';
      INSERT INTO expenses (id, shop_id, amount, category, wallet, spent_at) VALUES
        ('e1', 's1', 1000, 'stock', 'business', '2026-11-25T08:00:00Z');
      INSERT INTO payments (id, shop_id, debt_id, amount, method, paid_at) VALUES
        ('p1', 's1', 'd1', 4000, 'cash', '2026-11-20T08:00:00Z'),
        ('p2', 's1', 'd1', 1000, 'wave', '2026-10-20T08:00:00Z');
    `);
  });

  it("compte sans les annulations ni les autres boutiques", () => {
    const q = statsQueries("s1", "2026-11-01T00:00:00.000Z");
    const rows = Object.fromEntries(Object.entries(q).map(([k, v]) => [k, v.all()])) as Parameters<typeof combineStats>[0];
    const stats = combineStats(rows, 2);
    expect(stats).toMatchObject({ salesCount: 2, expensesCount: 1, paymentsCount: 2, monthSales: 5000, monthCollected: 4000, lessonsDone: 2 });
    expect([...stats.recordDays].sort()).toEqual(["2026-10-30", "2026-11-25", "2026-11-27"]);
  });

  it("un seul objectif par type : le second remplace la cible", () => {
    setGoal("s1", "sales_amount", 500000);
    setGoal("s1", "sales_amount", 650000);
    const rows = db.select().from(goals).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ type: "sales_amount", target: 650000, period: "month" });
    expect(db.select().from(outbox).all().at(-1)!.fields).toEqual(["target", "note"]);
    expect(() => setGoal("s1", "record_days", 0)).toThrow("target_required");
    removeGoal(rows[0]!.id);
    expect(db.select().from(goals).get()!.deletedAt).not.toBeNull();
  });
});
