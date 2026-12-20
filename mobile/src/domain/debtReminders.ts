/**
 * Rappels de dettes du jour : qui relancer (en retard, ou à payer dans 2 jours), sans
 * relancer la même personne plus d'une fois tous les 3 jours ; le message WhatsApp prêt
 * (doux ou ferme, en français ou en wolof, avec le numéro Wave / Orange Money) ; et
 * l'effet des rappels (qui a payé dans les 7 jours).
 */
import { addDays } from "./debts";

/** Une même personne n'est pas relancée plus d'une fois tous les 3 jours. */
export const REMIND_EVERY_DAYS = 3;
/** Rappel avant l'échéance : 2 jours avant. */
export const DUE_SOON_DAYS = 2;
/** Un paiement compte pour le rappel s'il arrive dans les 7 jours. */
export const REMINDER_EFFECT_DAYS = 7;

export type ReminderTone = "gentle" | "firm";
export type ReminderLang = "fr" | "wo";

export type OpenDebtRow = {
  id: string;
  customerId: string;
  name: string;
  phone: string | null;
  remaining: number;
  dueDate: string | null;
  createdAt: string;
};

export type ReminderRow = { customerId: string; at: string };
export type PaymentRow = { customerId: string; amount: number; at: string };

export type ReminderCustomer = {
  customerId: string;
  name: string;
  phone: string | null;
  remaining: number;
  /** Plus ancienne échéance non payée (null : aucune date). */
  dueDate: string | null;
  /** Jours de retard (0 si pas encore en retard). */
  daysLate: number;
  /** Dette notée dans le journal du rappel (la plus ancienne échéance). */
  debtId: string;
  lastReminderAt: string | null;
  kind: "late" | "soon";
};

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/**
 * Liste du jour. toRemind : en retard et pas relancé depuis 3 jours (les plus en retard
 * d'abord) ; soon : à payer dans les 2 jours ; done : relancés ces 3 derniers jours.
 */
export function reminderList(debts: OpenDebtRow[], reminders: ReminderRow[], today: string) {
  const last = new Map<string, string>();
  for (const r of reminders) if (!last.has(r.customerId) || r.at > last.get(r.customerId)!) last.set(r.customerId, r.at);
  const byCustomer = new Map<string, OpenDebtRow[]>();
  for (const d of debts) if (d.remaining > 0) byCustomer.set(d.customerId, [...(byCustomer.get(d.customerId) ?? []), d]);

  const toRemind: ReminderCustomer[] = [];
  const soon: ReminderCustomer[] = [];
  const done: ReminderCustomer[] = [];
  const soonLimit = addDays(today, DUE_SOON_DAYS);
  for (const [customerId, list] of byCustomer) {
    const dated = list.filter((d) => d.dueDate).sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
    const first = dated[0] ?? [...list].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0]!;
    const dueDate = dated[0]?.dueDate ?? null;
    const late = dueDate !== null && dueDate < today;
    const isSoon = !late && dueDate !== null && dueDate <= soonLimit;
    if (!late && !isSoon) continue;
    const lastAt = last.get(customerId) ?? null;
    const c: ReminderCustomer = {
      customerId,
      name: first.name,
      phone: first.phone,
      remaining: list.reduce((s, d) => s + d.remaining, 0),
      dueDate,
      daysLate: late ? daysBetween(dueDate, today) : 0,
      debtId: first.id,
      lastReminderAt: lastAt,
      kind: late ? "late" : "soon",
    };
    if (lastAt && daysBetween(lastAt, today) < REMIND_EVERY_DAYS) done.push(c);
    else (late ? toRemind : soon).push(c);
  }
  toRemind.sort((a, b) => b.daysLate - a.daysLate || b.remaining - a.remaining);
  soon.sort((a, b) => (a.dueDate! < b.dueDate! ? -1 : 1));
  done.sort((a, b) => (a.lastReminderAt! > b.lastReminderAt! ? -1 : 1));
  return { toRemind, soon, done, lateTotal: toRemind.reduce((s, c) => s + c.remaining, 0) };
}

