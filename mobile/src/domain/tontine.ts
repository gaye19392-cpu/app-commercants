/**
 * Règles de la tontine (module 7) : calendrier des tours, bénéficiaire, cotisations, retards.
 *
 * - N membres → N tours ; au tour k, chaque membre cotise et le membre d'ordre k reçoit la cagnotte.
 * - Échéance du tour k : date de début + (k − 1) périodes (jour, semaine ou mois).
 * - Une cotisation non payée dont l'échéance est passée est « en retard ».
 * - L'identifiant d'une cotisation est calculé à partir du membre et du tour : deux téléphones
 *   qui notent la même cotisation écrivent la même ligne (jamais de double comptage).
 */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";

export type Frequency = "daily" | "weekly" | "monthly";
export type ContributionStatus = "paid" | "late" | "due";

const pad = (n: number) => String(n).padStart(2, "0");

function addPeriods(start: string, frequency: Frequency, k: number): string {
  const [y, m, d] = start.split("-").map(Number) as [number, number, number];
  if (frequency === "monthly") {
    const target = new Date(Date.UTC(y, m - 1 + k, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    return `${target.getUTCFullYear()}-${pad(target.getUTCMonth() + 1)}-${pad(Math.min(d, last))}`;
  }
  const date = new Date(Date.UTC(y, m - 1, d + k * (frequency === "weekly" ? 7 : 1)));
  return date.toISOString().slice(0, 10);
}

/** Échéances des tours 1 à n. */
export function dueDates(start: string, frequency: Frequency, n: number): string[] {
  return Array.from({ length: n }, (_, i) => addPeriods(start, frequency, i));
}

/** Tour en cours : le dernier dont l'échéance est atteinte (1 si la tontine n'a pas commencé). */
export function currentRound(dates: string[], today: string): number {
  let round = 1;
  dates.forEach((d, i) => {
    if (d <= today) round = i + 1;
  });
  return round;
}

export function contributionStatus(paid: boolean, dueDate: string, today: string): ContributionStatus {
  if (paid) return "paid";
  return dueDate < today ? "late" : "due";
}

/** Identifiant stable (format UUID) d'une cotisation : même membre + même tour = même ligne. */
export function contributionId(memberId: string, round: number): string {
  const h = bytesToHex(sha256(new TextEncoder().encode(`contribution:${memberId}:${round}`)));
  // Forme d'un UUID v5 (version et variante fixées), compatible avec la colonne UUID du serveur.
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16]!, 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export type Member = { id: string; name: string; phone: string | null; turnOrder: number };
export type Paid = { memberId: string; roundNo: number };

export type RoundSummary = {
  round: number;
  dueDate: string;
  beneficiary: Member | null;
  pot: number;
  collected: number;
  paidCount: number;
  members: { member: Member; status: ContributionStatus }[];
};

export function roundSummary(
  round: number,
  dates: string[],
  members: Member[],
  amount: number,
  paid: Paid[],
  today: string,
): RoundSummary {
  const dueDate = dates[round - 1] ?? dates[dates.length - 1] ?? today;
  const paidSet = new Set(paid.filter((p) => p.roundNo === round).map((p) => p.memberId));
  const ordered = [...members].sort((a, b) => a.turnOrder - b.turnOrder);
  const rows = ordered.map((m) => ({ member: m, status: contributionStatus(paidSet.has(m.id), dueDate, today) }));
  const paidCount = rows.filter((r) => r.status === "paid").length;
  return {
    round,
    dueDate,
    beneficiary: ordered.find((m) => m.turnOrder === round) ?? null,
    pot: amount * members.length,
    collected: amount * paidCount,
    paidCount,
    members: rows,
  };
}

/** Toutes les cotisations en retard (tours passés compris), pour les rappels. */
export function lateContributions(dates: string[], members: Member[], paid: Paid[], today: string) {
  const paidSet = new Set(paid.map((p) => `${p.memberId}:${p.roundNo}`));
  const out: { member: Member; round: number; dueDate: string }[] = [];
  dates.forEach((dueDate, i) => {
    if (dueDate >= today) return;
    for (const m of members) if (!paidSet.has(`${m.id}:${i + 1}`)) out.push({ member: m, round: i + 1, dueDate });
  });
  return out;
}

/** Récapitulatif à partager dans le groupe WhatsApp de la tontine (transparence). */
export function recapText(input: {
  name: string;
  summary: RoundSummary;
  total: number;
  amountLabel: (n: number) => string;
  dayLabel: (d: string) => string;
}): string {
  const s = input.summary;
  const lines = s.members.map(({ member, status }) => `${status === "paid" ? "✅" : status === "late" ? "❗" : "⏳"} ${member.name}`);
  return [
    `Tontine ${input.name} — tour ${s.round}/${input.total} (${input.dayLabel(s.dueDate)})`,
    s.beneficiary ? `Bénéficiaire : ${s.beneficiary.name}` : null,
    `Collecté : ${input.amountLabel(s.collected)} sur ${input.amountLabel(s.pot)} (${s.paidCount}/${s.members.length})`,
    ...lines,
  ]
    .filter(Boolean)
    .join("\n");
}
