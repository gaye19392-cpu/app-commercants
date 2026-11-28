/**
 * Règles du carnet de dettes : copie exacte de backend/app/services/debts.py
 * (mêmes cas de test des deux côtés). Dates au format AAAA-MM-JJ, heure de Dakar = UTC.
 */
export type DebtStatus = "open" | "partial" | "paid" | "late";

export function todayIso(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Reste à payer et statut (payé > en retard > partiel > en cours). */
export function computeDebtState(
  amountInitial: number,
  paidTotal: number,
  dueDate: string | null,
  today: string,
): { remaining: number; status: DebtStatus } {
  const remaining = Math.max(amountInitial - Math.max(paidTotal, 0), 0);
  let status: DebtStatus;
  if (remaining === 0) status = "paid";
  else if (dueDate !== null && dueDate < today) status = "late";
  else if (paidTotal > 0) status = "partial";
  else status = "open";
  return { remaining, status };
}

export type OpenDebt = { id: string; remaining: number; dueDate: string | null; createdAt: string };

/**
 * Répartit un paiement sur les dettes d'un client : la plus ancienne échéance d'abord
 * (les dettes sans échéance en dernier). Ne dépasse jamais le reste à payer.
 */
export function allocatePayment(amount: number, debts: OpenDebt[]): { debtId: string; amount: number }[] {
  const ordered = [...debts]
    .filter((d) => d.remaining > 0)
    .sort((a, b) => {
      if (a.dueDate !== b.dueDate) return (a.dueDate ?? "9999") < (b.dueDate ?? "9999") ? -1 : 1;
      return a.createdAt < b.createdAt ? -1 : 1;
    });
  const out: { debtId: string; amount: number }[] = [];
  let left = Math.trunc(amount);
  for (const d of ordered) {
    if (left <= 0) break;
    const part = Math.min(left, d.remaining);
    out.push({ debtId: d.id, amount: part });
    left -= part;
  }
  return out;
}

/** Pire statut d'un client (pour la liste) : en retard > partiel > en cours > payé. */
export function worstStatus(statuses: DebtStatus[]): DebtStatus {
  for (const s of ["late", "partial", "open"] as const) if (statuses.includes(s)) return s;
  return "paid";
}

/** Répartition du total à recouvrer (maquette 14) : en retard, cette semaine, plus tard. */
export function bucketTotals(debts: { remaining: number; dueDate: string | null; status: DebtStatus }[], today: string) {
  const weekEnd = addDays(today, 7);
  const out = { total: 0, late: 0, thisWeek: 0, later: 0 };
  for (const d of debts) {
    if (d.status === "paid" || d.remaining <= 0) continue;
    out.total += d.remaining;
    if (d.status === "late" || (d.dueDate !== null && d.dueDate < today)) out.late += d.remaining;
    else if (d.dueDate !== null && d.dueDate <= weekEnd) out.thisWeek += d.remaining;
    else out.later += d.remaining;
  }
  return out;
}

/** Lien WhatsApp avec le message de rappel pré-rempli (wa.me). */
export function whatsappLink(phoneE164: string, text: string): string {
  return `https://wa.me/${phoneE164.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
}

/** Même texte que le SMS envoyé par le serveur (reminders.reminder_text). */
export function reminderText(customerName: string, shopName: string, remaining: number): string {
  const amount = String(remaining).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `Bonjour ${customerName}, c'est ${shopName}. Petit rappel : il reste ${amount} F à payer. Merci et bonne journée !`;
}
