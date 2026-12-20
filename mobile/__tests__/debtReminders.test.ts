/** Rappels de dettes : liste du jour, message WhatsApp, effet des rappels, et lecture sur une vraie base. */
import { createCustomer, logWhatsAppReminder, recordCreditSale, recordPayment } from "@/data/debts";
import { loadDebtReminders } from "@/data/debtReminders";
import { addDays, todayIso } from "@/domain/debts";
import { localPhone, reminderEffect, reminderList, reminderMessage, type OpenDebtRow } from "@/domain/debtReminders";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const TODAY = "2026-12-20";
const debt = (over: Partial<OpenDebtRow>): OpenDebtRow => ({
  id: "d1", customerId: "c1", name: "Awa Ndiaye", phone: "+221771234567", remaining: 10000,
  dueDate: "2026-12-15", createdAt: "2026-12-01T10:00:00Z", ...over,
});

describe("reminderList", () => {
  it("classe en retard / bientôt / déjà relancés", () => {
    const rows = [
      debt({ id: "a", customerId: "awa", dueDate: "2026-12-15", remaining: 10000 }),
      debt({ id: "a2", customerId: "awa", dueDate: "2026-12-18", remaining: 5000 }),
      debt({ id: "o", customerId: "omar", name: "Omar", dueDate: "2026-12-05", remaining: 3000 }),
      debt({ id: "f", customerId: "fatou", name: "Fatou", dueDate: "2026-12-21", remaining: 2000 }),
      debt({ id: "m", customerId: "moussa", name: "Moussa", dueDate: "2026-12-10", remaining: 8000 }),
      debt({ id: "l", customerId: "loin", name: "Loin", dueDate: "2027-01-30" }),
      debt({ id: "n", customerId: "sansdate", name: "Sans date", dueDate: null }),
    ];
    const res = reminderList(rows, [{ customerId: "moussa", at: "2026-12-19T09:00:00Z" }, { customerId: "omar", at: "2026-12-10T09:00:00Z" }], TODAY);
    expect(res.toRemind.map((c) => c.customerId)).toEqual(["omar", "awa"]);
    expect(res.toRemind[1]).toMatchObject({ remaining: 15000, dueDate: "2026-12-15", daysLate: 5, debtId: "a", kind: "late", lastReminderAt: null });
    expect(res.toRemind[0]!.lastReminderAt).toBe("2026-12-10T09:00:00Z");
    expect(res.soon.map((c) => c.customerId)).toEqual(["fatou"]);
    expect(res.done.map((c) => c.customerId)).toEqual(["moussa"]);
    expect(res.lateTotal).toBe(18000);
  });

  it("relance à nouveau après 3 jours", () => {
    const rows = [debt({})];
    expect(reminderList(rows, [{ customerId: "c1", at: "2026-12-18T08:00:00Z" }], TODAY).done).toHaveLength(1);
    expect(reminderList(rows, [{ customerId: "c1", at: "2026-12-17T08:00:00Z" }], TODAY).toRemind).toHaveLength(1);
  });
});

describe("message WhatsApp", () => {
  const base = { name: "Awa Ndiaye", shop: "Boutique Fallou", remaining: 15000, dueDate: "2026-12-12", daysLate: 8, kind: "late" as const, payNumber: null, tone: "gentle" as const, lang: "fr" as const };

  it("numéro local lisible", () => {
    expect(localPhone("+221771234567")).toBe("77 123 45 67");
    expect(localPhone("771234567")).toBe("77 123 45 67");
    expect(localPhone("+33612345678")).toBe("+33612345678");
  });

  it("gentil, en français, avec le numéro pour payer", () => {
    expect(reminderMessage({ ...base, payNumber: "+221781112233" })).toBe(
      "Bonjour Awa, c'est Boutique Fallou. Petit rappel : il reste 15 000 F à payer (prévu le 12 déc.). Vous pouvez payer par Wave ou Orange Money au 78 111 22 33. Merci et bonne journée !",
    );
  });

  it("ferme, et « bientôt à payer »", () => {
    expect(reminderMessage({ ...base, tone: "firm" })).toContain("il y a 8 jours. Merci de le régler aujourd'hui. Merci.");
    expect(reminderMessage({ ...base, kind: "soon", daysLate: 0, dueDate: "2026-12-21" })).toContain("15 000 F sont à régler le 21 déc.");
  });

  it("en wolof", () => {
    const msg = reminderMessage({ ...base, lang: "wo", payNumber: "781112233" });
    expect(msg).toMatch(/^Salaamaalekum Awa, Boutique Fallou la\./);
    expect(msg).toContain("15 000 F");
    expect(msg).toContain("12/12");
    expect(msg).toContain("78 111 22 33");
  });
});

describe("effet des rappels", () => {
  it("compte les clients qui paient dans les 7 jours après un rappel", () => {
    const reminders = [
      { customerId: "awa", at: "2026-12-10T09:00:00Z" },
      { customerId: "omar", at: "2026-12-01T09:00:00Z" },
      { customerId: "vieux", at: "2026-10-01T09:00:00Z" },
    ];
    const payments = [
      { customerId: "awa", amount: 5000, at: "2026-12-12T10:00:00Z" },
      { customerId: "awa", amount: 2000, at: "2026-12-09T10:00:00Z" }, // avant le rappel
      { customerId: "omar", amount: 3000, at: "2026-12-15T10:00:00Z" }, // trop tard
    ];
    expect(reminderEffect(reminders, payments, "2026-11-20")).toEqual({ reminded: 2, paid: 1, collected: 5000 });
  });
});

describe("sur une vraie base", () => {
  beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

  it("rappel envoyé puis paiement : le client passe en « déjà relancé » et compte dans l'effet", () => {
    const today = todayIso();
    const awa = createCustomer({ shopId: "s", name: "Awa", phone: "+221771234567", smsConsent: false });
    const omar = createCustomer({ shopId: "s", name: "Omar", phone: null, smsConsent: false });
    const { debtId } = recordCreditSale({ shopId: "s", customerId: awa, amount: 20000, dueDate: addDays(today, -6) });
    recordCreditSale({ shopId: "s", customerId: omar, amount: 4000, dueDate: addDays(today, -2) });

    let res = loadDebtReminders("s", today);
    expect(res.toRemind.map((c) => c.name)).toEqual(["Awa", "Omar"]);
    expect(res.lateTotal).toBe(24000);

    logWhatsAppReminder("s", debtId);
    recordPayment({ shopId: "s", customerId: awa, amount: 5000, method: "wave" });
    res = loadDebtReminders("s", today);
    expect(res.toRemind.map((c) => c.name)).toEqual(["Omar"]);
    expect(res.done[0]).toMatchObject({ name: "Awa", remaining: 15000 });
    expect(res.effect).toEqual({ reminded: 1, paid: 1, collected: 5000 });
  });
});
