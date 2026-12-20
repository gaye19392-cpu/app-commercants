/** Stock sur une vraie base SQLite : création, modification, réassort, colonnes locales. */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { outbox, products } from "@/db/schema";
import { createProduct, deleteProduct, restock, stockLevel, unitMargin, updateProduct } from "@/data/products";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("@/lib/photos", () => ({ deletePhoto: jest.fn() }));

const SHOP = "shop-1";
const base = { name: "Riz parfumé 5 kg", buyPrice: 2350, sellPrice: 2500, stockQty: 12, lowStockThreshold: 3 };
const product = (id: string) => db.select().from(products).where(eq(products.id, id)).get()!;

beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

describe("produits", () => {
  it("création : la photo locale ne part jamais au serveur", () => {
    const id = createProduct(SHOP, { ...base, localPhotoUri: "file:///photo.jpg" });
    expect(product(id)).toMatchObject({ name: "Riz parfumé 5 kg", stockQty: 12, localPhotoUri: "file:///photo.jpg" });
    const payload = db.select().from(outbox).get()!.payload;
    expect(payload).toMatchObject({ name: "Riz parfumé 5 kg", buy_price: 2350, sell_price: 2500, stock_qty: 12, low_stock_threshold: 3 });
    expect(payload).not.toHaveProperty("local_photo_uri");
    expect(payload).not.toHaveProperty("server_seq");
  });

  it("refuse un produit sans nom ou sans prix de vente", () => {
    expect(() => createProduct(SHOP, { ...base, name: "  " })).toThrow("name_required");
    expect(() => createProduct(SHOP, { ...base, sellPrice: 0 })).toThrow("price_required");
  });

  it("modification : seuls les champs changés sont signalés (fusion champ par champ)", () => {
    const id = createProduct(SHOP, base);
    updateProduct(id, { sellPrice: 2700, name: "Riz parfumé 5 kg" });
    // Le changement de prix part aussi dans l'historique des prix (price_changes).
    const sent = db.select().from(outbox).all();
    expect(sent.at(-1)!.tableName).toBe("price_changes");
    const last = sent.filter((o) => o.tableName === "products").at(-1)!;
    expect(last.fields).toEqual(["sell_price"]);
    expect(last.baseVersion).toBe(1);
    expect(product(id).sellPrice).toBe(2700);
  });

  it("réassort : stock local augmenté, et le serveur reçoit un mouvement de stock", () => {
    const id = createProduct(SHOP, base);
    restock(id, 24);
    restock(id, -2);
    expect(product(id).stockQty).toBe(34);
    const moves = db.select().from(outbox).all().slice(1);
    expect(moves.map((d) => [d.tableName, d.payload.kind, d.payload.qty_delta, d.payload.qty_before])).toEqual([
      ["stock_movements", "restock", 24, 12],
      ["stock_movements", "adjust", -2, 36],
    ]);
  });

  it("suppression logique", () => {
    const id = createProduct(SHOP, base);
    deleteProduct(id);
    expect(product(id).deletedAt).not.toBeNull();
    expect(db.select().from(outbox).all().at(-1)).toMatchObject({ op: "delete", rowId: id });
  });
});

describe("prix de gros", () => {
  it("création et modification : prix et quantité partent toujours ensemble", () => {
    const id = createProduct(SHOP, { ...base, wholesalePrice: 2400, wholesaleMinQty: 5 });
    expect(db.select().from(outbox).get()!.payload).toMatchObject({ wholesale_price: 2400, wholesale_min_qty: 5 });
    updateProduct(id, { wholesalePrice: 2350, wholesaleMinQty: 5 });
    expect(db.select().from(outbox).all().at(-1)!.fields).toEqual(["wholesale_price", "wholesale_min_qty"]);
    updateProduct(id, { wholesalePrice: null, wholesaleMinQty: null });
    expect(product(id)).toMatchObject({ wholesalePrice: null, wholesaleMinQty: null });
  });

  it.each([
    [{ wholesalePrice: 2400 }, "wholesale_incomplete"],
    [{ wholesalePrice: 2400, wholesaleMinQty: 1 }, "wholesale_min_qty"],
    [{ wholesalePrice: 2500, wholesaleMinQty: 5 }, "wholesale_not_lower"],
    [{ wholesalePrice: 0, wholesaleMinQty: 5 }, "wholesale_price"],
  ])("refuse un prix de gros incorrect %j", (wholesale, code) => {
    expect(() => createProduct(SHOP, { ...base, ...wholesale })).toThrow(code);
  });

  it("baisser le prix de vente sous le prix de gros est refusé", () => {
    const id = createProduct(SHOP, { ...base, wholesalePrice: 2400, wholesaleMinQty: 5 });
    expect(() => updateProduct(id, { sellPrice: 2300 })).toThrow("wholesale_not_lower");
  });
});

describe("règles du stock", () => {
  it.each([
    [0, 3, "out"],
    [-2, 3, "out"],
    [2, 3, "low"],
    [3, 3, "low"],
    [4, 3, "ok"],
    [1, 0, "ok"],
  ] as const)("stock %d, seuil %d → %s", (qty, threshold, level) => {
    expect(stockLevel(qty, threshold)).toBe(level);
  });
  it("marge par unité (maquette : « Je gagne 150 F par unité »)", () => {
    expect(unitMargin(2350, 2500)).toBe(150);
  });
});
