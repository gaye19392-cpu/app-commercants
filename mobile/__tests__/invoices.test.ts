/** Devis et factures : règles (domaine) et vente créée sur une vraie base SQLite. */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { customers, debts, invoices, products, saleItems, sales } from "@/db/schema";
import { acceptInvoice, cancelInvoice, createInvoice, invoiceFromQuote, nextInvoiceNumber, updateInvoice, type InvoiceInput } from "@/data/invoices";
import {
  amountInWords,
  invoiceError,
  invoiceHtml,
  invoiceState,
  invoiceText,
  nextNumber,
  parseItems,
  serializeItems,
  type InvoiceDoc,
} from "@/domain/invoices";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";

describe("règles", () => {
  it("écrit les montants en lettres", () => {
    expect(amountInWords(0)).toBe("zéro");
    expect(amountInWords(71)).toBe("soixante et onze");
    expect(amountInWords(80)).toBe("quatre-vingts");
    expect(amountInWords(91)).toBe("quatre-vingt-onze");
    expect(amountInWords(200)).toBe("deux cents");
    expect(amountInWords(1000)).toBe("mille");
    expect(amountInWords(80_000)).toBe("quatre-vingt mille");
    expect(amountInWords(125_500)).toBe("cent vingt-cinq mille cinq cents");
    expect(amountInWords(2_300_021)).toBe("deux millions trois cent mille vingt et un");
  });

  it("numéros, erreurs, état, lignes", () => {
    expect(nextNumber("quote", 2026, [])).toBe("D-2026-0001");
    expect(nextNumber("quote", 2026, ["D-2026-0009", "D-2025-0040", "F-2026-0100"])).toBe("D-2026-0010");
    expect(nextNumber("invoice", 2027, ["F-2026-0100"])).toBe("F-2027-0001");
    const line = { productId: null, label: "Pose", qty: 2, unitPrice: 5000 };
    expect(invoiceError({ customerName: " ", lines: [line], discount: 0 })).toBe("customer_required");
    expect(invoiceError({ customerName: "Awa", lines: [], discount: 0 })).toBe("lines_required");
    expect(invoiceError({ customerName: "Awa", lines: [{ ...line, label: "" }], discount: 0 })).toBe("line_invalid");
    expect(invoiceError({ customerName: "Awa", lines: [{ ...line, unitPrice: 0 }], discount: 0 })).toBe("total_invalid");
    expect(invoiceError({ customerName: "Awa", lines: [line], discount: 10000 })).toBe("discount_invalid");
    expect(invoiceError({ customerName: "Awa", lines: [line], discount: 500 })).toBeNull();
    expect(invoiceState({ kind: "quote", status: "open", dueOn: "2026-12-01" }, "2026-12-19")).toBe("expired");
    expect(invoiceState({ kind: "invoice", status: "open", dueOn: "2026-12-01" }, "2026-12-19")).toBe("late");
    expect(invoiceState({ kind: "invoice", status: "done", dueOn: "2026-12-01" }, "2026-12-19")).toBe("done");
    expect(parseItems(serializeItems([line]))).toEqual([line]);
    expect(parseItems("pas du json")).toEqual([]);
  });

  it("texte et PDF", () => {
    const doc: InvoiceDoc = {
      kind: "invoice", number: "F-2026-0001", issuedOn: "2026-12-19", dueOn: "2027-01-03", customerName: "Hôtel <Teranga>",
      customerPhone: "+221771234567", lines: [{ productId: null, label: "Pose", qty: 2, unitPrice: 5000 }], discount: 1000, total: 9000,
      note: null, state: "open", shopName: "Boutique Moussa", shopPlace: "Dakar", shopPhone: null, shopIds: "NINEA 123456789",
    };
    expect(invoiceText(doc)).toContain("Facture n° F-2026-0001 du 19/12/2026");
    expect(invoiceText(doc)).toContain("À payer avant le 03/01/2027");
    const html = invoiceHtml(doc);
    expect(html).toContain("Hôtel &lt;Teranga&gt;");
    expect(html).toContain("NINEA 123456789");
    expect(html).toContain("neuf mille francs CFA");
  });
});

