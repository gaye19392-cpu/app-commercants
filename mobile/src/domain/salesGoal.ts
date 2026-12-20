/**
 * Objectif de ventes du mois : le montant à atteindre, le rythme (où on devrait en être
 * aujourd'hui) et ce qu'il reste à vendre chaque jour. L'objectif reste valable les mois
 * suivants jusqu'à ce qu'on le change ; chaque changement est gardé (« note » en JSON
 * {"2026-12": 600000}) pour juger les mois passés avec l'objectif de l'époque.
 */
import { monthKey, shiftMonth } from "./monthly";

export type GoalHistory = Record<string, number>;

export function goalHistory(note: string | null | undefined): GoalHistory {
  if (!note) return {};
  try {
    const v: unknown = JSON.parse(note);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).filter(
        (e): e is [string, number] => /^\d{4}-\d{2}$/.test(e[0]) && typeof e[1] === "number" && e[1] > 0,
      ),
    );
  } catch {
    return {};
  }
}

/** Historique mis à jour : la cible de ce mois remplacée (les 24 derniers mois gardés). */
export function withHistory(note: string | null | undefined, month: string, target: number): string {
  const h = { ...goalHistory(note), [month]: target };
  const kept = Object.keys(h).sort().slice(-24);
  return JSON.stringify(Object.fromEntries(kept.map((k) => [k, h[k]!])));
}

export type GoalRow = { target: number; note: string | null; createdAt: string };

/** Objectif en vigueur pour ce mois (le dernier fixé avant ou pendant ce mois), null sinon. */
export function targetFor(goal: GoalRow | null | undefined, month: string): number | null {
  if (!goal) return null;
  const h = goalHistory(goal.note);
  const keys = Object.keys(h).sort();
  if (!keys.length) return month >= goal.createdAt.slice(0, 7) ? goal.target : null;
  const before = keys.filter((k) => k <= month);
  return before.length ? h[before[before.length - 1]!]! : null;
}

export const daysInMonth = (month: string) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

export type GoalPace = {
  target: number;
  sold: number;
  percent: number;
  ratio: number;
  done: boolean;
  left: number;
  /** Jours restants, aujourd'hui compris (0 pour un mois terminé). */
  daysLeft: number;
  /** À vendre par jour pour y arriver (arrondi à 100 F au-dessus). */
  perDay: number;
  /** Où on devrait en être à la fin d'aujourd'hui, à rythme régulier. */
  expected: number;
  /** Position du rythme sur la barre (0 à 1). */
  expectedRatio: number;
  /** Avance (positif) ou retard (négatif) sur ce rythme. */
  gap: number;
};

export function goalPace(target: number, sold: number, month: string, now = new Date()): GoalPace {
  const total = daysInMonth(month);
  const current = monthKey(now);
  const elapsed = month < current ? total : month > current ? 0 : now.getUTCDate();
  const daysLeft = month < current ? 0 : total - elapsed + 1;
  const left = Math.max(0, target - sold);
  // Arrondi à 100 F : « en avance de 49 900 F » se lit mieux que 49 919 F.
  const expected = Math.round((target * elapsed) / total / 100) * 100;
  return {
    target,
    sold,
    percent: target > 0 ? Math.round((sold / target) * 100) : 0,
    ratio: target > 0 ? Math.min(1, sold / target) : 0,
    done: sold >= target,
    left,
    daysLeft,
    perDay: daysLeft > 0 ? Math.ceil(left / daysLeft / 100) * 100 : 0,
    expected,
    expectedRatio: total ? elapsed / total : 0,
    gap: sold - expected,
  };
}

/** Objectifs proposés : le mois dernier +10 % et +20 %, arrondis à 5 000 F (au moins 50 000 F). */
export function goalSuggestions(lastMonth: number, thisMonthSoFar: number, month: string, now = new Date()): number[] {
  const round = (n: number) => Math.max(50_000, Math.ceil(n / 5000) * 5000);
  // Sans mois dernier : ce mois-ci au rythme actuel.
  const base = lastMonth > 0 ? lastMonth : month === monthKey(now) && now.getUTCDate() > 0 ? (thisMonthSoFar / now.getUTCDate()) * daysInMonth(month) : 0;
  return [...new Set([round(base * 1.1), round(base * 1.2), round(base * 1.5)])];
}

export const previousMonth = (month: string) => shiftMonth(month, -1);
