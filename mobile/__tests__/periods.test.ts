import { fillSeries, initials, last7Days, periodRange, profitChange, yesterdayRange } from "@/domain/periods";

const SAT = new Date("2026-11-28T15:30:00Z"); // samedi

describe("périodes (heure de Dakar = UTC)", () => {
  it("jour, semaine (lundi → dimanche) et mois", () => {
    expect(periodRange("day", SAT)).toEqual({ start: "2026-11-28T00:00:00.000Z", end: "2026-11-29T00:00:00.000Z" });
    expect(periodRange("week", SAT)).toEqual({ start: "2026-11-23T00:00:00.000Z", end: "2026-11-30T00:00:00.000Z" });
    expect(periodRange("month", SAT)).toEqual({ start: "2026-11-01T00:00:00.000Z", end: "2026-12-01T00:00:00.000Z" });
    expect(periodRange("month", new Date("2026-12-31T23:00:00Z")).end).toBe("2027-01-01T00:00:00.000Z");
  });

  it("le dimanche appartient à la semaine commencée le lundi précédent", () => {
    expect(periodRange("week", new Date("2026-11-29T10:00:00Z")).start).toBe("2026-11-23T00:00:00.000Z");
  });

  it("7 derniers jours avec les initiales de la maquette", () => {
    const days = last7Days(SAT);
    expect(days.map((d) => d.initial).join(" ")).toBe("D L M M J V S");
    expect(days[6]!.date).toBe("2026-11-28");
    expect(days[0]!.date).toBe("2026-11-22");
  });

  it("les jours sans vente valent 0", () => {
    const filled = fillSeries(last7Days(SAT), [{ day: "2026-11-28", total: 42000 }], [{ day: "2026-11-27", total: 4000 }]);
    expect(filled[6]).toMatchObject({ sales: 42000, expenses: 0 });
    expect(filled[5]).toMatchObject({ sales: 0, expenses: 4000 });
  });

  it("la veille, même au passage d'un mois", () => {
    expect(yesterdayRange(SAT)).toEqual({ start: "2026-11-27T00:00:00.000Z", end: "2026-11-28T00:00:00.000Z" });
    expect(yesterdayRange(new Date("2026-12-01T08:00:00Z")).start).toBe("2026-11-30T00:00:00.000Z");
  });

  it("évolution du bénéfice par rapport à hier", () => {
    expect(profitChange(12000, 10000)).toEqual({ percent: 20, up: true });
    expect(profitChange(7500, 10000)).toEqual({ percent: 25, up: false });
    expect(profitChange(10000, 10000)).toEqual({ percent: 0, up: true });
    expect(profitChange(-2000, 4000)).toEqual({ percent: 150, up: false });
    // Pas de base utile : pas de pourcentage.
    expect(profitChange(5000, 0)).toBeNull();
    expect(profitChange(5000, -1000)).toBeNull();
  });

  it("initiales des clients", () => {
    expect(initials("Awa Diop")).toBe("AD");
    expect(initials("  Mamadou Lamine  Ndiaye ")).toBe("MN");
    expect(initials("moussa")).toBe("MO");
    expect(initials("")).toBe("?");
  });
});
