/** Rôle dans la boutique ouverte (patron, gérant, vendeur) et droits qui en découlent. */
import { can, type Action, type ShopRole } from "@/domain/roles";
import { creditCheck, type CreditStatus } from "@/domain/staff";

import { useSession } from "./session";

export function useRole(): ShopRole {
  return useSession((s) => s.shop?.role ?? "owner");
}

export function useCan(action: Action): boolean {
  return can(useRole(), action);
}

/** Crédit de ce montant fait sur ce téléphone : autorisé, signalé au patron, ou bloqué. */
export function useCreditCheck(amount: number): { status: CreditStatus; limit: number | null } {
  const shop = useSession((s) => s.shop);
  const role = useRole();
  return { status: creditCheck(amount, shop, role), limit: shop?.creditLimit ?? null };
}
