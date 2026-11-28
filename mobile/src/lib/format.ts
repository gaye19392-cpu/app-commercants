/** Formatage des montants et des dates, adapté au Sénégal. */

const NBSP = " ";

/** 18500 → « 18 500 F » (espaces insécables : le montant ne se coupe jamais en deux lignes). */
export function formatAmount(amount: number, withCurrency = true): string {
  const sign = amount < 0 ? "-" : "";
  const digits = Math.abs(Math.trunc(amount)).toString();
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return `${sign}${grouped}${withCurrency ? `${NBSP}F` : ""}`;
}

/** Saisie au pavé numérique : ajoute une touche au montant (plafonné à 999 999 999 F). */
export function appendDigits(current: string, key: string, maxLength = 9): string {
  if (key === "back") return current.slice(0, -1);
  const next = (current === "0" ? "" : current) + key;
  if (next.length > maxLength) return current;
  return next.replace(/^0+(?=\d)/, "");
}

/** Numéro sénégalais : 771234567 → « 77 123 45 67 ». */
export function formatLocalPhone(digits: string): string {
  const d = digits.replace(/\D/g, "").slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}

/** Numéro mobile sénégalais valide (70, 75, 76, 77, 78 + 7 chiffres). */
export function isValidSenegalMobile(digits: string): boolean {
  return /^7[05678]\d{7}$/.test(digits);
}

const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** « 2026-06-10 » → « 10 juin » (année ajoutée si ce n'est pas l'année en cours). */
export function formatDay(isoDate: string, now = new Date()): string {
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number) as [number, number, number];
  const base = `${d} ${MONTHS[m - 1]}`;
  return y === now.getUTCFullYear() ? base : `${base} ${y}`;
}

/** « +221771234567 » → « +221 77 123 45 67 » (autres pays : inchangé). */
export function formatPhone(e164: string): string {
  return e164.startsWith("+221") ? `+221 ${formatLocalPhone(e164.slice(4))}` : e164;
}