describe("données", () => {
  beforeEach(() => {
    const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
    clearTables(sqlite);
    db.insert(products).values({ id: "ciment", shopId: SHOP, name: "Ciment 50 kg", sellPrice: 5000, buyPrice: 4200, stockQty: 40 }).run();
  });

  const input = (patch: Partial<InvoiceInput> = {}): InvoiceInput => ({
    shopId: SHOP,
    kind: "quote",
    customerId: null,
    customerName: "Chantier Ndiaye",
    customerPhone: "+221771112233",
    lines: [
      { productId: "ciment", label: "Ciment 50 kg", qty: 10, unitPrice: 5000 },
      { productId: null, label: "Livraison", qty: 1, unitPrice: 3000 },
    ],
    discount: 3000,
    issuedOn: "2026-12-19",
    dueOn: "2027-01-18",
    note: null,
    ...patch,
  });

  it("numérote, modifie, puis encaisse : vente, articles, stock", () => {
    const id = createInvoice(input());
    expect(nextInvoiceNumber(SHOP, "quote", "2026-12-20")).toBe("D-2026-0002");
    updateInvoice(id, input({ discount: 0 }));
    let inv = db.select().from(invoices).where(eq(invoices.id, id)).get()!;
    expect([inv.number, inv.total, inv.status]).toEqual(["D-2026-0001", 53000, "open"]);

    const saleId = acceptInvoice(id, "wave");
    expect(acceptInvoice(id, "cash")).toBe(saleId); // une seule vente
    const sale = db.select().from(sales).where(eq(sales.id, saleId)).get()!;
    expect([sale.total, sale.paymentMethod]).toEqual([53000, "wave"]);
    const items = db.select().from(saleItems).where(eq(saleItems.saleId, saleId)).all();
    expect(items.map((i) => [i.productId, i.qty, i.unitCost])).toEqual([["ciment", 10, 4200], [null, 1, 0]]);
    expect(db.select().from(products).where(eq(products.id, "ciment")).get()!.stockQty).toBe(30);
    inv = db.select().from(invoices).where(eq(invoices.id, id)).get()!;
    expect([inv.status, inv.saleId]).toEqual(["done", saleId]);
    // Un document accepté ne change plus.
    updateInvoice(id, input({ customerName: "Autre" }));
    expect(db.select().from(invoices).where(eq(invoices.id, id)).get()!.customerName).toBe("Chantier Ndiaye");
  });

  it("à crédit : client créé (ou retrouvé par son numéro) et dette avec l'échéance", () => {
    db.insert(customers).values({ id: "c1", shopId: SHOP, name: "M. Ndiaye", phone: "+221771112233" }).run();
    const id = createInvoice(input({ kind: "invoice", dueOn: "2099-01-31" }));
    const saleId = acceptInvoice(id, "credit");
    const debt = db.select().from(debts).where(eq(debts.saleId, saleId)).get()!;
    expect([debt.customerId, debt.amountInitial, debt.dueDate]).toEqual(["c1", 50000, "2099-01-31"]);
    expect(db.select().from(sales).where(eq(sales.id, saleId)).get()!.discount).toBe(3000);
  });

  it("le devis devient une facture ; annuler", () => {
    const quote = createInvoice(input());
    const inv = invoiceFromQuote(quote);
    const row = db.select().from(invoices).where(eq(invoices.id, inv)).get()!;
    expect([row.kind, row.total, row.customerName]).toEqual(["invoice", 50000, "Chantier Ndiaye"]);
    expect(row.number).toMatch(/^F-\d{4}-0001$/);
    expect(row.note).toContain("D-2026-0001");
    expect(db.select().from(invoices).where(eq(invoices.id, quote)).get()!.status).toBe("done");
    cancelInvoice(inv);
    expect(db.select().from(invoices).where(eq(invoices.id, inv)).get()!.status).toBe("cancelled");
    expect(() => acceptInvoice(inv, "cash")).toThrow("closed");
  });
});
