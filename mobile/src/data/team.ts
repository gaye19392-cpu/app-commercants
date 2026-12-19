/**
 * Équipe de la boutique ouverte (écran du patron) : employés et invitations viennent du
 * serveur (il faut internet) ; les ventes du jour de chacun viennent du téléphone.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";
import { create } from "zustand";

import { api, type InviteOut, type MemberOut, type MemberRole, type MembersOut } from "@/api";
import { db } from "@/db/client";
import { salePayments, sales } from "@/db/schema";
import { periodRange } from "@/domain/periods";
import { salesByPerson } from "@/domain/staff";
import type { SummarySale } from "@/domain/staffSummary";
import { newId } from "@/lib/ids";
import { useSession } from "@/store/session";

import { notReversed, useDayKey } from "./reports";

const DAY = 86_400_000;

/** Équipe d'exemple du mode démonstration (aucun appel au serveur). */
function demoTeam(): MembersOut {
  const now = Date.now();
  return {
    max_members: 10,
    members: [
      { user_id: "demo-awa", name: "Awa Ndiaye", role: "seller", phone: "+221 77 000 00 01", joined_at: new Date(now - 20 * DAY).toISOString() },
      { user_id: "demo-ibou", name: "Ibrahima Fall", role: "manager", phone: null, joined_at: new Date(now - 60 * DAY).toISOString() },
    ],
    invites: [{ id: "demo-inv", code: "K7P3QX", name: "Mariama Ba", role: "seller", expires_at: new Date(now + 5 * DAY).toISOString() }],
  };
}

function demoCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

type TeamState = {
  shopId: string | null;
  team: MembersOut | null;
  loading: boolean;
  error: unknown;
  load: (shopId: string) => Promise<void>;
  invite: (input: { name: string; role: MemberRole }) => Promise<InviteOut>;
  cancelInvite: (inviteId: string) => Promise<void>;
  setRole: (userId: string, role: MemberRole) => Promise<void>;
  remove: (userId: string) => Promise<void>;
};

const isDemo = () => useSession.getState().demo;

export const useTeam = create<TeamState>()((set, get) => {
  const shop = () => {
    const id = get().shopId;
    if (!id) throw new Error("Boutique absente");
    return id;
  };
  const patch = (fn: (t: MembersOut) => MembersOut) => {
    const t = get().team;
    if (t) set({ team: fn(t) });
  };
  return {
    shopId: null,
    team: null,
    loading: false,
    error: null,

    async load(shopId) {
      // Autre boutique : on n'affiche pas l'équipe de la précédente pendant le chargement.
      if (get().shopId !== shopId) set({ shopId, team: null });
      set({ loading: true, error: null });
      try {
        set({ team: isDemo() ? (get().team ?? demoTeam()) : await api.members.list(shopId) });
      } catch (e) {
        set({ error: e });
      } finally {
        set({ loading: false });
      }
    },

    async invite({ name, role }) {
      const invite: InviteOut = isDemo()
        ? { id: newId(), code: demoCode(), name, role, expires_at: new Date(Date.now() + 7 * DAY).toISOString() }
        : await api.members.invite(shop(), { name, role });
      patch((t) => ({ ...t, invites: [invite, ...t.invites] }));
      return invite;
    },

    async cancelInvite(inviteId) {
      if (!isDemo()) await api.members.cancelInvite(shop(), inviteId);
      patch((t) => ({ ...t, invites: t.invites.filter((i) => i.id !== inviteId) }));
    },

    async setRole(userId, role) {
      if (!isDemo()) await api.members.setRole(shop(), userId, role);
      patch((t) => ({ ...t, members: t.members.map((m) => (m.user_id === userId ? { ...m, role } : m)) }));
    },

    async remove(userId) {
      if (!isDemo()) await api.members.remove(shop(), userId);
      patch((t) => ({ ...t, members: t.members.filter((m) => m.user_id !== userId) }));
    },
  };
});

export type { MemberOut, InviteOut };

/** Ventes du jour de chaque personne de l'équipe (le patron compris). */
export function useSalesByPerson(shopId: string, ownerId: string | null) {
  const day = useDayKey();
  const { start, end } = useMemo(() => periodRange("day"), [day]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useLiveQuery(
    db
      .select({ createdBy: sales.createdBy, total: sql<number>`coalesce(sum(${sales.total}), 0)`, count: sql<number>`count(*)` })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, start), lt(sales.soldAt, end), notReversed(sales)))
      .groupBy(sales.createdBy),
    [shopId, start, end],
  ).data;
  return useMemo(() => salesByPerson(rows, ownerId), [rows, ownerId]);
}

/** Ventes d'un jour (avec leurs parts payées si plusieurs moyens) pour le résumé par employé. */
export function useDaySales(shopId: string, start: string, end: string): SummarySale[] {
  const rows = useLiveQuery(
    db
      .select({ id: sales.id, createdBy: sales.createdBy, total: sales.total, method: sales.paymentMethod })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), gte(sales.soldAt, start), lt(sales.soldAt, end), notReversed(sales))),
    [shopId, start, end],
  ).data;
  const mixedIds = useMemo(() => rows.filter((r) => r.method === "mixed").map((r) => r.id), [rows]);
  const parts = useLiveQuery(
    db
      .select({ saleId: salePayments.saleId, method: salePayments.method, amount: salePayments.amount })
      .from(salePayments)
      .where(inArray(salePayments.saleId, mixedIds.length ? mixedIds : ["-"])),
    [mixedIds.join(",")],
  ).data;
  return useMemo(
    () =>
      rows.map((r) =>
        r.method === "mixed" ? { ...r, parts: parts.filter((p) => p.saleId === r.id).map(({ method, amount }) => ({ method, amount })) } : r,
      ),
    [rows, parts],
  );
}
