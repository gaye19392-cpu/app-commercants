/** État de la synchronisation, affiché par le composant SyncStatus. */
import { create } from "zustand";

export type SyncPhase = "idle" | "syncing" | "error";

type SyncState = {
  phase: SyncPhase;
  online: boolean;
  pendingCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
  /** Code d'erreur du serveur (ex. « premium_required » : abonnement du patron arrêté). */
  lastErrorCode: string | null;
  set: (patch: Partial<Omit<SyncState, "set">>) => void;
};

export const useSyncState = create<SyncState>()((set) => ({
  phase: "idle",
  online: true,
  pendingCount: 0,
  lastSyncAt: null,
  lastError: null,
  lastErrorCode: null,
  set: (patch) => set(patch),
}));

export type SyncLabel = "synced" | "local" | "pending" | "offline" | "offline_pending" | "error";

/** Libellé à afficher : la règle est testée dans __tests__/syncStatus.test.ts. */
export function syncLabel(s: Pick<SyncState, "phase" | "online" | "pendingCount">): SyncLabel {
  if (!s.online) return s.pendingCount > 0 ? "offline_pending" : "offline";
  if (s.phase === "syncing") return "pending";
  if (s.phase === "error") return "error";
  return s.pendingCount > 0 ? "local" : "synced";
}
