/** Carnet de dettes sur une vraie base SQLite : vente à crédit, paiements, annulation, rappels. */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { customers, debts, outbox, payments, products, reminders, sales } from "@/db/schema";
import {
  cancelPayments,
  createCustomer,
  customerRemaining,
  logWhatsAppReminder,
  recordCreditSale,
  recordPayment,
  refreshLateLocal,
  requestSmsReminder,
  setSmsConsent,
} from "@/data/debts";
import { groupByCustomer } from "@/data/debtsQueries";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";
const debtOf = (id: string) => db.select().from(debts).where(eq(debts.id, id)).get()!;

beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

describe("vente à crédit", () => {
  it("crée la vente « credit » et la dette ensemble", () => {
    const awa = createCustomer({ shopId: SHOP, name: " Awa Ndiaye ", phone: "+221771234567", smsConsent: true });
    const { saleId, debtId } = recordCreditSale({ shopId: SHOP, customerId: awa, amount: 25000, dueDate: "2099-06-10" });
    expect(db.select().from(sales).where(eq(sales.id, saleId)).get()).toMatchObject({ paymentMethod: "credit", customerId: awa, total: 25000 });
    expect(debtOf(debtId)).toMatchObject({ saleId, amountInitial: 25000, amountRemaining: 25000, status: "open" });
    expect(db.select().from(customers).where(eq(customers.id, awa)).get()).toMatchObject({ name: "Awa Ndiaye", smsConsent: true });
    expect(db.select().from(outbox).all().map((o) => o.tableName)).toEqual(["customers", "sales", "debts"]);
  });

  it("par produit : le stock baisse aussi", () => {
    db.insert(products).values({ id: "riz", shopId: SHOP, name: "Riz", sellPrice: 2500, stockQty: 10 }).run();
    const c = createCustomer({ shopId: SHOP, name: "Omar", phone: null, smsConsent: true });
    const { debtId } = recordCreditSale({
      shopId: SHOP, customerId: c, amount: 0, dueDate: null,
      lines: [{ productId: "riz", label: "Riz", qty: 4, unitPrice: 2500, unitCost: 2000 }],
    });
    expect(debtOf(debtId).amountInitial).toBe(10000);
    expect(db.select().from(products).where(eq(products.id, "riz")).get()?.stockQty).toBe(6);
    // Pas de numéro : le consentement SMS n'a pas de sens, il reste faux.
    expect(db.select().from(customers).where(eq(customers.id, c)).get()?.smsConsent).toBe(false);
  });
});

describe("paiement reçu (maquette 16)", () => {
  it("paiement partiel, puis « Tout payer » → Dette soldée", () => {
    const awa = createCustomer({ shopId: SHOP, name: "Awa", phone: null, smsConsent: false });
    const { debtId } = recordCreditSale({ shopId: SHOP, customerId: awa, amount: 25000, dueDate: "2099-06-10" });
    expect(recordPayment({ shopId: SHOP, customerId: awa, amount: 10000, method: "wave" }).remaining).toBe(15000);
    expect(debtOf(debtId)).toMatchObject({ amountRemaining: 15000, status: "partial" });
    const result = recordPayment({ shopId: SHOP, customerId: awa, amount: 15000, method: "cash" });
    expect(result.remaining).toBe(0);
    expect(debtOf(debtId)).toMatchObject({ amountRemaining: 0, status: "paid" });
    // Les montants recalculés ne partent pas au serveur : seuls les paiements sont envoyés.
    expect(db.select().from(outbox).all().filter((o) => o.tableName === "payments")).toHaveLength(2);
  });

  it("un paiement est réparti sur plusieurs dettes, la plus ancienne d'abord", () => {
    const c = createCustomer({ shopId: SHOP, name: "Fatou", phone: null, smsConsent: false });
    const old = recordCreditSale({ shopId: SHOP, customerId: c, amount: 12000, dueDate: "2026-01-11" }).debtId;
    const recent = recordCreditSale({ shopId: SHOP, customerId: c, amount: 8000, dueDate: "2099-01-01" }).debtId;
    recordPayment({ shopId: SHOP, customerId: c, amount: 15000, method: "orange_money" });
    expect(debtOf(old)).toMatchObject({ amountRemaining: 0, status: "paid" });
    expect(debtOf(recent)).toMatchObject({ amountRemaining: 5000, status: "partial" });
    expect(customerRemaining(c)).toBe(5000);
  });

  it("annuler le paiement rend la dette à payer", () => {
    const c = createCustomer({ shopId: SHOP, name: "Ibrahima", phone: null, smsConsent: false });
    const { debtId } = recordCreditSale({ shopId: SHOP, customerId: c, amount: 8000, dueDate: "2099-01-01" });
    const { paymentIds } = recordPayment({ shopId: SHOP, customerId: c, amount: 8000, method: "cash" });
    cancelPayments(paymentIds);
    expect(debtOf(debtId)).toMatchObject({ amountRemaining: 8000, status: "open" });
    cancelPayments(paymentIds); // deux fois : sans effet
    expect(db.select().from(payments).all()).toHaveLength(2);
  });

  it("refuse un paiement sans dette ou nul", () => {
    const c = createCustomer({ shopId: SHOP, name: "X", phone: null, smsConsent: false });
    expect(() => recordPayment({ shopId: SHOP, customerId: c, amount: 1000, method: "cash" })).toThrow();
    expect(() => recordPayment({ shopId: SHOP, customerId: c, amount: 0, method: "cash" })).toThrow();
  });
});

