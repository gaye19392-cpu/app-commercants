import { contributionId, currentRound, dueDates, lateContributions, recapText, roundSummary, type Member } from "@/domain/tontine";

const members: Member[] = [
  { id: "m-awa", name: "Awa", phone: "+221771234567", turnOrder: 1 },
  { id: "m-fatou", name: "Fatou", phone: null, turnOrder: 2 },
  { id: "m-mariama", name: "Mariama", phone: null, turnOrder: 3 },
];

describe("calendrier", () => {
  it("hebdomadaire et quotidien", () => {
    expect(dueDates("2026-11-02", "weekly", 3)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(dueDates("2026-12-30", "daily", 3)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });
  it("mensuel : le 31 devient le dernier jour des mois plus courts", () => {
    expect(dueDates("2026-01-31", "monthly", 4)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  });
  it("tour en cours", () => {
    const dates = dueDates("2026-11-02", "weekly", 3);
    expect(currentRound(dates, "2026-10-30")).toBe(1); // pas encore commencé
    expect(currentRound(dates, "2026-11-10")).toBe(2);
    expect(currentRound(dates, "2027-01-01")).toBe(3);
  });
});

describe("tours et retards", () => {
  const dates = dueDates("2026-11-02", "weekly", 3);
  it("bénéficiaire, cagnotte et cotisations du tour", () => {
    const s = roundSummary(2, dates, members, 5000, [{ memberId: "m-awa", roundNo: 2 }], "2026-11-12");
    expect(s.beneficiary?.name).toBe("Fatou");
    expect([s.pot, s.collected, s.paidCount]).toEqual([15000, 5000, 1]);
    expect(s.members.map((m) => m.status)).toEqual(["paid", "late", "late"]);
  });
  it("le jour de l'échéance, personne n'est encore en retard", () => {
    const s = roundSummary(2, dates, members, 5000, [], "2026-11-09");
    expect(s.members.every((m) => m.status === "due")).toBe(true);
  });
  it("retards de tous les tours passés", () => {
    const late = lateContributions(dates, members, [{ memberId: "m-awa", roundNo: 1 }, { memberId: "m-fatou", roundNo: 1 }], "2026-11-10");
    expect(late.map((l) => `${l.member.name}:${l.round}`)).toEqual(["Mariama:1", "Awa:2", "Fatou:2", "Mariama:2"]);
  });
});

describe("identifiant de cotisation", () => {
  it("stable, différent par tour, au format UUID", () => {
    const a = contributionId("m-awa", 1);
    expect(a).toBe(contributionId("m-awa", 1));
    expect(a).not.toBe(contributionId("m-awa", 2));
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

it("récapitulatif pour le groupe WhatsApp", () => {
  const dates = dueDates("2026-11-02", "weekly", 3);
  const s = roundSummary(1, dates, members, 5000, [{ memberId: "m-awa", roundNo: 1 }], "2026-11-03");
  expect(recapText({ name: "Marché Tilène", summary: s, total: 3, amountLabel: (n) => `${n} F`, dayLabel: (d) => d })).toBe(
    ["Tontine Marché Tilène — tour 1/3 (2026-11-02)", "Bénéficiaire : Awa", "Collecté : 5000 F sur 15000 F (1/3)", "✅ Awa", "❗ Fatou", "❗ Mariama"].join("\n"),
  );
});
