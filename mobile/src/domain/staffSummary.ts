/**
 * Résumé des ventes du jour par employé, pour le patron : combien chacun a vendu, et comment
 * (espèces, Wave, OM, crédit). Le même résumé devient un message à envoyer sur WhatsApp.
 */
import type { TFunction } from "i18next";

import type { MemberRole, ShopRole } from "@/api/types";
import { formatAmount } from "@/lib/format";

import { saleShares, type Method, type SaleMethod } from "./accounting";

export const SUMMARY_METHODS: SaleMethod[] = ["cash", "wave", "orange_money", "credit"];

const DAY = 86_400_000;

export type SummarySale = {
  id: string;
  createdBy: string | null;
  total: number;
  method: SaleMethod | "mixed";
  parts?: { method: Method; amount: number }[];
};

export type SummaryPerson = { id: string; name: string; role: ShopRole };

export type PersonSummary = SummaryPerson & {
  count: number;
  total: number;
  byMethod: Record<SaleMethod, number>;
  /** Ventes d'un compte qui ne fait plus partie de l'équipe. */
  former?: boolean;
  /** Le patron lui-même. */
  me?: boolean;
};

export type StaffSummary = {
  people: PersonSummary[];
  count: number;
  total: number;
  byMethod: Record<SaleMethod, number>;
};

const emptyMethods = (): Record<SaleMethod, number> => ({ cash: 0, wave: 0, orange_money: 0, credit: 0 });

/**
 * Regroupe les ventes par personne. Les ventes sans auteur (faites avant les employés, ou
 * pas encore relues du serveur) comptent pour le patron, comme sur l'écran Mon équipe.
 * Chaque personne de l'équipe apparaît, même sans vente ; les employés d'abord (du plus
 * gros vendeur au plus petit), le patron à la fin.
 */
export function staffSummary(sales: SummarySale[], owner: SummaryPerson, members: { user_id: string; name: string; role: MemberRole }[]): StaffSummary {
  const people = new Map<string, PersonSummary>();
  const add = (p: SummaryPerson, former = false) => {
    const row: PersonSummary = { ...p, count: 0, total: 0, byMethod: emptyMethods(), ...(former ? { former } : {}) };
    people.set(p.id, row);
    return row;
  };
  for (const m of members) add({ id: m.user_id, name: m.name, role: m.role });
  const ownerRow = add(owner);
  ownerRow.me = true;

  const byMethod = emptyMethods();
  let total = 0;
  for (const s of sales) {
    const id = s.createdBy ?? owner.id;
    const row = people.get(id) ?? add({ id, name: "", role: "seller" }, true);
    row.count += 1;
    row.total += s.total;
    total += s.total;
    for (const share of saleShares({ id: s.id, at: "", total: s.total, method: s.method, customer: null, items: null, parts: s.parts })) {
      row.byMethod[share.method] += share.amount;
      byMethod[share.method] += share.amount;
    }
  }

  const others = [...people.values()].filter((p) => p !== ownerRow).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  return { people: [...others, ownerRow], count: sales.length, total, byMethod };
}

/** Bornes [début, fin) d'un jour donné par son décalage (0 = aujourd'hui, -1 = hier). Dakar = UTC. */
export function dayBounds(offset: number, now = new Date()): { start: string; end: string; date: string } {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = new Date(today + offset * DAY);
  return { start: start.toISOString(), end: new Date(start.getTime() + DAY).toISOString(), date: start.toISOString().slice(0, 10) };
}

type T = TFunction;

/** Détail « Espèces 50 000 F · Wave 35 000 F » (moyens à zéro omis). */
export function methodsLine(t: T, byMethod: Record<SaleMethod, number>): string {
  return SUMMARY_METHODS.filter((m) => byMethod[m] > 0)
    .map((m) => `${t(`payment.${m}`)} ${formatAmount(byMethod[m])}`)
    .join(" · ");
}

/** Le message WhatsApp (gras WhatsApp avec *…*). */
export function summaryMessage(t: T, input: { shop: string; dayLabel: string; summary: StaffSummary; meName: string }): string {
  const { summary } = input;
  const lines = [`*${input.shop}*`, t("staff.summary_msg_title", { day: input.dayLabel }), ""];
  for (const p of summary.people) {
    const name = p.me ? input.meName : p.former ? t("staff.summary_former") : p.name;
    lines.push(t("staff.summary_msg_person", { name, count: p.count, total: formatAmount(p.total) }));
    const detail = methodsLine(t, p.byMethod);
    if (detail) lines.push(`   ${detail}`);
  }
  lines.push("", `*${t("staff.summary_msg_total", { count: summary.count, total: formatAmount(summary.total) })}*`);
  if (summary.byMethod.credit > 0) lines.push(t("staff.summary_msg_credit", { amount: formatAmount(summary.byMethod.credit) }));
  lines.push("", t("staff.summary_msg_footer"));
  return lines.join("\n");
}
