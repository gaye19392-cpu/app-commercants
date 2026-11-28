/**
 * Badges et objectifs (module 11). Tout est calculé sur le téléphone à partir des
 * données locales : rien à attendre du réseau. Ton toujours encourageant : un badge se
 * gagne, il ne se perd jamais, et un objectif non atteint n'affiche aucun reproche.
 */
export type BadgeStats = {
  salesCount: number;
  expensesCount: number;
  paymentsCount: number;
  productsCount: number;
  tontinesCount: number;
  lessonsDone: number;
  lessonsTotal: number;
  /** Jours (AAAA-MM-JJ) où au moins une vente ou une dépense a été notée. */
  recordDays: string[];
  monthSales: number;
  monthCollected: number;
};

export type BadgeCode =
  | "first_sale"
  | "streak_7"
  | "sales_100"
  | "expenses_10"
  | "collector_5"
  | "stock_5"
  | "first_lesson"
  | "all_lessons"
  | "tontine";

type BadgeRule = { code: BadgeCode; target: (s: BadgeStats) => number; value: (s: BadgeStats) => number };

export const BADGE_RULES: BadgeRule[] = [
  { code: "first_sale", target: () => 1, value: (s) => s.salesCount },
  { code: "streak_7", target: () => 7, value: (s) => longestStreak(s.recordDays) },
  { code: "sales_100", target: () => 100, value: (s) => s.salesCount },
  { code: "expenses_10", target: () => 10, value: (s) => s.expensesCount },
  { code: "collector_5", target: () => 5, value: (s) => s.paymentsCount },
  { code: "stock_5", target: () => 5, value: (s) => s.productsCount },
  { code: "first_lesson", target: () => 1, value: (s) => s.lessonsDone },
  { code: "all_lessons", target: (s) => s.lessonsTotal, value: (s) => s.lessonsDone },
  { code: "tontine", target: () => 1, value: (s) => s.tontinesCount },
];

export type BadgeState = { code: BadgeCode; earned: boolean; current: number; target: number; ratio: number };

export function evaluateBadges(stats: BadgeStats): BadgeState[] {
  return BADGE_RULES.map((rule) => {
    const target = Math.max(1, rule.target(stats));
    const current = Math.min(rule.value(stats), target);
    return { code: rule.code, earned: current >= target, current, target, ratio: current / target };
  });
}

/** Badges gagnés qui n'ont pas encore été fêtés. */
export function newlyEarned(badges: BadgeState[], celebrated: readonly string[]): BadgeCode[] {
  return badges.filter((b) => b.earned && !celebrated.includes(b.code)).map((b) => b.code);
}

const DAY = 86_400_000;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** Plus longue suite de jours consécutifs avec une saisie. */
export function longestStreak(days: readonly string[]): number {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let previous = Number.NaN;
  for (const day of sorted) {
    const time = toTime(day);
    run = time - previous === DAY ? run + 1 : 1;
    best = Math.max(best, run);
    previous = time;
  }
  return best;
}

/** Suite en cours (aujourd'hui ou hier compris : la journée n'est peut-être pas finie). */
export function currentStreak(days: readonly string[], today: string): number {
  const set = new Set(days);
  let cursor = set.has(today) ? toTime(today) : toTime(today) - DAY;
  let count = 0;
  while (set.has(new Date(cursor).toISOString().slice(0, 10))) {
    count += 1;
    cursor -= DAY;
  }
  return count;
}

// ---------------------------------------------------------------- Objectifs

export type GoalType = "sales_amount" | "record_days" | "debt_collected";
export const GOAL_PERIOD: Record<GoalType, "week" | "month"> = {
  sales_amount: "month",
  record_days: "week",
  debt_collected: "month",
};

/** Où en est l'objectif. `weekStart` = lundi de la semaine en cours (AAAA-MM-JJ). */
export function goalProgress(type: GoalType, target: number, stats: BadgeStats, weekStart: string) {
  const current =
    type === "sales_amount"
      ? stats.monthSales
      : type === "debt_collected"
        ? stats.monthCollected
        : new Set(stats.recordDays.filter((d) => d >= weekStart)).size;
  return { current, target, ratio: target > 0 ? Math.min(1, current / target) : 0, done: current >= target, left: Math.max(0, target - current) };
}

/** Suggestion d'objectif de ventes : un peu au-dessus du mois en cours, arrondi à 5 000 F. */
export function suggestedSalesTarget(monthSales: number): number {
  return Math.max(50_000, Math.ceil((monthSales * 1.1) / 5000) * 5000);
}
