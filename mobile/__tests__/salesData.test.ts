/**
 * Ventes et dépenses sur une VRAIE base SQLite (better-sqlite3 + Drizzle, mêmes migrations
 * que sur le téléphone) : écriture atomique, outbox, stock, annulation, bénéfice.
 */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { outbox, products, saleItems, sales } from "@/db/schema";
import { cancelExpense, cancelSale, recordExpense, recordSale } from "@/data/sales";
import { combineSummary, summaryQueries } from "@/data/reports";
import { periodRange } from "@/domain/periods";

jest.mock("@/db/client", () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const Database = require("better-sqlite3");
  const { drizzle } = require("drizzle-orm/better-sqlite3");
  const schema = require("@/db/schema");
  const migrations = require("@/db/migrations").default;
  /* eslint-enable @typescript-eslint/no-require-imports */
  const sqlite = new Database(":memory:");
  for (const sqlText of Object.values(migrations.migrations) as string[]) {
    sqlite.exec(sqlText.replaceAll("--> statement-breakpoint", ""));
  }
  return { db: drizzle(sqlite, { schema }), sqlite, schema, migrations };
});
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
// Les hooks React (useLiveQuery) ne servent pas ici : on exécute les requêtes directement.
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";

function seedProduct(id: string, stockQty: number, sellPrice = 2500, buyPrice = 2000) {
  db.insert(products).values({ id, shopId: SHOP, name: id, sellPrice, buyPrice, stockQty }).run();
}

const today = () => {
  const { start, end } = periodRange("day");
  const q = summaryQueries(SHOP, start, end);
  return combineSummary(q.sales.all(), q.wallets.all());
};

beforeEach(() => {
  for (const t of ["sales", "sale_items", "expenses", "products", "outbox"]) {
    (db as unknown as { run: (q: unknown) => void }).run(require("drizzle-orm").sql.raw(`DELETE FROM ${t}`)); // eslint-disable-line @typescript-eslint/no-require-imports
  }
});

describe("vente au montant libre (2 touches)", () => {
  it("enregistre la vente et la met dans l'outbox au format du serveur", () => {
    const id = recordSale({ shopId: SHOP, total: 2500, method: "wave" });
    expect(db.select().from(sales).where(eq(sales.id, id)).get()).toMatchObject({ total: 2500, paymentMethod: "wave" });
    const queued = db.select().from(outbox).all();
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ tableName: "sales", rowId: id, op: "upsert" });
    expect(queued[0]!.payload).toMatchObject({ total: 2500, payment_method: "wave", shop_id: SHOP, device_id: "test-device" });
    expect(typeof queued[0]!.payload.sold_at).toBe("string");
  });

  it("refuse un montant nul sans rien écrire", () => {
    expect(() => recordSale({ shopId: SHOP, total: 0, method: "cash" })).toThrow();
    expect(db.select().from(sales).all()).toHaveLength(0);
    expect(db.select().from(outbox).all()).toHaveLength(0);
  });
});

describe("vente par produit", () => {
  it("calcule le total, écrit les lignes et baisse le stock", () => {
    seedProduct("riz", 12, 2500, 2000);
    seedProduct("huile", 8, 3500, 3000);
    const id = recordSale({
      shopId: SHOP,
      total: 0,
      method: "cash",
      lines: [
        { productId: "riz", label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 },
        { productId: "huile", label: "Huile", qty: 1, unitPrice: 3500, unitCost: 3000 },
        { productId: "riz", label: "ignoré", qty: 0, unitPrice: 2500, unitCost: 0 },
      ],
    });
    expect(db.select().from(sales).where(eq(sales.id, id)).get()?.total).toBe(8500);
    expect(db.select().from(saleItems).where(eq(saleItems.saleId, id)).all()).toHaveLength(2);
    expect(db.select().from(products).where(eq(products.id, "riz")).get()?.stockQty).toBe(10);
    expect(db.select().from(products).where(eq(products.id, "huile")).get()?.stockQty).toBe(7);
    // 1 vente + 2 lignes dans l'outbox ; le stock n'y est PAS (le serveur le recalcule).
    expect(db.select().from(outbox).all().map((o) => o.tableName)).toEqual(["sales", "sale_items", "sale_items"]);
  });
});

describe("annuler la dernière action", () => {
  it("crée une écriture d'annulation, remet le stock, ne s'applique qu'une fois", () => {
    seedProduct("sucre", 5, 1500);
    const id = recordSale({
      shopId: SHOP,
      total: 0,
      method: "cash",
      lines: [{ productId: "sucre", label: "Sucre", qty: 3, unitPrice: 1500, unitCost: 1200 }],
    });
    expect(today().sales).toBe(4500);
    const reversal = cancelSale(id);
    expect(reversal).not.toBeNull();
    expect(db.select().from(sales).where(eq(sales.id, reversal!)).get()?.reversesId).toBe(id);
    expect(db.select().from(products).where(eq(products.id, "sucre")).get()?.stockQty).toBe(5);
    expect(today()).toMatchObject({ sales: 0, count: 0, profit: 0 });
    expect(cancelSale(id)).toBeNull();
    expect(cancelSale(reversal!)).toBeNull();
    // L'original n'a jamais été modifié : rien ne se perd.
    expect(db.select().from(sales).where(eq(sales.id, id)).get()?.total).toBe(4500);
  });
});

describe("bénéfice du jour (même règle que le serveur)", () => {
  it("ventes 42 000 − dépenses commerce 23 500 = 18 500 F ; la maison est à part", () => {
    recordSale({ shopId: SHOP, total: 25000, method: "cash" });
    recordSale({ shopId: SHOP, total: 17000, method: "orange_money" });
    recordExpense({ shopId: SHOP, amount: 20000, category: "goods", wallet: "business" });
    recordExpense({ shopId: SHOP, amount: 3500, category: "transport", wallet: "business" });
    recordExpense({ shopId: SHOP, amount: 5000, category: "food", wallet: "personal" });
    const cancelled = recordExpense({ shopId: SHOP, amount: 9999, category: "other", wallet: "business" });
    cancelExpense(cancelled);
    expect(today()).toEqual({ sales: 42000, count: 2, expenses: 23500, personal: 5000, profit: 18500 });
  });

  it("le bénéfice peut être négatif", () => {
    recordSale({ shopId: SHOP, total: 2000, method: "cash" });
    recordExpense({ shopId: SHOP, amount: 10000, category: "rent", wallet: "business" });
    expect(today().profit).toBe(-8000);
  });
});
