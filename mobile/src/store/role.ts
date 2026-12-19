/** Rôle dans la boutique ouverte (patron, gérant, vendeur) et droits qui en découlent. */
import { can, type Action, type ShopRole } from "@/domain/roles";

import { useSession } from "./session";

export function useRole(): ShopRole {
  return useSession((s) => s.shop?.role ?? "owner");
}

export function useCan(action: Action): boolean {
  return can(useRole(), action);
}
