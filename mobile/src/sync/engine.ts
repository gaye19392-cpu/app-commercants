/**
 * Moteur de synchronisation, indépendant de SQLite et du réseau (testé avec des doublures).
 *
 * Ordre d'une synchronisation (voir docs/architecture.md, section 4) :
 *   1. la boutique créée hors ligne est envoyée (POST /shops, idempotent) ;
 *   2. les préférences modifiées hors ligne sont envoyées (PATCH /me) ;
 *   3. l'outbox est vidée par lots de 200 (POST /sync/push) : un lot interrompu est
 *      renvoyé avec le MÊME batch_id, le serveur ne l'applique donc jamais deux fois ;
 *   4. les changements du serveur sont reçus (GET /sync/pull) jusqu'à has_more = false.
 */
import type { PulledRow, PushOut, ShopCreate, ShopUpdate, SyncChange } from "@/api/types";

export type OutboxItem = {
  id: number;
  tableName: string;
  rowId: string;
  op: "upsert" | "delete";
  payload: Record<string, unknown>;
  baseVersion: number | null;
  fields: string[] | null;
};

export interface SyncStore {
  pendingShop(): ShopCreate | null;
  markShopSynced(shopId: string): void;
  dirtyProfile(): { usage_mode?: string; main_difficulty?: string; language?: string } | null;
  clearDirtyProfile(): void;
  /** Profil de la boutique modifié sur le téléphone, à envoyer (PATCH /shops/{id}). */
  dirtyShop(): { id: string; patch: ShopUpdate } | null;
  clearDirtyShop(): void;
  /** Lot en cours (interrompu) s'il existe, sinon un nouveau lot des plus anciens changements. */
  takeBatch(max: number, newBatchId: () => string): { batchId: string; items: OutboxItem[] } | null;
  completeBatch(batchId: string): void;
  logRejected(rejected: PushOut["rejected"]): void;
  getCursor(shopId: string): number;
  setCursor(shopId: string, cursor: number): void;
  /** Applique les lignes reçues ; ignore celles qui ont un changement local en attente. */
  applyPulled(rows: PulledRow[]): number;
  pendingCount(): number;
}

export interface SyncApi {
  createShop(shop: ShopCreate): Promise<unknown>;
  updateMe(patch: Record<string, unknown>): Promise<unknown>;
  updateShop(id: string, patch: ShopUpdate): Promise<unknown>;
  push(payload: { batch_id: string; shop_id: string; device_id: string; changes: SyncChange[] }): Promise<PushOut>;
  pull(shopId: string, cursor: number, limit?: number): Promise<{
    changes: PulledRow[];
    next_cursor: number;
    has_more: boolean;
  }>;
}

export type SyncResult = { pushed: number; rejected: number; pulled: number; conflicts: number };

export const PUSH_BATCH = 200;
const MAX_ROUNDS = 50; // garde-fou : jamais de boucle infinie

export function toChange(item: OutboxItem): SyncChange {
  return {
    table: item.tableName,
    op: item.op,
    id: item.rowId,
    data: item.op === "delete" ? {} : item.payload,
    ...(item.baseVersion ? { base_version: item.baseVersion } : {}),
    ...(item.fields ? { fields: item.fields } : {}),
  };
}

export async function runSync(opts: {
  store: SyncStore;
  api: SyncApi;
  shopId: string;
  deviceId: string;
  newBatchId: () => string;
}): Promise<SyncResult> {
  const { store, api, shopId, deviceId, newBatchId } = opts;
  const result: SyncResult = { pushed: 0, rejected: 0, pulled: 0, conflicts: 0 };

  const shop = store.pendingShop();
  if (shop) {
    await api.createShop(shop);
    store.markShopSynced(shop.id);
  }

  const shopPatch = store.dirtyShop();
  if (shopPatch) {
    try {
      await api.updateShop(shopPatch.id, shopPatch.patch);
      store.clearDirtyShop();
    } catch (e) {
      // Refus définitif (données invalides) : on n'insiste pas, la synchronisation continue.
      if (![400, 404, 409, 422].includes((e as { status?: number }).status ?? 0)) throw e;
      store.clearDirtyShop();
    }
  }

  const profilePatch = store.dirtyProfile();
  if (profilePatch) {
    await api.updateMe(profilePatch);
    store.clearDirtyProfile();
  }

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const batch = store.takeBatch(PUSH_BATCH, newBatchId);
    if (!batch || batch.items.length === 0) break;
    const response = await api.push({
      batch_id: batch.batchId,
      shop_id: shopId,
      device_id: deviceId,
      changes: batch.items.map(toChange),
    });
    // Acceptés ET refusés quittent l'outbox : un refus ne réussira jamais en réessayant.
    store.completeBatch(batch.batchId);
    store.logRejected(response.rejected);
    result.pushed += response.accepted.length;
    result.rejected += response.rejected.length;
    result.conflicts += response.conflicts.length;
  }

  let cursor = store.getCursor(shopId);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const page = await api.pull(shopId, cursor);
    result.pulled += store.applyPulled(page.changes);
    cursor = page.next_cursor;
    store.setCursor(shopId, cursor);
    if (!page.has_more) break;
  }
  return result;
}