describe("retards et rappels", () => {
  it("les dettes à échéance dépassée passent « en retard » même sans réseau", () => {
    const c = createCustomer({ shopId: SHOP, name: "Awa", phone: null, smsConsent: false });
    const { debtId } = recordCreditSale({ shopId: SHOP, customerId: c, amount: 15000, dueDate: "2026-06-10" });
    refreshLateLocal(SHOP, "2026-06-11");
    expect(debtOf(debtId).status).toBe("late");
  });

  it("WhatsApp est journalisé comme envoyé ; le SMS attend le serveur", () => {
    const c = createCustomer({ shopId: SHOP, name: "Awa", phone: "+221771234567", smsConsent: true });
    const { debtId } = recordCreditSale({ shopId: SHOP, customerId: c, amount: 15000, dueDate: null });
    logWhatsAppReminder(SHOP, debtId);
    requestSmsReminder(SHOP, debtId);
    const rows = db.select().from(reminders).all();
    expect(rows.map((r) => [r.channel, r.status])).toEqual([["whatsapp", "sent"], ["sms", "pending"]]);
    expect(debtOf(debtId).lastReminderAt).not.toBeNull();
  });

  it("le consentement SMS est horodaté et révocable", () => {
    const c = createCustomer({ shopId: SHOP, name: "Awa", phone: "+221771234567", smsConsent: false });
    setSmsConsent(c, true);
    expect(db.select().from(customers).where(eq(customers.id, c)).get()?.smsConsentAt).not.toBeNull();
    setSmsConsent(c, false);
    expect(db.select().from(customers).where(eq(customers.id, c)).get()).toMatchObject({ smsConsent: false, smsConsentAt: null });
    const last = db.select().from(outbox).all().at(-1)!;
    expect(last.fields).toEqual(["sms_consent", "sms_consent_at"]);
  });
});

describe("liste par client", () => {
  it("la part déjà remboursée ne compte que les dettes pas encore soldées", () => {
    const [awa] = groupByCustomer([
      { customerId: "a", name: "Awa", phone: null, remaining: 4000, initial: 10000, dueDate: null, status: "partial" },
      { customerId: "a", name: "Awa", phone: null, remaining: 0, initial: 8000, dueDate: null, status: "paid" },
    ]);
    expect([awa!.remaining, awa!.initial]).toEqual([4000, 10000]);
  });

  it("une ligne par client, en retard d'abord", () => {
    const rows = groupByCustomer([
      { customerId: "o", name: "Omar", phone: null, remaining: 10000, dueDate: "2026-06-28", status: "open" },
      { customerId: "a", name: "Awa", phone: null, remaining: 15000, dueDate: "2026-06-10", status: "late" },
      { customerId: "a", name: "Awa", phone: null, remaining: 5000, dueDate: "2026-06-20", status: "partial" },
      { customerId: "m", name: "Moussa", phone: null, remaining: 0, dueDate: "2026-06-01", status: "paid" },
    ]);
    expect(rows.map((r) => [r.name, r.remaining, r.status, r.nextDue])).toEqual([
      ["Awa", 20000, "late", "2026-06-10"],
      ["Omar", 10000, "open", "2026-06-28"],
      ["Moussa", 0, "paid", null],
    ]);
  });
});
