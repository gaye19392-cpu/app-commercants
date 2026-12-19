/**
 * Carte de fidélité : après N achats d'au moins X F, le client a droit à une remise en F
 * (ex. 10 achats de 1 000 F ou plus = 1 000 F offerts).
 *
 * Les tampons ne sont pas enregistrés : ils se comptent à partir des ventes du client
 * (les ventes annulées ne comptent pas). Une vente où la récompense est utilisée ne
 * rapporte pas de tampon et « consomme » N tampons.
 */
export type LoyaltyProgram = { every: number; reward: number; minAmount: number };

export function loyaltyProgram(
  shop: { loyaltyEvery: number | null; loyaltyReward: number | null; loyaltyMinAmount: number } | null | undefined,
): LoyaltyProgram | null {
  if (!shop?.loyaltyEvery || !shop.loyaltyReward) return null;
  return { every: shop.loyaltyEvery, reward: shop.loyaltyReward, minAmount: shop.loyaltyMinAmount };
}

export type LoyaltySale = { total: number; loyaltyReward: boolean };

export type LoyaltyCard = {
  /** Tampons sur la carte en cours (0 à every − 1). */
  stamps: number;
  /** Récompenses gagnées et pas encore utilisées. */
  rewards: number;
  /** Achats qui manquent pour la prochaine récompense. */
  toNext: number;
  /** Récompenses déjà utilisées. */
  used: number;
};

/** Un achat rapporte un tampon : assez gros, et sans récompense utilisée. */
export const earnsStamp = (s: LoyaltySale, p: LoyaltyProgram) => !s.loyaltyReward && s.total > 0 && s.total >= p.minAmount;

export function loyaltyCard(sales: LoyaltySale[], p: LoyaltyProgram): LoyaltyCard {
  const earned = sales.filter((s) => earnsStamp(s, p)).length;
  const used = sales.filter((s) => s.loyaltyReward).length;
  const points = Math.max(0, earned - used * p.every);
  const stamps = points % p.every;
  return { stamps, rewards: Math.floor(points / p.every), toNext: p.every - stamps, used };
}

export type RewardError = "reward_too_big";

/** La récompense ne paie pas tout l'achat : la vente doit rester payante. */
export function rewardError(subtotal: number, p: LoyaltyProgram): RewardError | null {
  return subtotal > p.reward ? null : "reward_too_big";
}

export const LOYALTY_EVERY = [5, 10, 15, 20];
export const LOYALTY_REWARDS = [500, 1000, 2000, 5000];
export const LOYALTY_MINIMUMS = [0, 1000, 2000, 5000];
