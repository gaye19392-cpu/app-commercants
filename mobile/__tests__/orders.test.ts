/** Commandes en ligne : règles (domaine) et vente créée sur une vraie base SQLite. */
import { eq } from "drizzle-orm";

import type { ShopOrder } from "@/api/types";
import { db } from "@/db/client";
import { customers, debts, products, saleItems, sales, syncState } from "@/db/schema";
import { customerForOrder, saleFromOrder } from "@/data/shopOrders";
import { formatAmount } from "@/lib/format";
import { demoOrders, orderCartLines, orderCount, orderMessage, orderTime, phoneKey, whatsappUrl } from "@/domain/orders";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("@/api", () => ({ api: {} }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";

const order = (patch: Partial<ShopOrder> = {}): ShopOrder => ({
  id: "o1",
  number: 7,
  customer_name: "Khady Fall",
  customer_phone: "+221781112233",
  delivery: false,
  address: null,
  note: null,
  items: [
    { product_id: "riz", name: "Riz 5 kg", qty: 2, unit_price: 2500, original_price: null },
    { product_id: "the", name: "Thé vert", qty: 3, unit_price: 1350, original_price: 1500 },
  ],
  total: 9050,
  status: "new",
  sale_id: null,
  created_at: "2026-12-19T09:05:00.000Z",
  done_at: null,
  ...patch,
});

beforeEach(() => {
  const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
  clearTables(sqlite);
  sqlite.exec("DELETE FROM sync_state");
  db.insert(products).values({ id: "riz", shopId: SHOP, name: "Riz 5 kg", sellPrice: 2500, buyPrice: 2100, stockQty: 10 }).run();
  db.insert(products).values({ id: "the", shopId: SHOP, name: "Thé vert", sellPrice: 1500, buyPrice: 1100, stockQty: 20 }).run();
});

describe("règles", () => {
  it("articles, lignes de vente, numéros et heure", () => {
    expect(orderCount(order())).toBe(5);
    expect(orderCartLines(order(), (id) => (id === "riz" ? 2100 : 1100))).toEqual([
      { productId: "riz", label: "Riz 5 kg", qty: 2, unitPrice: 2500, unitCost: 2100, originalPrice: null },
      { productId: "the", label: "Thé vert", qty: 3, unitPrice: 1350, unitCost: 1100, originalPrice: 1500 },
    ]);
    expect(phoneKey("+221 78 111 22 33")).toBe(phoneKey("781112233"));
    expect(orderTime("2026-12-19T09:05:00.000Z", new Date("2026-12-19T15:00:00Z"))).toBe("09:05");
    expect(orderTime("2026-12-18T21:40:00.000Z", new Date("2026-12-19T15:00:00Z"))).toBe("18/12 21:40");
    expect(demoOrders().every((o) => o.total === o.items.reduce((s, i) => s + i.qty * i.unit_price, 0))).toBe(true);
  });

  it("messages WhatsApp au client", () => {
    const confirm = orderMessage("confirm", order(), "Boutique Moussa");
    expect(confirm).toContain("commande n° 7");
    expect(confirm).toContain("- 3 × Thé vert");
    expect(confirm).toContain(`Total : ${formatAmount(9050)}`);
    expect(orderMessage("ready", order(), "Boutique Moussa")).toContain("passer la chercher chez Boutique Moussa");
    expect(orderMessage("ready", order({ delivery: true, address: "U17" }), "B")).toContain("part en livraison");
    expect(whatsappUrl("+221 78 111 22 33", "a b")).toBe("https://wa.me/221781112233?text=a%20b");
  });
});

describe("transformer en vente", () => {
  it("retrouve le client par son numéro, sinon le crée", () => {
    db.insert(customers).values({ id: "c1", shopId: SHOP, name: "Khady", phone: "78 111 22 33" }).run();
    expect(customerForOrder(SHOP, "Khady Fall", "+221781112233")).toBe("c1");
    const created = customerForOrder(SHOP, "Awa", "+221771234567");
    expect(db.select().from(customers).where(eq(customers.id, created)).get()).toMatchObject({ name: "Awa", phone: "+221771234567", smsConsent: false });
  });

  it("vente payée : lignes aux prix de la commande, stock, client ; jamais deux fois", () => {
    const saleId = saleFromOrder(SHOP, order(), "wave");
    const sale = db.select().from(sales).where(eq(sales.id, saleId)).get()!;
    expect(sale).toMatchObject({ total: 9050, paymentMethod: "wave", discount: 0 });
    expect(sale.customerId).toBeTruthy();
    const items = db.select().from(saleItems).where(eq(saleItems.saleId, saleId)).all();
    expect(items.map((i) => [i.productId, i.qty, i.unitPrice, i.unitCost, i.originalPrice])).toEqual(
      expect.arrayContaining([["riz", 2, 2500, 2100, null], ["the", 3, 1350, 1100, 1500]]),
    );
    expect(db.select().from(products).where(eq(products.id, "riz")).get()!.stockQty).toBe(8);
    // Deuxième appui (ou commande rechargée avant que le serveur soit prévenu) : même vente.
    expect(saleFromOrder(SHOP, order(), "wave")).toBe(saleId);
    expect(db.select().from(sales).all()).toHaveLength(1);
    expect(db.select().from(syncState).where(eq(syncState.key, "order-sale:o1")).get()?.value).toBe(saleId);
  });

  it("à crédit : une dette pour le client", () => {
    const saleId = saleFromOrder(SHOP, order({ id: "o2" }), "credit");
    const debt = db.select().from(debts).where(eq(debts.saleId, saleId)).get()!;
    expect(debt).toMatchObject({ amountInitial: 9050, amountRemaining: 9050 });
  });
});
