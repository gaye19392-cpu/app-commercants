/**
 * Vente payée en plusieurs moyens (ex. 50 000 en espèces + 30 000 par Wave + 20 000 à crédit).
 *
 * Règles :
 * - la somme des parts doit être exactement le total de la vente ;
 * - la part à crédit devient une dette du client : il faut donc un client ;
 * - une seule part non nulle = vente classique (espèces, Wave, Orange Money ou crédit).
 */
export type SplitMethod = "cash" | "wave" | "orange_money" | "credit";
export type SplitAmounts = Record<SplitMethod, number>;

export const SPLIT_METHODS: SplitMethod[] = ["cash", "wave", "orange_money", "credit"];

export const emptySplit = (): SplitAmounts => ({ cash: 0, wave: 0, orange_money: 0, credit: 0 });

export type SplitPart = { method: SplitMethod; amount: number };

export function splitParts(amounts: SplitAmounts): SplitPart[] {
  return SPLIT_METHODS.filter((m) => amounts[m] > 0).map((method) => ({ method, amount: amounts[method] }));
}

export function splitState(total: number, amounts: SplitAmounts) {
  const assigned = SPLIT_METHODS.reduce((sum, m) => sum + Math.max(0, amounts[m]), 0);
  const left = total - assigned;
  const parts = splitParts(amounts);
  return {
    assigned,
    /** Reste à répartir (négatif si on a mis trop). */
    left,
    parts,
    credit: amounts.credit,
    needsCustomer: amounts.credit > 0,
    complete: total > 0 && left === 0 && parts.length > 0,
  };
}

/** Met tout le reste à répartir sur un moyen (bouton « Le reste ici »). */
export function fillRest(total: number, amounts: SplitAmounts, method: SplitMethod): SplitAmounts {
  const others = SPLIT_METHODS.filter((m) => m !== method).reduce((sum, m) => sum + amounts[m], 0);
  return { ...amounts, [method]: Math.max(0, total - others) };
}
