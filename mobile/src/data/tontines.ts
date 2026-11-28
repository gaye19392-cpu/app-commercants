/** Tontine (module 7) : écritures locales hors ligne et lectures en direct. */
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { saveLocal, saveManyLocal, type LocalWrite } from "@/db/local";
import { contributions, tontineMembers, tontines } from "@/db/schema";
import { contributionId, dueDates, type Frequency } from "@/domain/tontine";
import { newId, nowIso } from "@/lib/ids";
import { deviceId } from "@/store/session";

export function createTontine(input: {
  shopId: string;
  name: string;
  amount: number;
  frequency: Frequency;
  startDate: string;
  members: { name: string; phone: string | null }[];
}): string {
  const name = input.name.trim();
  const members = input.members.filter((m) => m.name.trim());
  if (!name) throw new Error("name_required");
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error("amount_required");
  if (members.length < 2) throw new Error("members_required");
  const id = newId();
  const device = deviceId();
  const writes: LocalWrite[] = [
    {
      table: "tontines",
      row: { id, shopId: input.shopId, name, contributionAmount: input.amount, frequency: input.frequency, startDate: input.startDate, status: "active", deviceId: device },
    },
    ...members.map<LocalWrite>((m, i) => ({
      table: "tontine_members",
      row: { id: newId(), shopId: input.shopId, tontineId: id, name: m.name.trim(), phone: m.phone, turnOrder: i + 1, deviceId: device },
    })),
  ];
  saveManyLocal(writes);
  return id;
}

/** Cocher / décocher la cotisation d'un membre pour un tour. */
export function setContribution(input: {
  shopId: string;
  memberId: string;
  round: number;
  amount: number;
  dueDate: string;
  paid: boolean;
}): void {
  const id = contributionId(input.memberId, input.round);
  const existing = db.select().from(contributions).where(eq(contributions.id, id)).get();
  saveLocal(
    "contributions",
    {
      id,
      shopId: input.shopId,
      memberId: input.memberId,
      roundNo: input.round,
      amount: input.amount,
      dueDate: input.dueDate,
      status: input.paid ? "paid" : "due",
      paidAt: input.paid ? nowIso() : null,
      deviceId: deviceId(),
    },
    existing ? { changedFields: ["status", "paidAt"], baseVersion: existing.version } : {},
  );
}

export function useTontines(shopId: string) {
  const list = useLiveQuery(
    db.select().from(tontines).where(and(eq(tontines.shopId, shopId), isNull(tontines.deletedAt))).orderBy(asc(tontines.name)),
    [shopId],
  ).data;
  const members = useLiveQuery(
    db.select().from(tontineMembers).where(and(eq(tontineMembers.shopId, shopId), isNull(tontineMembers.deletedAt))),
    [shopId],
  ).data;
  const paid = useLiveQuery(
    db.select().from(contributions).where(and(eq(contributions.shopId, shopId), eq(contributions.status, "paid"))),
    [shopId],
  ).data;
  return { list, members, paid };
}

export function useTontine(id: string) {
  const tontine = useLiveQuery(db.select().from(tontines).where(eq(tontines.id, id)), [id]).data[0] ?? null;
  const members = useLiveQuery(
    db.select().from(tontineMembers).where(and(eq(tontineMembers.tontineId, id), isNull(tontineMembers.deletedAt))).orderBy(asc(tontineMembers.turnOrder)),
    [id],
  ).data;
  const ids = members.map((m) => m.id);
  const paid = useLiveQuery(
    db.select().from(contributions).where(and(inArray(contributions.memberId, ids.length ? ids : ["-"]), eq(contributions.status, "paid"))),
    [ids.join(",")],
  ).data;
  const dates = tontine ? dueDates(tontine.startDate, tontine.frequency, members.length) : [];
  return { tontine, members, paid, dates };
}
