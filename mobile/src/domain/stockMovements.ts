/**
 * Pertes et inventaire : règles de calcul, sans base de données.
 *
 * Une perte vaut son prix d'achat (ce que la marchandise a coûté), pas son prix de vente.
 * Elle n'est PAS retirée du bénéfice des rapports : l'achat de la marchandise y est déjà
 * compté comme dépense. On la montre à part, pour savoir où part le stock.
 */
export const MOVEMENT_KINDS = ["restock", "loss", "count", "adjust"] as const;
export type MovementKind = (typeof MOVEMENT_KINDS)[number];

export const LOSS_REASONS = ["broken", "expired", "stolen", "own_use", "gift", "other"] as const;
export type LossReason = (typeof LOSS_REASONS)[number];

/** Libellés des documents imprimés (rapports PDF et Excel, en français). */
export const KIND_LABELS: Record<MovementKind, string> = { restock: "Réassort", loss: "Perte", count: "Inventaire", adjust: "Correction" };
export const REASON_LABELS: Record<LossReason, string> = {
  broken: "Cassé, abîmé",
  expired: "Périmé, pourri",
  stolen: "Volé, disparu",
  own_use: "Pris pour la maison",
  gift: "Offert",
  other: "Autre",
};

export type MovementRow = {
  kind: MovementKind;
  reason: LossReason | null;
  qtyDelta: number;
  unitCost: number;
};

/** Valeur d'un mouvement au prix d'achat (négative quand du stock disparaît). */
export const movementValue = (m: Pick<MovementRow, "qtyDelta" | "unitCost">) => m.qtyDelta * m.unitCost;

export type LossSummary = {
  qty: number;
  value: number;
  byReason: { reason: LossReason; qty: number; value: number }[];
};

/** Pertes d'une période : total et détail par motif (du plus coûteux au moins coûteux). */
export function lossSummary(rows: MovementRow[]): LossSummary {
  const map = new Map<LossReason, { qty: number; value: number }>();
  for (const m of rows) {
    if (m.kind !== "loss") continue;
    const reason = m.reason ?? "other";
    const cur = map.get(reason) ?? { qty: 0, value: 0 };
    cur.qty += -m.qtyDelta;
    cur.value += -movementValue(m);
    map.set(reason, cur);
  }
  const byReason = [...map.entries()].map(([reason, v]) => ({ reason, ...v })).sort((a, b) => b.value - a.value || b.qty - a.qty);
  return { qty: byReason.reduce((s, r) => s + r.qty, 0), value: byReason.reduce((s, r) => s + r.value, 0), byReason };
}

export type CountLine = { productId: string; expected: number; counted: number | null; unitCost: number };

export type InventoryResult = {
  counted: number;
  exact: number;
  missingQty: number;
  missingValue: number;
  surplusQty: number;
  surplusValue: number;
};

/** Résultat d'un inventaire : produits comptés, justes, manquants et en trop (au prix d'achat). */
export function inventoryResult(lines: CountLine[]): InventoryResult {
  const r: InventoryResult = { counted: 0, exact: 0, missingQty: 0, missingValue: 0, surplusQty: 0, surplusValue: 0 };
  for (const l of lines) {
    if (l.counted === null) continue;
    r.counted++;
    const diff = l.counted - l.expected;
    if (diff === 0) r.exact++;
    else if (diff < 0) {
      r.missingQty += -diff;
      r.missingValue += -diff * l.unitCost;
    } else {
      r.surplusQty += diff;
      r.surplusValue += diff * l.unitCost;
    }
  }
  return r;
}

/** Saisie d'une quantité comptée : chiffres seulement, vide = pas encore compté. */
export function parseCount(text: string): number | null {
  const digits = text.replace(/\D/g, "");
  if (!digits) return null;
  return Math.min(Number(digits), 1_000_000);
}
