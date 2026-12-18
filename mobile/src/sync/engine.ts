/**
 * Moteur de synchronisation, indépendant de SQLite et du réseau (testé avec des doublures).
 *
 * Ordre d'une synchronisation (voir docs/architecture.md, section 4) :
 *   1. la boutique créée hors ligne est envoyée (POST /shops, idempotent) ;
 *   2. les préférences modifiées hors ligne sont envoyées (PATCH /me) ;
 *   3. l'outbox est vidée par lots de 200 (POST /sync/push) : un lot interrompu est
 *      renvoyé avec le MÊME batch_id, le serveur ne l'applique donc jamais deux fois ;
 *   4. les changements du serveur sont reçus (GET /sync/pull) jusqu'à has_more = false.
 *
 * Plusieurs boutiques : chaque changement de l'outbox garde sa boutique et part avec son
 * propre shop_id ; la boutique ouverte est reçue en premier, puis les autres.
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
  clearDirtyShop(shopId: string): void;
  /** Boutiques qui ont des changements en attente. */
  outboxShops(): string[];
  /**
   * Lot en cours (interrompu) de cette boutique s'il existe, sinon un nouveau lot de ses plus
   * anciens changements. `withUnassigned` : prend aussi les changements sans boutique (anciens).
   */
  takeBatch(
    shopId: string,
    max: number,
    newBatchId: () => string,
    withUnassigned: boolean,
  ): { batchId: string; items: OutboxItem[] } | null;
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
const MAX_SHOPS = 20;
/** Réponses définitives du serveur : réessayer ne servirait à rien. */
const FINAL_REFUSAL = [400, 403, 404, 409, 422];
const statusOf = (e: unknown) => (e as { status?: number }).status ?? 0;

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
  /** Boutique ouverte sur le téléphone. */
  shopId: string;
  /** Autres boutiques du compte, reçues après la boutique ouverte. */
  otherShopIds?: string[];
  deviceId: string;
  newBatchId: () => string;
}): Promise<SyncResult> {
  const { store, api, shopId, deviceId, newBatchId } = opts;
  const result: SyncResult = { pushed: 0, rejected: 0, pulled: 0, conflicts: 0 };

  for (let i = 0; i < MAX_SHOPS; i++) {
    const shop = store.pendingShop();
    if (!shop) break;
    await api.createShop(shop);
    store.markShopSynced(shop.id);
  }

  for (let i = 0; i < MAX_SHOPS; i++) {
    const shopPatch = store.dirtyShop();
    if (!shopPatch) break;
    try {
      await api.updateShop(shopPatch.id, shopPatch.patch);
    } catch (e) {
      // Refus définitif (données invalides) : on n'insiste pas, la synchronisation continue.
      if (!FINAL_REFUSAL.includes(statusOf(e))) throw e;
    }
    store.clearDirtyShop(shopPatch.id);
  }

  const profilePatch = store.dirtyProfile();
  if (profilePatch) {
    await api.updateMe(profilePatch);
    store.clearDirtyProfile();
  }

  const pushShops = [shopId, ...store.outboxShops().filter((id) => id !== shopId)];
  for (const pushShop of pushShops) {
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const batch = store.takeBatch(pushShop, PUSH_BATCH, newBatchId, pushShop === shopId);
        if (!batch || batch.items.length === 0) break;
        const response = await api.push({
          batch_id: batch.batchId,
          shop_id: pushShop,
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
    } catch (e) {
      // Une autre boutique refusée (supprimée, plus à moi) ne bloque pas la boutique ouverte :
      // ses changements restent sur le téléphone.
      if (pushShop === shopId || !FINAL_REFUSAL.includes(statusOf(e))) throw e;
    }
  }

  const pullShops = [shopId, ...(opts.otherShopIds ?? []).filter((id) => id !== shopId)];
  for (const pullShop of pullShops) {
    try {
      let cursor = store.getCursor(pullShop);
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const page = await api.pull(pullShop, cursor);
        result.pulled += store.applyPulled(page.changes);
        cursor = page.next_cursor;
        store.setCursor(pullShop, cursor);
        if (!page.has_more) break;
      }
    } catch (e) {
      if (pullShop === shopId || !FINAL_REFUSAL.includes(statusOf(e))) throw e;
    }
  }
  return result;
}
