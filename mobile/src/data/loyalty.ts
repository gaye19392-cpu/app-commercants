/** Carte de fidélité d'un client : ses achats (ventes non annulées) dans la boutique. */
import { and, eq } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { sales } from "@/db/schema";
import { loyaltyCard, loyaltyProgram, type LoyaltyCard, type LoyaltyProgram } from "@/domain/loyalty";
import { useSession } from "@/store/session";

import { notReversed } from "./reports";

export const loyaltySalesQuery = (shopId: string, customerId: string) =>
  db
    .select({ total: sales.total, loyaltyReward: sales.loyaltyReward })
    .from(sales)
    .where(and(eq(sales.shopId, shopId), eq(sales.customerId, customerId), notReversed(sales)));

/** Programme de la boutique active (null : pas de carte de fidélité). */
export function useLoyaltyProgram(): LoyaltyProgram | null {
  const shop = useSession((s) => s.shop);
  return loyaltyProgram(shop);
}

/** Carte du client (null : pas de programme, ou pas de client). */
export function useLoyaltyCard(customerId: string | null | undefined): { program: LoyaltyProgram; card: LoyaltyCard } | null {
  const shopId = useSession((s) => s.shop?.id ?? "");
  const program = useLoyaltyProgram();
  const rows = useLiveQuery(loyaltySalesQuery(shopId, customerId ?? ""), [shopId, customerId]).data;
  return useMemo(() => (program && customerId ? { program, card: loyaltyCard(rows, program) } : null), [program, customerId, rows]);
}
