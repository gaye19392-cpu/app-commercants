/** Résumé du jour par employé : regroupement, moyens de paiement, message WhatsApp, rappel. */
import i18next, { type TFunction } from "i18next";

import { dayBounds, methodsLine, staffSummary, summaryMessage, type SummarySale } from "@/domain/staffSummary";
import { formatAmount } from "@/lib/format";
import { routeFor } from "@/lib/notifications";
import fr from "@/i18n/fr.json";

jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/api", () => ({ api: {} }));
jest.mock("@/store/session", () => ({ useSession: { getState: () => ({ demo: false }) }, deviceId: () => "d" }));
jest.mock("@/lib/storage", () => ({ kvStorage: { getItem: jest.fn(), setItem: jest.fn() } }));

let t: TFunction;
beforeAll(async () => {
  const inst = i18next.createInstance();
  await inst.init({ lng: "fr", resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });
  t = inst.t;
});

const owner = { id: "boss", name: "Moussa Diop", role: "owner" as const };
const members = [
  { user_id: "awa", name: "Awa Ndiaye", role: "seller" as const },
  { user_id: "ibou", name: "Ibrahima Fall", role: "manager" as const },
];
const sales: SummarySale[] = [
  { id: "1", createdBy: "awa", total: 10_000, method: "cash" },
  { id: "2", createdBy: "awa", total: 25_000, method: "wave" },
  { id: "3", createdBy: "awa", total: 8_000, method: "mixed", parts: [{ method: "cash", amount: 5_000 }] },
  { id: "4", createdBy: null, total: 4_000, method: "orange_money" },
  { id: "5", createdBy: "boss", total: 6_000, method: "credit" },
  { id: "6", createdBy: "gone", total: 2_000, method: "cash" },
];

describe("staffSummary", () => {
  const s = staffSummary(sales, owner, members);

  it("additionne par personne ; sans auteur = le patron ; employés d'abord, patron à la fin", () => {
    expect(s.people.map((p) => [p.id, p.count, p.total])).toEqual([
      ["awa", 3, 43_000],
      ["gone", 1, 2_000],
      ["ibou", 0, 0],
      ["boss", 2, 10_000],
    ]);
    expect(s.people.at(-1)!.me).toBe(true);
    expect(s.people.find((p) => p.id === "gone")!.former).toBe(true);
    expect(s.count).toBe(6);
    expect(s.total).toBe(55_000);
  });

  it("répartit par moyen, la part non payée d'une vente mixte va au crédit", () => {
    expect(s.people[0]!.byMethod).toEqual({ cash: 15_000, wave: 25_000, orange_money: 0, credit: 3_000 });
    expect(s.byMethod).toEqual({ cash: 17_000, wave: 25_000, orange_money: 4_000, credit: 9_000 });
  });

  it("une équipe sans vente apparaît quand même", () => {
    const empty = staffSummary([], owner, members);
    expect(empty.people).toHaveLength(3);
    expect(empty.total).toBe(0);
  });
});

it("dayBounds : aujourd'hui et hier, à l'heure de Dakar (UTC)", () => {
  const now = new Date("2026-12-19T21:30:00Z");
  expect(dayBounds(0, now)).toEqual({ start: "2026-12-19T00:00:00.000Z", end: "2026-12-20T00:00:00.000Z", date: "2026-12-19" });
  expect(dayBounds(-1, now).date).toBe("2026-12-18");
});

it("message WhatsApp : boutique, chaque personne avec le détail, total et crédit", () => {
  const summary = staffSummary(sales, owner, members);
  const msg = summaryMessage(t, { shop: "Boutique Moussa", dayLabel: "19 déc.", summary, meName: "Moi" });
  const lines = msg.split("\n");
  expect(lines[0]).toBe("*Boutique Moussa*");
  expect(lines[1]).toBe("Ventes du 19 déc.");
  expect(msg).toContain(`• Awa Ndiaye : 3 ventes · ${formatAmount(43_000)}`);
  expect(msg).toContain(`   Espèces ${formatAmount(15_000)} · Wave ${formatAmount(25_000)} · Crédit ${formatAmount(3_000)}`);
  expect(msg).toContain(`• Autre employé : 1 vente · ${formatAmount(2_000)}`);
  expect(msg).toContain("• Ibrahima Fall : aucune vente");
  expect(msg).toContain(`• Moi : 2 ventes · ${formatAmount(10_000)}`);
  expect(msg).toContain(`*Total : 6 ventes · ${formatAmount(55_000)}*`);
  expect(msg).toContain(`Dont à crédit : ${formatAmount(9_000)}`);
  expect(lines.at(-1)).toBe("Envoyé avec Mon Commerce");
});

it("detail des moyens : vide quand rien n'a été vendu", () => {
  expect(methodsLine(t, { cash: 0, wave: 0, orange_money: 0, credit: 0 })).toBe("");
});

it("la notification du soir ouvre le résumé", () => {
  expect(routeFor({ type: "staff_summary" })).toEqual({ pathname: "/employees/summary" });
});
