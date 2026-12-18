/**
 * « Santé de ma boutique » (fonctions pures, testées) : quelques signaux simples sur les
 * 30 derniers jours, chacun noté « bien », « à surveiller » ou « à corriger », et une note
 * sur 100. Tout est calculé sur le téléphone, même hors ligne.
 *
 * Les seuils restent volontairement simples et lisibles par le commerçant.
 */
export type HealthKey = "profit" | "margin" | "debts" | "stock" | "cash" | "regularity";
export type HealthStatus = "good" | "watch" | "bad" | "none";
export type HealthLevel = "good" | "watch" | "fragile";

export type Indicator = {
  key: HealthKey;
  status: HealthStatus;
  /** Chiffres à montrer dans le message (montants en F, pourcentages entiers, nombres). */
  values: Record<string, number>;
};

export type HealthInput = {
  /** 30 derniers jours. */
  month: { revenue: number; businessExpenses: number; salesCount: number; marginRevenue: number; marginCost: number };
  /** Les 30 jours d'avant (pour comparer le bénéfice). */
  previousResult: number;
  debts: { outstanding: number; late: number };
  stock: { products: number; out: number; low: number };
  /** Écarts des derniers comptages de caisse (négatif = il manquait de l'argent). */
  closings: number[];
  /** Jours avec au moins une vente sur les 7 derniers jours. */
  activeDays: number;
};

export type Health = {
  /** Note sur 100, ou null s'il n'y a encore rien à noter. */
  score: number | null;
  level: HealthLevel | null;
  indicators: Indicator[];
  /** Le conseil le plus utile maintenant (le signal le plus mauvais), s'il y en a un. */
  tip: Indicator | null;
};

const POINTS: Record<Exclude<HealthStatus, "none">, number> = { good: 100, watch: 60, bad: 20 };
/** Ordre des conseils à égalité : l'argent d'abord. */
const PRIORITY: HealthKey[] = ["cash", "debts", "profit", "stock", "margin", "regularity"];

const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

export function profitIndicator(m: HealthInput["month"], previousResult: number): Indicator {
  const result = m.revenue - m.businessExpenses;
  const values = { result, sales: m.revenue, expenses: m.businessExpenses, previous: previousResult };
  if (m.salesCount === 0) return { key: "profit", status: "none", values };
  const status = result <= 0 ? "bad" : previousResult > 0 && result < previousResult ? "watch" : "good";
  return { key: "profit", status, values };
}

export function marginIndicator(m: HealthInput["month"]): Indicator {
  const percent = pct(m.marginRevenue - m.marginCost, m.marginRevenue);
  const values = { percent };
  if (m.marginRevenue <= 0) return { key: "margin", status: "none", values };
  return { key: "margin", status: percent >= 20 ? "good" : percent >= 10 ? "watch" : "bad", values };
}

/** Trop de crédit : beaucoup de retards, ou des dettes qui pèsent lourd face aux ventes du mois. */
export function debtsIndicator(d: HealthInput["debts"], revenue: number): Indicator {
  const values = { amount: d.outstanding, late: d.late };
  if (d.outstanding <= 0) return { key: "debts", status: "good", values };
  const lateShare = d.late / d.outstanding;
  const weight = d.outstanding / Math.max(revenue, 1);
  const status = lateShare >= 0.3 || weight >= 0.5 ? "bad" : d.late > 0 || weight >= 0.25 ? "watch" : "good";
  return { key: "debts", status, values };
}

export function stockIndicator(s: HealthInput["stock"]): Indicator {
  const values = { out: s.out, low: s.low };
  if (s.products === 0) return { key: "stock", status: "none", values };
  return { key: "stock", status: s.out >= 3 ? "bad" : s.out > 0 || s.low > 0 ? "watch" : "good", values };
}

export function cashIndicator(differences: number[]): Indicator {
  const shorts = differences.filter((d) => d < 0);
  const values = { count: differences.length, short: shorts.length, amount: -shorts.reduce((a, d) => a + d, 0) };
  if (differences.length === 0) return { key: "cash", status: "none", values };
  return { key: "cash", status: shorts.length >= 2 ? "bad" : shorts.length === 1 ? "watch" : "good", values };
}

export function regularityIndicator(activeDays: number): Indicator {
  const days = Math.max(0, Math.min(7, activeDays));
  return { key: "regularity", status: days >= 5 ? "good" : days >= 3 ? "watch" : "bad", values: { days } };
}

export function shopHealth(input: HealthInput): Health {
  const indicators = [
    profitIndicator(input.month, input.previousResult),
    marginIndicator(input.month),
    debtsIndicator(input.debts, input.month.revenue),
    stockIndicator(input.stock),
    cashIndicator(input.closings),
    regularityIndicator(input.activeDays),
  ];
  // Boutique toute neuve (aucune vente) : pas de note, rien à juger.
  if (input.month.salesCount === 0 && input.activeDays === 0) {
    return { score: null, level: null, indicators, tip: null };
  }
  const rated = indicators.filter((i): i is Indicator & { status: Exclude<HealthStatus, "none"> } => i.status !== "none");
  const score = Math.round(rated.reduce((a, i) => a + POINTS[i.status], 0) / rated.length);
  const level: HealthLevel = score >= 75 ? "good" : score >= 50 ? "watch" : "fragile";
  const rank = (i: Indicator) => ({ bad: 0, watch: 1, none: 2, good: 3 })[i.status] * 10 + PRIORITY.indexOf(i.key);
  const worst = [...indicators].sort((a, b) => rank(a) - rank(b))[0];
  return { score, level, indicators, tip: worst && worst.status !== "good" ? worst : null };
}
