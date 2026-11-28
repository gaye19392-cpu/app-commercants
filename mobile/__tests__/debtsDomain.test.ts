import {
  addDays,
  allocatePayment,
  bucketTotals,
  computeDebtState,
  reminderText,
  whatsappLink,
  worstStatus,
} from "@/domain/debts";

const TODAY = "2026-06-15";

describe("computeDebtState (mêmes cas que backend/tests/test_debt_rules.py)", () => {
  it.each([
    [25000, 0, "2026-06-20", [25000, "open"]],
    [25000, 10000, "2026-06-20", [15000, "partial"]],
    [25000, 10000, "2026-06-10", [15000, "late"]],
    [25000, 0, "2026-06-14", [25000, "late"]],
    [25000, 0, TODAY, [25000, "open"]],
    [25000, 25000, "2026-06-10", [0, "paid"]],
    [25000, 30000, null, [0, "paid"]],
    [25000, 0, null, [25000, "open"]],
  ] as const)("%d, payé %d, échéance %s → %o", (initial, paid, due, [remaining, status]) => {
    expect(computeDebtState(initial, paid, due, TODAY)).toEqual({ remaining, status });
  });
});

describe("allocatePayment", () => {
  const debts = [
    { id: "b", remaining: 10000, dueDate: "2026-06-20", createdAt: "2026-06-01" },
    { id: "a", remaining: 15000, dueDate: "2026-06-10", createdAt: "2026-06-05" },
    { id: "c", remaining: 5000, dueDate: null, createdAt: "2026-05-01" },
  ];
  it("paie d'abord l'échéance la plus ancienne", () => {
    expect(allocatePayment(20000, debts)).toEqual([
      { debtId: "a", amount: 15000 },
      { debtId: "b", amount: 5000 },
    ]);
  });
  it("« Tout payer » solde toutes les dettes, sans échéance en dernier", () => {
    expect(allocatePayment(30000, debts).map((p) => p.debtId)).toEqual(["a", "b", "c"]);
  });
  it("ne dépasse jamais le reste à payer", () => {
    const parts = allocatePayment(99999, debts);
    expect(parts.reduce((s, p) => s + p.amount, 0)).toBe(30000);
  });
});

describe("liste des dettes", () => {
  it("pire statut d'un client", () => {
    expect(worstStatus(["paid", "partial", "late"])).toBe("late");
    expect(worstStatus(["paid", "open"])).toBe("open");
    expect(worstStatus(["paid"])).toBe("paid");
  });
  it("répartition en retard / cette semaine / plus tard (maquette 14)", () => {
    expect(
      bucketTotals(
        [
          { remaining: 15000, dueDate: "2026-06-10", status: "late" },
          { remaining: 20000, dueDate: addDays(TODAY, 3), status: "partial" },
          { remaining: 10000, dueDate: "2026-06-28", status: "open" },
          { remaining: 0, dueDate: "2026-06-01", status: "paid" },
        ],
        TODAY,
      ),
    ).toEqual({ total: 45000, late: 15000, thisWeek: 20000, later: 10000 });
  });
});

describe("rappels", () => {
  it("message identique au SMS du serveur", () => {
    expect(reminderText("Awa", "Boutique Moussa", 15000)).toBe(
      "Bonjour Awa, c'est Boutique Moussa. Petit rappel : il reste 15 000 F à payer. Merci et bonne journée !",
    );
  });
  it("lien WhatsApp sans « + » et avec le texte encodé", () => {
    expect(whatsappLink("+221771234567", "Bonjour Awa")).toBe("https://wa.me/221771234567?text=Bonjour%20Awa");
  });
});
