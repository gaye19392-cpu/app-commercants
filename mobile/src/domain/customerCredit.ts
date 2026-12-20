/**
 * Plafond de crédit par client : ce qu'il doit déjà, ce qu'il devrait avec la nouvelle
 * vente à crédit, et ce que le téléphone fait (rien, prévenir, demander confirmation, bloquer).
 */

export type CustomerCreditStatus =
  /** Rien à signaler. */
  | "ok"
  /** Pas au-dessus du plafond, mais le client a un retard de paiement : on prévient. */
  | "late"
  /** Au-dessus du plafond : le patron ou le gérant confirme « Vendre quand même ». */
  | "over"
  /** Au-dessus du plafond, vente faite par un vendeur : crédit refusé sur ce téléphone. */
  | "block";

export type CustomerCredit = {
  /** Plafond du client (null : aucun). */
  limit: number | null;
  /** Reste à payer du client avant cette vente. */
  owed: number;
  /** Jours de retard de sa plus vieille dette en retard (0 : aucun retard). */
  daysLate: number;
  /** Plus grosse dette qu'il a déjà remboursée en entier (pour conseiller un plafond). */
  biggestPaid: number;
};

export type CustomerCreditCheck = {
  status: CustomerCreditStatus;
  /** Reste à payer après cette vente. */
  after: number;
  /** Dépassement du plafond (0 si pas de plafond ou en dessous). */
  over: number;
  /** Ce qu'il peut encore prendre à crédit après cette vente (null : pas de plafond). */
  room: number | null;
};

export function customerCreditCheck(credit: CustomerCredit, amount: number, role: "owner" | "manager" | "seller"): CustomerCreditCheck {
  const after = credit.owed + Math.max(amount, 0);
  const over = credit.limit !== null ? Math.max(after - credit.limit, 0) : 0;
  const room = credit.limit !== null ? Math.max(credit.limit - after, 0) : null;
  const status: CustomerCreditStatus = over > 0 && amount > 0 ? (role === "seller" ? "block" : "over") : credit.daysLate > 0 ? "late" : "ok";
  return { status, after, over, room };
}

/** Le crédit peut être enregistré : rien à signaler, ou dépassement confirmé par le patron. */
export const creditAllowed = (status: CustomerCreditStatus, confirmed: boolean) => status === "ok" || status === "late" || (status === "over" && confirmed);

/** Plafonds proposés en un geste. */
export const LIMIT_CHOICES = [10_000, 25_000, 50_000, 100_000] as const;

/**
 * Plafond conseillé : une fois et demie la plus grosse dette déjà remboursée, arrondi
 * aux 5 000 F au-dessus (rien à conseiller pour un client qui n'a encore rien remboursé).
 */
export function suggestedLimit(biggestPaid: number): number | null {
  if (biggestPaid <= 0) return null;
  return Math.ceil((biggestPaid * 1.5) / 5_000) * 5_000;
}

const dayMs = 86_400_000;

/** Calcule la situation d'un client à partir de ses dettes (non supprimées). */
export function creditOf(
  limit: number | null,
  rows: { amountInitial: number; amountRemaining: number; dueDate: string | null }[],
  today: string,
): CustomerCredit {
  let owed = 0;
  let oldestLate: string | null = null;
  let biggestPaid = 0;
  for (const d of rows) {
    owed += Math.max(d.amountRemaining, 0);
    if (d.amountRemaining > 0 && d.dueDate && d.dueDate < today && (!oldestLate || d.dueDate < oldestLate)) oldestLate = d.dueDate;
    if (d.amountRemaining <= 0) biggestPaid = Math.max(biggestPaid, d.amountInitial);
  }
  const daysLate = oldestLate ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${oldestLate.slice(0, 10)}T00:00:00Z`)) / dayMs) : 0;
  return { limit, owed, daysLate, biggestPaid };
}
