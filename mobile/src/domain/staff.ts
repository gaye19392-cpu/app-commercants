/** Équipe de la boutique : codes d'invitation, ventes par personne, messages d'erreur. */

/** Longueur des codes créés par le serveur (lettres sans I, L, O et chiffres sans 0, 1). */
export const INVITE_CODE_LENGTH = 6;

/** Code tapé par l'employé : majuscules, sans espaces ni tirets (« ab3-k7p » → « AB3K7P »). */
export function normalizeCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 12);
}

export const codeReady = (code: string): boolean => normalizeCode(code).length >= INVITE_CODE_LENGTH;

/** Jours restants avant la fin d'une invitation (au moins 0, arrondi au jour supérieur). */
export function daysLeft(expiresAt: string, now: Date = new Date()): number {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

export type StaffDay = { createdBy: string | null; total: number; count: number };
export type StaffTotals = { total: number; count: number };

/**
 * Ventes du jour par personne. Les ventes sans auteur (faites avant les employés, ou pas
 * encore relues du serveur) comptent pour le patron.
 */
export function salesByPerson(days: StaffDay[], ownerId: string | null): Map<string, StaffTotals> {
  const out = new Map<string, StaffTotals>();
  for (const d of days) {
    const key = d.createdBy ?? ownerId ?? "owner";
    const prev = out.get(key) ?? { total: 0, count: 0 };
    out.set(key, { total: prev.total + d.total, count: prev.count + d.count });
  }
  return out;
}

export type JoinError = "invite_invalid" | "already_member" | "premium_required" | "need_internet" | "generic";

/** Message à montrer quand « Rejoindre » échoue. */
export function joinError(e: unknown): JoinError {
  const err = e as { code?: string; status?: number; retryable?: boolean };
  if (err.code === "invite_invalid" || err.status === 404) return "invite_invalid";
  if (err.code === "already_member") return "already_member";
  if (err.code === "premium_required") return "premium_required";
  if (err.status === 0 || err.retryable) return "need_internet";
  return "generic";
}

export type TeamError = "too_many_members" | "premium_required" | "need_internet" | "generic";

export function teamError(e: unknown): TeamError {
  const err = e as { code?: string; status?: number; retryable?: boolean };
  if (err.code === "too_many_members") return "too_many_members";
  if (err.code === "premium_required") return "premium_required";
  if (err.status === 0 || err.retryable) return "need_internet";
  return "generic";
}

export type CreditStatus = "ok" | "notify" | "block";

/**
 * Plafond de crédit des employés. Le patron n'a pas de plafond. Au-dessus : le patron est
 * prévenu (notification envoyée par le serveur à la synchronisation), ou le crédit est
 * bloqué sur ce téléphone si le patron l'a demandé — même hors ligne.
 */
export function creditCheck(
  amount: number,
  shop: { creditLimit: number | null; creditLimitBlock: boolean } | null,
  role: "owner" | "manager" | "seller",
): CreditStatus {
  if (role === "owner" || !shop?.creditLimit || amount <= shop.creditLimit) return "ok";
  return shop.creditLimitBlock ? "block" : "notify";
}