const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const FR_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dayFr = (iso: string) => `${Number(iso.slice(8, 10))} ${FR_MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const dayWo = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** « +221771234567 » → « 77 123 45 67 » (numéro du Sénégal) ; les autres restent tels quels. */
export function localPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("221") && digits.length === 12 ? digits.slice(3) : digits;
  return local.length === 9 ? `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}` : phone.trim();
}

export type MessageInput = {
  name: string;
  shop: string;
  remaining: number;
  dueDate: string | null;
  daysLate: number;
  kind: "late" | "soon";
  payNumber: string | null;
  tone: ReminderTone;
  lang: ReminderLang;
};

/** Message WhatsApp du rappel, prêt à envoyer (le commerçant peut le modifier dans WhatsApp). */
export function reminderMessage(m: MessageInput): string {
  const amount = `${fmt(m.remaining)} F`;
  const first = m.name.trim().split(/\s+/)[0] ?? m.name;
  const pay = m.payNumber ? localPhone(m.payNumber) : null;
  if (m.lang === "wo") {
    const due = m.dueDate ? dayWo(m.dueDate) : null;
    const lines = [`Salaamaalekum ${first}, ${m.shop} la.`];
    if (m.kind === "soon") lines.push(`Fàttali bu ndaw : danga war a fey ${amount}${due ? ` ci ${due}` : ""}.`);
    else if (m.tone === "firm") lines.push(`Sa bor bu ${amount}, war nga koo fey${due ? ` ci ${due}` : ""} ; am na ${m.daysLate} fan. Fey ko tey, su la neexee.`);
    else lines.push(`Fàttali bu ndaw : des na ${amount} ci sa bor${due ? ` (ci ${due})` : ""}.`);
    if (pay) lines.push(`Mën nga fey ak Wave walla Orange Money ci ${pay}.`);
    lines.push(m.tone === "firm" && m.kind === "late" ? "Jërëjëf." : "Jërëjëf, na sa bés baax !");
    return lines.join(" ");
  }
  const due = m.dueDate ? dayFr(m.dueDate) : null;
  const lines = [`Bonjour ${first}, c'est ${m.shop}.`];
  if (m.kind === "soon") lines.push(`Petit rappel : ${amount} sont à régler${due ? ` le ${due}` : " bientôt"}.`);
  else if (m.tone === "firm")
    lines.push(`Votre crédit de ${amount} devait être réglé${due ? ` le ${due}` : ""}, il y a ${m.daysLate} jour${m.daysLate > 1 ? "s" : ""}. Merci de le régler aujourd'hui.`);
  else lines.push(`Petit rappel : il reste ${amount} à payer${due ? ` (prévu le ${due})` : ""}.`);
  if (pay) lines.push(`Vous pouvez payer par Wave ou Orange Money au ${pay}.`);
  lines.push(m.tone === "firm" && m.kind === "late" ? "Merci." : "Merci et bonne journée !");
  return lines.join(" ");
}

export type ReminderEffect = { reminded: number; paid: number; collected: number };

/**
 * Effet des rappels envoyés depuis `since` : clients relancés, clients qui ont payé dans
 * les 7 jours après un rappel, et montant payé dans ces 7 jours (chaque paiement compté une fois).
 */
export function reminderEffect(reminders: ReminderRow[], payments: PaymentRow[], since: string): ReminderEffect {
  const recent = reminders.filter((r) => r.at >= since);
  const reminded = new Set(recent.map((r) => r.customerId));
  const paid = new Set<string>();
  let collected = 0;
  for (const p of payments) {
    if (p.amount <= 0) continue;
    const hit = recent.some((r) => r.customerId === p.customerId && p.at >= r.at && daysBetween(r.at, p.at) <= REMINDER_EFFECT_DAYS);
    if (!hit) continue;
    paid.add(p.customerId);
    collected += p.amount;
  }
  return { reminded: reminded.size, paid: paid.size, collected };
}
