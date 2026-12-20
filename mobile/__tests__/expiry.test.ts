/** Dates de péremption : stock attribué aux lots, alertes, saisie de date, et vraie base SQLite. */
import { db } from "@/db/client";
import { outbox, productLots, products } from "@/db/schema";
import { addLot, loadExpiry, removeLot } from "@/data/expiry";
import { maskDate } from "@/components/Expiry";
import { addDays, alertNames, daysUntil, expiryAlerts, formatDateInput, lotsLeft, nextAlertDay, parseDateInput, type Lot } from "@/domain/expiry";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const TODAY = "2026-12-20";
const lot = (id: string, qty: number, expiresOn: string, productId = "lait"): Lot => ({ id, productId, qty, expiresOn });

describe("règle", () => {
  it("jours restants et dates", () => {
    expect(daysUntil("2026-12-27", TODAY)).toBe(7);
    expect(daysUntil("2026-12-18", TODAY)).toBe(-2);
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });

  it("le stock restant appartient aux lots qui périment le plus tard", () => {
    const lots = [lot("a", 10, "2026-12-22"), lot("b", 12, "2027-01-15"), lot("c", 6, "2026-12-26")];
    // 15 en stock : 12 du lot b, 3 du lot c, rien du lot a (vendu en premier).
    expect(lotsLeft(lots, 15, TODAY).map((l) => [l.id, l.left, l.status])).toEqual([
      ["a", 0, "soon"],
      ["c", 3, "soon"],
      ["b", 12, "ok"],
    ]);
    expect(lotsLeft(lots, -3, TODAY).every((l) => l.left === 0)).toBe(true);
  });

  it("alertes : lots en stock qui périment dans 7 jours ou moins, le plus urgent d'abord", () => {
    const list = [
      { id: "lait", name: "Lait caillé", unit: null, stockQty: 20, buyPrice: 400 },
      { id: "yaourt", name: "Yaourt", unit: null, stockQty: 4, buyPrice: 250 },
      { id: "riz", name: "Riz", unit: null, stockQty: 50, buyPrice: 2000 },
    ];
    const lots = [
      lot("l1", 8, "2026-12-24"),
      lot("l2", 12, "2027-02-01"),
      lot("y1", 6, "2026-12-19", "yaourt"),
      lot("r1", 50, "2027-06-01", "riz"),
    ];
    const alerts = expiryAlerts(list, lots, TODAY);
    expect(alerts.map((a) => [a.product.name, a.qty, a.daysLeft, a.value])).toEqual([
      ["Yaourt", 4, -1, 1000],
      ["Lait caillé", 8, 4, 3200],
    ]);
    expect(alertNames(alerts, 1)).toEqual({ names: "Yaourt", rest: 1 });
    expect(nextAlertDay(list, lots, TODAY)).toBe(TODAY);
    // Plus rien d'urgent : prochaine alerte 7 jours avant le prochain lot en stock.
    expect(nextAlertDay(list.slice(2), lots, TODAY)).toBe("2027-05-25");
    expect(nextAlertDay(list.slice(2), [], TODAY)).toBeNull();
  });

  it("saisie de la date", () => {
    expect(maskDate("31122026")).toBe("31/12/2026");
    expect(maskDate("3112")).toBe("31/12");
    expect(parseDateInput("31/12/2026")).toBe("2026-12-31");
    expect(parseDateInput("5/1/27")).toBe("2027-01-05");
    expect(parseDateInput("31/02/2027")).toBeNull();
    expect(parseDateInput("2026")).toBeNull();
    expect(formatDateInput("2027-01-05")).toBe("05/01/2027");
  });
});

describe("vraie base", () => {
  beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

  it("ajoute, calcule et retire un lot (synchronisé)", () => {
    db.insert(products).values({ id: "lait", shopId: "shop", name: "Lait caillé", sellPrice: 500, buyPrice: 400, stockQty: 10 }).run();
    const id = addLot("shop", "lait", 10, "2026-12-23");
    expect(() => addLot("shop", "lait", 0, "2026-12-23")).toThrow("lot_qty");
    expect(loadExpiry("shop", TODAY).alerts.map((a) => [a.product.name, a.qty, a.daysLeft])).toEqual([["Lait caillé", 10, 3]]);
    removeLot(id);
    expect(db.select().from(productLots).all()[0]!.deletedAt).not.toBeNull();
    expect(loadExpiry("shop", TODAY)).toEqual({ alerts: [], nextDay: null });
    expect(db.select().from(outbox).all().map((o) => [o.tableName, o.op])).toEqual([
      ["product_lots", "upsert"],
      ["product_lots", "delete"],
    ]);
  });
});
