/** Prix d'achat qui changent : prix proposés, alertes de marge, historique écrit avec la fiche. */
import { db } from "@/db/client";
import { outbox, priceChanges, products } from "@/db/schema";
import { loadMarginAlerts } from "@/data/priceChanges";
import { applyImport } from "@/data/productImport";
import { updateProduct } from "@/data/products";
import { marginAlerts, percentChange, priceChangeOf, roundPrice, sellSuggestions, type PriceChange } from "@/domain/priceChanges";

import { clearTables } from "../test-support/memoryDb";

const mockSettings = { priceDismissed: [] as string[] };
jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("@/store/settings", () => ({ useSettings: { getState: () => mockSettings } }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("@/lib/photos", () => ({ deletePhoto: jest.fn() }));

const NOW = new Date("2026-12-21T12:00:00Z");
const change = (over: Partial<PriceChange> = {}): PriceChange => ({
  id: "c1",
  productId: "sucre",
  oldBuy: 1200,
  newBuy: 1350,
  oldSell: 1500,
  newSell: 1500,
  source: "restock",
  supplierId: "f1",
  changedAt: "2026-12-18T09:00:00Z",
  ...over,
});
const sucre = { id: "sucre", name: "Sucre 1 kg", buyPrice: 1350, sellPrice: 1500, supplierId: "f1" };

describe("prix proposés", () => {
  it("prix ronds au-dessus", () => {
    expect(roundPrice(615)).toBe(625);
    expect(roundPrice(1650)).toBe(1650);
    expect(roundPrice(1688)).toBe(1700);
    expect(roundPrice(23_420)).toBe(23_500);
    expect(roundPrice(120_100)).toBe(120_500);
  });

  it("même marge en francs, ou même pourcentage", () => {
    // 300 F de marge (25 %) : 1 350 + 300 = 1 650 F ; 1 350 × 1,25 = 1 687,5 → 1 700 F.
    expect(sellSuggestions(1200, 1500, 1350)).toEqual([
      { kind: "same_margin", price: 1650, margin: 300 },
      { kind: "same_percent", price: 1700, margin: 350 },
    ]);
    // Déjà vendu assez cher, baisse, ou pas de marge avant : rien à proposer.
    expect(sellSuggestions(1200, 1500, 1350, 1700)).toEqual([]);
    expect(sellSuggestions(1200, 1500, 1100)).toEqual([]);
    expect(sellSuggestions(1200, 1200, 1350)).toEqual([]);
    expect(percentChange(1200, 1350)).toBe(13);
    expect(percentChange(0, 1350)).toBeNull();
  });

  it("une ligne d'historique seulement si un prix a changé", () => {
    expect(priceChangeOf({ buyPrice: 1200, sellPrice: 1500 }, { buyPrice: 1200, sellPrice: 1500 })).toBeNull();
    expect(priceChangeOf({ buyPrice: 1200, sellPrice: 1500 }, { buyPrice: 1350, sellPrice: 1500 })).toEqual({ oldBuy: 1200, newBuy: 1350, oldSell: 1500, newSell: 1500 });
  });
});

describe("marges en baisse", () => {
  it("hausse du prix d'achat sans nouveau prix de vente", () => {
    const [a] = marginAlerts([sucre], [change()], [], NOW);
    expect(a).toMatchObject({ marginBefore: 300, marginNow: 150, buyPercent: 13 });
    expect(a!.suggestions.map((s) => s.price)).toEqual([1650, 1700]);
  });

  it("plus d'alerte une fois le prix de vente relevé, écartée, ancienne ou baisse", () => {
    const raised = change({ id: "c2", oldBuy: 1350, newBuy: 1350, newSell: 1650, changedAt: "2026-12-19T09:00:00Z" });
    expect(marginAlerts([{ ...sucre, sellPrice: 1650 }], [change(), raised], [], NOW)).toEqual([]);
    expect(marginAlerts([sucre], [change()], ["c1"], NOW)).toEqual([]);
    expect(marginAlerts([sucre], [change({ changedAt: "2026-10-01T09:00:00Z" })], [], NOW)).toEqual([]);
    expect(marginAlerts([{ ...sucre, buyPrice: 1100 }], [change({ newBuy: 1100 })], [], NOW)).toEqual([]);
    // Prix modifié sur un autre téléphone sans historique : on ne devine pas.
    expect(marginAlerts([{ ...sucre, sellPrice: 1600 }], [change()], [], NOW)).toEqual([]);
  });

  it("les produits les plus touchés d'abord", () => {
    const huile = { id: "huile", name: "Huile", buyPrice: 3300, sellPrice: 3500, supplierId: null };
    const list = marginAlerts([sucre, huile], [change(), change({ id: "c3", productId: "huile", oldBuy: 2800, newBuy: 3300, oldSell: 3500, newSell: 3500 })], [], NOW);
    expect(list.map((a) => a.product.id)).toEqual(["huile", "sucre"]);
  });
});

describe("base locale", () => {
  beforeEach(() => {
    clearTables(jest.requireMock("@/db/client").sqlite);
    mockSettings.priceDismissed = [];
    db.insert(products).values({ id: "sucre", shopId: "shop", name: "Sucre 1 kg", buyPrice: 1200, sellPrice: 1500, stockQty: 4 }).run();
  });

  it("la fiche garde le changement de prix avec son origine", () => {
    updateProduct("sucre", { name: "Sucre en poudre 1 kg" });
    expect(db.select().from(priceChanges).all()).toEqual([]);

    updateProduct("sucre", { buyPrice: 1350 }, { source: "restock", supplierId: "f1" });
    const rows = db.select().from(priceChanges).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ shopId: "shop", productId: "sucre", oldBuy: 1200, newBuy: 1350, oldSell: 1500, newSell: 1500, source: "restock", supplierId: "f1" });
    expect(db.select().from(outbox).all().map((o) => o.tableName)).toContain("price_changes");

    const alerts = loadMarginAlerts("shop");
    expect(alerts.map((a) => [a.product.name, a.marginNow])).toEqual([["Sucre en poudre 1 kg", 150]]);
    // Nouveau prix de vente : l'alerte disparaît d'elle-même.
    updateProduct("sucre", { sellPrice: 1650 });
    expect(db.select().from(priceChanges).all()).toHaveLength(2);
    expect(loadMarginAlerts("shop")).toEqual([]);
  });

  it("« Garder mon prix » écarte l'alerte", () => {
    updateProduct("sucre", { buyPrice: 1350 });
    const [a] = loadMarginAlerts("shop");
    mockSettings.priceDismissed = [a!.change.id];
    expect(loadMarginAlerts("shop")).toEqual([]);
  });

  it("l'import Excel garde aussi les nouveaux prix", () => {
    applyImport("shop", {
      columns: [],
      creates: [],
      updates: [{ line: 2, id: "sucre", name: "Sucre 1 kg", patch: { buyPrice: 1300 }, stockDelta: 0, changes: [] }],
      unchanged: 0,
      errors: [],
    });
    expect(db.select().from(priceChanges).get()).toMatchObject({ source: "import", oldBuy: 1200, newBuy: 1300 });
  });
});
