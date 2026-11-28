/** Tontine sur une vraie base SQLite : création atomique, cotisations sans double comptage. */
import { db } from "@/db/client";
import { contributions, outbox, tontineMembers, tontines } from "@/db/schema";
import { createTontine, setContribution } from "@/data/tontines";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

beforeEach(() => {
  const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
  clearTables(sqlite);
  sqlite.exec("DELETE FROM tontines; DELETE FROM tontine_members; DELETE FROM contributions;");
});

const base = { shopId: "s1", name: "Marché Tilène", amount: 5000, frequency: "weekly" as const, startDate: "2026-11-02" };

it("crée la tontine et ses membres dans l'ordre des tours", () => {
  const id = createTontine({ ...base, members: [{ name: "Awa", phone: null }, { name: " ", phone: null }, { name: "Fatou", phone: "+221781234567" }] });
  expect(db.select().from(tontines).get()).toMatchObject({ id, contributionAmount: 5000, frequency: "weekly" });
  expect(db.select().from(tontineMembers).all().map((m) => [m.name, m.turnOrder])).toEqual([["Awa", 1], ["Fatou", 2]]);
  expect(db.select().from(outbox).all().map((o) => o.tableName)).toEqual(["tontines", "tontine_members", "tontine_members"]);
});

it("refuse une tontine sans nom, sans montant ou avec moins de 2 membres", () => {
  expect(() => createTontine({ ...base, name: "", members: [{ name: "A", phone: null }, { name: "B", phone: null }] })).toThrow("name_required");
  expect(() => createTontine({ ...base, amount: 0, members: [{ name: "A", phone: null }, { name: "B", phone: null }] })).toThrow("amount_required");
  expect(() => createTontine({ ...base, members: [{ name: "A", phone: null }] })).toThrow("members_required");
});

it("cocher deux fois la même cotisation ne crée qu'une ligne ; décocher la remet « due »", () => {
  createTontine({ ...base, members: [{ name: "Awa", phone: null }, { name: "Fatou", phone: null }] });
  const awa = db.select().from(tontineMembers).all()[0]!;
  const input = { shopId: "s1", memberId: awa.id, round: 1, amount: 5000, dueDate: "2026-11-02" };
  setContribution({ ...input, paid: true });
  setContribution({ ...input, paid: true });
  expect(db.select().from(contributions).all()).toHaveLength(1);
  setContribution({ ...input, paid: false });
  expect(db.select().from(contributions).get()).toMatchObject({ status: "due", paidAt: null });
  const last = db.select().from(outbox).all().at(-1)!;
  expect(last.fields).toEqual(["status", "paid_at"]);
});
