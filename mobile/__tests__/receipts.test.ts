/** Reçus : numérotation par boutique (vraie base SQLite), texte et HTML. */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { outbox, receipts } from "@/db/schema";
import { ensureReceipt } from "@/data/receipts";
import { recordSale } from "@/data/sales";
import { formatReceiptNumber, receiptHtml, receiptText, type ReceiptModel } from "@/domain/receipt";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

beforeEach(() => {
  const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
  clearTables(sqlite);
  sqlite.exec("DELETE FROM receipts");
});

const NBSP = " ";
const model: ReceiptModel = {
  shopName: "Boutique Moussa",
  shopPlace: "Parcelles Assainies, Dakar",
  shopPhone: "+221771234567",
  number: "0048",
  date: "2026-06-20T09:30:00.000Z",
  lines: [
    { label: "Riz parfumé 5 kg", qty: 1, unitPrice: 2500 },
    { label: "Huile 2 L", qty: 1, unitPrice: 3500 },
    { label: "Sucre 1 kg", qty: 1, unitPrice: 1500 },
  ],
  total: 7500,
  paid: 7500,
  remaining: 0,
  method: "cash",
  customerName: null,
  cancelled: false,
};

describe("numérotation", () => {
  it("0001, 0002… par boutique, et un seul reçu par vente", () => {
    const a = recordSale({ shopId: "s1", total: 1000, method: "cash" });
    const b = recordSale({ shopId: "s1", total: 2000, method: "cash" });
    const other = recordSale({ shopId: "s2", total: 500, method: "cash" });
    expect(ensureReceipt(a)).toBe("0001");
    expect(ensureReceipt(b)).toBe("0002");
    expect(ensureReceipt(a)).toBe("0001");
    expect(ensureReceipt(other)).toBe("0001");
    expect(db.select().from(receipts).where(eq(receipts.shopId, "s1")).all()).toHaveLength(2);
    expect(db.select().from(outbox).all().filter((o) => o.tableName === "receipts")).toHaveLength(3);
  });
  it("affiche le prix normal barré, la remise et l'économie", () => {
    const promo: ReceiptModel = {
      ...model,
      lines: [{ label: "Riz", qty: 2, unitPrice: 900, originalPrice: 1000 }],
      total: 1700,
      paid: 1700,
      discount: 100,
    };
    const text = receiptText(promo);
    expect(text).toContain(`- Riz : 2 × 900${NBSP}F (au lieu de 1${NBSP}000${NBSP}F) = 1${NBSP}800${NBSP}F`);
    expect(text).toContain(`Sous-total : 1${NBSP}800${NBSP}F`);
    expect(text).toContain(`Remise : −100${NBSP}F`);
    expect(text).toContain(`Vous économisez 300${NBSP}F`);
    const html = receiptHtml(promo);
    expect(html).toContain(`<s>1${NBSP}000${NBSP}F</s>`);
    expect(html).toContain("Remise");
  });

  it("format sur 4 chiffres", () => {
    expect(formatReceiptNumber(48)).toBe("0048");
    expect(formatReceiptNumber(12345)).toBe("12345");
  });
});

describe("contenu du reçu (maquette 19)", () => {
  it("texte WhatsApp / SMS", () => {
    expect(receiptText(model)).toBe(
      [
        "Boutique Moussa — Reçu n° 0048",
        "20/06/2026 09:30",
        `- Riz parfumé 5 kg : 2${NBSP}500${NBSP}F`,
        `- Huile 2 L : 3${NBSP}500${NBSP}F`,
        `- Sucre 1 kg : 1${NBSP}500${NBSP}F`,
        `Total : 7${NBSP}500${NBSP}F`,
        "Payé en espèces",
        "Merci pour votre confiance !",
      ].join("\n"),
    );
  });
  it("vente à crédit : déjà payé et reste à payer", () => {
    const text = receiptText({ ...model, method: "credit", paid: 2500, remaining: 5000, customerName: "Awa" });
    expect(text).toContain(`Reste à payer : 5${NBSP}000${NBSP}F`);
    expect(text).toContain("Vente à crédit");
  });
  it("fidélité : remise fidélité et carte du client", () => {
    const m = { ...model, total: 6000, discount: 1000, loyaltyReward: true, customerName: "Aïda", loyalty: { stamps: 3, every: 10, rewards: 0, reward: 1000 } };
    const text = receiptText(m);
    expect(text).toContain(`Remise fidélité : −1${NBSP}000${NBSP}F`);
    expect(text).toContain("Carte fidélité : 3/10 achats");
    expect(receiptHtml(m)).toContain("Remise fidélité");
    const ready = receiptText({ ...m, loyalty: { stamps: 0, every: 10, rewards: 1, reward: 1000 } });
    expect(ready).toContain(`1${NBSP}000${NBSP}F offerts au prochain achat`);
    expect(receiptText({ ...m, cancelled: true })).not.toContain("Carte fidélité");
  });
  it("montant libre : une ligne « Vente »", () => {
    expect(receiptText({ ...model, lines: [], total: 2500, paid: 2500 })).toContain(`- Vente : 2${NBSP}500${NBSP}F`);
  });
  it("HTML : échappé, avec le total et l'état", () => {
    const html = receiptHtml({ ...model, shopName: "Chez <Awa>", cancelled: true });
    expect(html).toContain("CHEZ &lt;AWA&gt;");
    expect(html).not.toContain("<AWA>");
    expect(html).toContain("VENTE ANNULÉE");
    expect(html).toContain(`7${NBSP}500${NBSP}F`);
  });
});
