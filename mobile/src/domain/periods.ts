/**
 * Périodes des rapports, à l'heure de Dakar (UTC+0 toute l'année : les dates ISO UTC
 * sont donc directement les dates locales). Même règle que le serveur (reports.py).
 */
export type Period = "day" | "week" | "month";

const DAY = 86_400_000;

const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const startOf = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Bornes [début inclus, fin exclue] au format ISO. Semaine = du lundi au dimanche. */
export function periodRange(period: Period, now = new Date()): { start: string; end: string } {
  const today = startOf(now);
  let start: Date;
  let end: Date;
  if (period === "day") {
    start = today;
    end = new Date(today.getTime() + DAY);
  } else if (period === "week") {
    const mondayOffset = (today.getUTCDay() + 6) % 7;
    start = new Date(today.getTime() - mondayOffset * DAY);
    end = new Date(start.getTime() + 7 * DAY);
  } else {
    start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  }
  return { start: start.toISOString(), end: end.toISOString() };
}

/** Initiales des jours, comme sur la maquette 13 (L M M J V S D). Index = getUTCDay(). */
const INITIALS = ["D", "L", "M", "M", "J", "V", "S"];

/** Les 7 derniers jours, aujourd'hui inclus (graphique « Les 7 derniers jours »). */
export function last7Days(now = new Date()): { date: string; initial: string }[] {
  const today = startOf(now);
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getTime() - (6 - i) * DAY);
    return { date: isoDay(d), initial: INITIALS[d.getUTCDay()]! };
  });
}

/** Combine les totaux par jour (requêtes SQL) avec la liste des 7 jours (jours vides = 0). */
export function fillSeries(
  days: { date: string; initial: string }[],
  sales: { day: string; total: number }[],
  expenses: { day: string; total: number }[],
) {
  const s = new Map(sales.map((r) => [r.day, Number(r.total)]));
  const e = new Map(expenses.map((r) => [r.day, Number(r.total)]));
  return days.map((d) => ({ ...d, sales: s.get(d.date) ?? 0, expenses: e.get(d.date) ?? 0 }));
}

/** La veille, [début inclus, fin exclue] : pour comparer le bénéfice du jour à celui d'hier. */
export function yesterdayRange(now = new Date()): { start: string; end: string } {
  const today = startOf(now);
  return { start: new Date(today.getTime() - DAY).toISOString(), end: today.toISOString() };
}

/**
 * Évolution du bénéfice par rapport à hier, en pourcentage arrondi. `null` quand hier ne donne
 * pas de base utile (bénéfice nul ou négatif : un pourcentage n'aurait pas de sens).
 */
export function profitChange(today: number, yesterday: number): { percent: number; up: boolean } | null {
  if (yesterday <= 0) return null;
  const percent = Math.round(((today - yesterday) / yesterday) * 100);
  return { percent: Math.abs(percent), up: percent >= 0 };
}

/** Initiales d'un nom (« Awa Diop » → « AD », « Moussa » → « MO »). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase();
  return (words[0]![0]! + words[words.length - 1]![0]!).toUpperCase();
}
