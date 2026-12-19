/** Réassort : règle de calcul (domaine) et ventes des 14 derniers jours sur une vraie base SQLite. */
import { db } from "@/db/client";
import { products, saleItems, sales, suppliers } from "@/db/schema";
import { loadRestock } from "@/data/restock";
import {
  groupBySupplier,
  reminderNames,
  restockCost,
  restockLine,
  restockLines,
  restockMessage,
  type RestockProduct,
} from "@/domain/restock";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const p = (patch: Partial<RestockProduct>): RestockProduct => ({
  id: "riz",
  name: "Riz",
  unit: null,
  stockQty: 10,
  lowStockThreshold: 0,
  buyPrice: 1000,
  supplierId: null,
  sold: 0,
  ...patch,
});

describe("règle", () => {
  it("rachète ce qui tient moins de 7 jours, de quoi tenir 14 jours", () => {
    // 28 vendus en 14 jours = 2 par jour ; 10 en stock = 5 jours : à racheter 28 − 10 = 18.
    expect(restockLine(p({ sold: 28 }))).toMatchObject({ daysLeft: 5, qty: 18 });
    // 14 vendus = 1 par jour ; 10 en stock = 10 jours : rien à racheter.
    expect(restockLine(p({ sold: 14 }))).toBeNull();
    // Rien vendu, mais au seuil d'alerte : le seuil + 1 moins le stock.
    expect(restockLine(p({ stockQty: 3, lowStockThreshold: 5 }))).toMatchObject({ daysLeft: null, qty: 3 });
    // Rien vendu, pas de seuil : on ne propose rien.
    expect(restockLine(p({ stockQty: 0 }))).toBeNull();
    // Stock négatif (vente hors ligne) : compté comme 0.
    expect(restockLine(p({ stockQty: -2, sold: 14 }))).toMatchObject({ daysLeft: 0, qty: 14 });
  });

  it("trie, regroupe par fournisseur, coût et message", () => {
    const lines = restockLines([
      p({ id: "a", name: "Sucre", sold: 28, supplierId: "s1", buyPrice: 500 }),
      p({ id: "b", name: "Huile", stockQty: 0, sold: 7, supplierId: "gone" }),
      p({ id: "c", name: "Thé", stockQty: 2, sold: 14, supplierId: "s1", unit: "kg", buyPrice: 2000 }),
    ]);
    expect(lines.map((l) => l.name)).toEqual(["Huile", "Thé", "Sucre"]);
    const groups = groupBySupplier(lines, [{ id: "s1", name: "Grossiste Diop", phone: "+221770000000" }]);
    expect(groups.map((g) => [g.supplier?.name ?? null, g.lines.length])).toEqual([["Grossiste Diop", 2], [null, 1]]);
    const s1 = groups[0]!.lines;
    expect(restockCost(s1)).toBe(12 * 2000 + 18 * 500);
    expect(restockCost(s1, { c: 5 })).toBe(5 * 2000 + 18 * 500);
    const message = restockMessage("Boutique Moussa", "Grossiste Diop", s1, { a: 0 });
    expect(message).toContain("Bonjour Grossiste Diop, voici la commande de Boutique Moussa");
    expect(message).toContain("- 12 kg × Thé");
    expect(message).not.toContain("Sucre");
    expect(reminderNames(lines, 2)).toEqual({ names: "Huile, Thé", rest: 1 });
  });
});

describe("ventes des 14 derniers jours", () => {
  beforeEach(() => {
    const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
    clearTables(sqlite);
  });

  it("compte les ventes récentes, sans les annulées ni les anciennes", () => {
    const now = new Date("2026-12-19T10:00:00Z");
    db.insert(suppliers).values({ id: "s1", shopId: "shop", name: "Diop" }).run();
    db.insert(products).values({ id: "riz", shopId: "shop", name: "Riz", sellPrice: 500, stockQty: 4, supplierId: "s1" }).run();
    db.insert(products).values({ id: "the", shopId: "shop", name: "Thé", sellPrice: 500, stockQty: 50 }).run();
    const sale = (id: string, soldAt: string, qty: number, reversesId: string | null = null) => {
      db.insert(sales).values({ id, shopId: "shop", total: qty * 500, paymentMethod: "cash", soldAt, reversesId }).run();
      db.insert(saleItems).values({ id: `${id}-i`, shopId: "shop", saleId: id, productId: "riz", label: "Riz", qty, unitPrice: 500 }).run();
    };
    sale("v1", "2026-12-18T09:00:00Z", 10);
    sale("v2", "2026-12-10T09:00:00Z", 4);
    sale("old", "2026-11-20T09:00:00Z", 100); // trop ancienne
    sale("x", "2026-12-17T09:00:00Z", 30); // annulée ci-dessous
    sale("x-r", "2026-12-17T10:00:00Z", 30, "x");
    const lines = loadRestock("shop", now);
    // 14 vendus en 14 jours = 1 par jour ; 4 en stock : 4 jours, racheter 14 − 4 = 10.
    expect(lines).toEqual([expect.objectContaining({ productId: "riz", sold: 14, daysLeft: 4, qty: 10, supplierId: "s1" })]);
  });
});
