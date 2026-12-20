/** Plafond de crédit par client : règle, conseil, et lecture / écriture sur une vraie base. */
import { eq } from "drizzle-orm";

import { db } from "@/db/client";
import { customers, outbox } from "@/db/schema";
import { createCustomer, customerCredit, recordCreditSale, recordPayment, setCustomerCreditLimit } from "@/data/debts";
import { creditAllowed, creditOf, customerCreditCheck, suggestedLimit } from "@/domain/customerCredit";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const base = { limit: 30_000, owed: 15_000, daysLate: 0, biggestPaid: 0 };

describe("customerCreditCheck", () => {
  it("sous le plafond : indique ce qu'il peut encore prendre", () => {
    expect(customerCreditCheck(base, 10_000, "seller")).toEqual({ status: "ok", after: 25_000, over: 0, room: 5_000 });
    expect(customerCreditCheck(base, 15_000, "seller").status).toBe("ok"); // pile le plafond
  });

  it("au-dessus : le patron et le gérant confirment, le vendeur est bloqué", () => {
    expect(customerCreditCheck(base, 25_000, "owner")).toEqual({ status: "over", after: 40_000, over: 10_000, room: 0 });
    expect(customerCreditCheck(base, 25_000, "manager").status).toBe("over");
    expect(customerCreditCheck(base, 25_000, "seller").status).toBe("block");
    expect(creditAllowed("over", false)).toBe(false);
    expect(creditAllowed("over", true)).toBe(true);
    expect(creditAllowed("block", true)).toBe(false);
  });

  it("retard de paiement : on prévient ; sans plafond, rien d'autre", () => {
    expect(customerCreditCheck({ ...base, daysLate: 4 }, 1_000, "seller").status).toBe("late");
    expect(customerCreditCheck({ ...base, limit: null }, 900_000, "seller")).toEqual({ status: "ok", after: 915_000, over: 0, room: null });
    // Déjà au-dessus mais montant pas encore tapé : pas de blocage tant qu'on n'ajoute rien.
    expect(customerCreditCheck({ ...base, owed: 40_000 }, 0, "seller").status).toBe("ok");
  });
});

it("plafond conseillé : 1,5 fois la plus grosse dette remboursée, arrondi à 5 000 F", () => {
  expect(suggestedLimit(0)).toBeNull();
  expect(suggestedLimit(20_000)).toBe(30_000);
  expect(suggestedLimit(12_000)).toBe(20_000);
});

it("creditOf : reste dû, plus vieux retard, plus grosse dette remboursée", () => {
  const rows = [
    { amountInitial: 25_000, amountRemaining: 15_000, dueDate: "2026-12-08" },
    { amountInitial: 5_000, amountRemaining: 5_000, dueDate: "2026-12-18" },
    { amountInitial: 8_000, amountRemaining: 0, dueDate: "2026-11-01" },
    { amountInitial: 3_000, amountRemaining: 0, dueDate: null },
    { amountInitial: 2_000, amountRemaining: 2_000, dueDate: "2027-01-10" },
  ];
  expect(creditOf(null, rows, "2026-12-20")).toEqual({ limit: null, owed: 22_000, daysLate: 12, biggestPaid: 8_000 });
});

describe("sur une vraie base", () => {
  beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

  it("fixe, lit et retire le plafond (seule la colonne du plafond part au serveur)", () => {
    const awa = createCustomer({ shopId: "s", name: "Awa", phone: null, smsConsent: false });
    recordCreditSale({ shopId: "s", customerId: awa, amount: 20_000, dueDate: "2026-12-10" });
    recordPayment({ shopId: "s", customerId: awa, amount: 20_000, method: "cash" });
    recordCreditSale({ shopId: "s", customerId: awa, amount: 6_000, dueDate: "2026-12-15" });

    setCustomerCreditLimit(awa, 30_000);
    expect(customerCredit(awa, "2026-12-20")).toEqual({ limit: 30_000, owed: 6_000, daysLate: 5, biggestPaid: 20_000 });
    const sent = db.select().from(outbox).all().filter((o) => o.tableName === "customers").at(-1)!;
    expect(sent.fields).toEqual(["credit_limit"]);
    expect(sent.payload.credit_limit).toBe(30_000);

    setCustomerCreditLimit(awa, null);
    expect(db.select().from(customers).where(eq(customers.id, awa)).get()?.creditLimit).toBeNull();
  });
});
