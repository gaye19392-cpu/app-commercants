/** Plusieurs boutiques sur un téléphone : chaque changement garde sa boutique jusqu'à l'envoi. */
import { db } from "@/db/client";
import { deleteLocal, saveLocal, setState } from "@/db/local";
import { outbox, shops } from "@/db/schema";
import { createProduct, restock } from "@/data/products";
import { sqliteSyncStore } from "@/sync/sqliteStore";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("@/lib/photos", () => ({ deletePhoto: jest.fn() }));
jest.mock("@/store/settings", () => ({ useSettings: { getState: () => ({ usageMode: "icons", mainDifficulty: null, language: "fr" }) } }));

const sqlite = (jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite;

beforeEach(() => {
  for (const t of ["customers", "products", "stock_movements", "outbox", "sync_state", "shops"]) sqlite.exec(`DELETE FROM ${t}`);
  db.insert(shops)
    .values([
      { id: "A", ownerId: "u", name: "Boutique Médina", activityType: "food", serverSynced: true },
      { id: "B", ownerId: "u", name: "Boutique Pikine", activityType: "clothing", serverSynced: true },
    ])
    .run();
});

const customer = (id: string, shopId: string) => saveLocal("customers", { id, shopId, name: `Client ${id}`, phone: null });
let n = 0;
const batchId = () => `b${++n}`;

describe("outbox par boutique", () => {
  it("chaque écriture et suppression garde la boutique de sa ligne", () => {
    customer("c1", "A");
    customer("c2", "B");
    deleteLocal("customers", "c2");
    expect(db.select({ row: outbox.rowId, shop: outbox.shopId, op: outbox.op }).from(outbox).all()).toEqual([
      { row: "c1", shop: "A", op: "upsert" },
      { row: "c2", shop: "B", op: "upsert" },
      { row: "c2", shop: "B", op: "delete" },
    ]);
    expect(sqliteSyncStore.outboxShops().sort()).toEqual(["A", "B"]);
  });

  it("un lot ne contient que les changements d'une boutique, même interrompu", () => {
    customer("c1", "A");
    customer("c2", "B");
    customer("c3", "A");
    const a = sqliteSyncStore.takeBatch("A", 200, batchId, true)!;
    expect(a.items.map((i) => i.rowId)).toEqual(["c1", "c3"]);
    // Coupure : le lot de B est neuf, celui de A est repris tel quel.
    const b = sqliteSyncStore.takeBatch("B", 200, batchId, false)!;
    expect(b.items.map((i) => i.rowId)).toEqual(["c2"]);
    expect(sqliteSyncStore.takeBatch("A", 200, batchId, true)!.batchId).toBe(a.batchId);
    sqliteSyncStore.completeBatch(a.batchId);
    expect(sqliteSyncStore.outboxShops()).toEqual(["B"]);
  });

  it("les anciens changements sans boutique partent avec la boutique ouverte seulement", () => {
    sqlite.exec(`INSERT INTO outbox (table_name, row_id, op, payload) VALUES ('customers', 'old', 'upsert', '{}')`);
    expect(sqliteSyncStore.takeBatch("B", 200, batchId, false)).toBeNull();
    expect(sqliteSyncStore.takeBatch("A", 200, batchId, true)!.items.map((i) => i.rowId)).toEqual(["old"]);
  });

  it("le profil modifié est envoyé pour chaque boutique concernée", () => {
    setState("shop_dirty:B", "1");
    setState("shop_dirty:A", "1");
    const first = sqliteSyncStore.dirtyShop()!;
    sqliteSyncStore.clearDirtyShop(first.id);
    const second = sqliteSyncStore.dirtyShop()!;
    expect([first.id, second.id].sort()).toEqual(["A", "B"]);
    sqliteSyncStore.clearDirtyShop(second.id);
    expect(sqliteSyncStore.dirtyShop()).toBeNull();
  });

  it("l'ancienne clé shop_dirty (une seule boutique) est encore comprise", () => {
    setState("shop_dirty", "1");
    const dirty = sqliteSyncStore.dirtyShop()!;
    sqliteSyncStore.clearDirtyShop(dirty.id);
    expect(sqliteSyncStore.dirtyShop()).toBeNull();
  });

  it("un réassort (changement brut) part aussi avec sa boutique", () => {
    const id = createProduct("B", { name: "Riz", buyPrice: 100, sellPrice: 150, stockQty: 2, lowStockThreshold: 1 });
    restock(id, 5);
    const shopsOf = db.select({ shop: outbox.shopId }).from(outbox).all().map((r) => r.shop);
    expect(new Set(shopsOf)).toEqual(new Set(["B"]));
  });
});
