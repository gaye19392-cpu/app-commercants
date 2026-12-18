import { db } from "@/db/client";
import { outbox, products, stockMovements } from "@/db/schema";
import { createProduct, restock } from "@/data/products";
import { listMovements, recordInventory, recordLoss, recordMovements } from "@/data/stockMovements";
import { inventoryResult, lossSummary, parseCount } from "@/domain/stockMovements";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("@/lib/photos", () => ({ deletePhoto: jest.fn() }));

const SHOP = "00000000-0000-4000-8000-000000000001";
beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

const stockOf = (id: string) => db.select().from(products).all().find((p) => p.id === id)!.stockQty;

describe("règles", () => {
  it("résume les pertes par motif, au prix d'achat", () => {
    const s = lossSummary([
      { kind: "loss", reason: "broken", qtyDelta: -2, unitCost: 750 },
      { kind: "loss", reason: "expired", qtyDelta: -10, unitCost: 300 },
      { kind: "loss", reason: "broken", qtyDelta: -1, unitCost: 750 },
      { kind: "count", reason: null, qtyDelta: -4, unitCost: 750 },
      { kind: "restock", reason: null, qtyDelta: 20, unitCost: 750 },
    ]);
    expect(s).toEqual({
      qty: 13,
      value: 5250,
      byReason: [
        { reason: "expired", qty: 10, value: 3000 },
        { reason: "broken", qty: 3, value: 2250 },
      ],
    });
  });

  it("calcule le résultat d'un inventaire", () => {
    expect(
      inventoryResult([
        { productId: "a", expected: 10, counted: 8, unitCost: 500 },
        { productId: "b", expected: 4, counted: 4, unitCost: 100 },
        { productId: "c", expected: 0, counted: 3, unitCost: 200 },
        { productId: "d", expected: 7, counted: null, unitCost: 900 },
      ]),
    ).toEqual({ counted: 3, exact: 1, missingQty: 2, missingValue: 1000, surplusQty: 3, surplusValue: 600 });
    expect(["12", " 1 200 ", "", "abc", "-3"].map(parseCount)).toEqual([12, 1200, null, null, 3]);
  });
});

describe("base locale", () => {
  it("une perte baisse le stock, garde le motif et le prix d'achat, et part au serveur", () => {
    const id = createProduct(SHOP, { name: "Œufs", buyPrice: 90, sellPrice: 100, stockQty: 30, lowStockThreshold: 6 });
    db.delete(outbox).run();
    recordLoss(SHOP, id, 4, "broken", "  Plateau tombé  ");
    expect(stockOf(id)).toBe(26);
    const [m] = listMovements(SHOP);
    expect(m).toMatchObject({ product: "Œufs", kind: "loss", reason: "broken", qtyDelta: -4, qtyBefore: 30, unitCost: 90, note: "Plateau tombé" });
    const queued = db.select().from(outbox).all();
    expect(queued).toHaveLength(1);
    expect(queued[0]!.payload).toMatchObject({ kind: "loss", qty_delta: -4, unit_cost: 90, reason: "broken" });
    expect(() => recordLoss(SHOP, id, 0, "broken")).toThrow("invalid_qty");
  });

  it("un inventaire note l'écart de chaque produit compté (même juste)", () => {
    const rice = createProduct(SHOP, { name: "Riz", buyPrice: 750, sellPrice: 900, stockQty: 20, lowStockThreshold: 5 });
    const tea = createProduct(SHOP, { name: "Thé", buyPrice: 100, sellPrice: 150, stockQty: 8, lowStockThreshold: 2 });
    expect(recordInventory(SHOP, [{ productId: rice, counted: 17 }, { productId: tea, counted: 8 }])).toBe(2);
    expect([stockOf(rice), stockOf(tea)]).toEqual([17, 8]);
    expect(listMovements(SHOP).map((m) => [m.product, m.kind, m.qtyDelta, m.qtyBefore]).sort()).toEqual([
      ["Riz", "count", -3, 20],
      ["Thé", "count", 0, 8],
    ]);
  });

  it("le réassort de la fiche produit est noté dans l'historique", () => {
    const id = createProduct(SHOP, { name: "Savon", buyPrice: 225, sellPrice: 300, stockQty: 2, lowStockThreshold: 3 });
    restock(id, 24);
    restock(id, -1);
    expect(stockOf(id)).toBe(25);
    expect(listMovements(SHOP).map((m) => [m.kind, m.qtyDelta, m.qtyBefore]).sort()).toEqual([
      ["adjust", -1, 26],
      ["restock", 24, 2],
    ]);
    expect(db.select().from(stockMovements).all()).toHaveLength(2);
  });

  it("refuse tout le lot si un mouvement est faux", () => {
    const id = createProduct(SHOP, { name: "Sucre", buyPrice: 500, sellPrice: 650, stockQty: 10, lowStockThreshold: 3 });
    expect(() =>
      recordMovements(SHOP, [
        { productId: id, kind: "loss", qtyDelta: -1, reason: "stolen" },
        { productId: id, kind: "loss", qtyDelta: -1 },
      ]),
    ).toThrow("invalid_loss");
    expect(() => recordMovements(SHOP, [{ productId: "inconnu", kind: "restock", qtyDelta: 1 }])).toThrow("unknown_product");
    expect(stockOf(id)).toBe(10);
    expect(listMovements(SHOP)).toEqual([]);
  });
});
