/** Formule de l'abonnement lue hors ligne. */
import { daysLeft, isPremium, yearlySaving } from "@/domain/subscription";

const NOW = new Date("2026-11-29T10:00:00Z");

it("premium tant que la période n'est pas terminée", () => {
  expect(isPremium(null, NOW)).toBe(false);
  expect(isPremium({ plan: "free", current_period_end: null }, NOW)).toBe(false);
  expect(isPremium({ plan: "premium", current_period_end: "2026-12-29T10:00:00Z" }, NOW)).toBe(true);
  expect(isPremium({ plan: "premium", current_period_end: "2026-11-29T09:59:59Z" }, NOW)).toBe(false);
});

it("jours restants arrondis au-dessus, jamais négatifs", () => {
  expect(daysLeft("2026-11-30T09:00:00Z", NOW)).toBe(1);
  expect(daysLeft("2026-12-29T10:00:00Z", NOW)).toBe(30);
  expect(daysLeft("2026-11-01T00:00:00Z", NOW)).toBe(0);
  expect(daysLeft(null, NOW)).toBe(0);
});

it("économie de l'abonnement annuel", () => {
  expect(yearlySaving({ month: 2000, year: 20000 })).toBe(4000);
  expect(yearlySaving({ month: 1000, year: 15000 })).toBe(0);
});
