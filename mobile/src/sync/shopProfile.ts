/** Profil de la boutique (ligne SQLite) → champs envoyés au serveur (PATCH /shops/{id}). */
import type { ShopUpdate } from "@/api/types";
import type { shops } from "@/db/schema";

type ShopRow = typeof shops.$inferSelect;

export function shopProfilePatch(s: ShopRow): ShopUpdate {
  return {
    name: s.name,
    activity_type: s.activityType,
    zone: s.zone,
    city: s.city,
    phone: s.phone,
    address: s.address,
    email: s.email,
    ninea: s.ninea,
    rccm: s.rccm,
    logo: s.logo,
    credit_limit: s.creditLimit,
    credit_limit_block: s.creditLimitBlock,
    loyalty_every: s.loyaltyEvery,
    loyalty_reward: s.loyaltyReward,
    loyalty_min_amount: s.loyaltyMinAmount,
  };
}
