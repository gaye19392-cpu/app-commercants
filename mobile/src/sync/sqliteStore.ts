/** Implémentation SQLite (Drizzle) de SyncStore. */
import { and, asc, eq, inArray, isNotNull, isNull, like, or, sql } from "drizzle-orm";

import type { PulledRow } from "@/api/types";
import { db } from "@/db/client";
import { getState, setState } from "@/db/local";
import { outbox, profile, shops, SYNCED_TABLES, syncState, type SyncedTableName } from "@/db/schema";
import { useSettings } from "@/store/settings";

import type { OutboxItem, SyncStore } from "./engine";
import { shopProfilePatch } from "./shopProfile";

/** Colonne serveur (snake_case) → propriété Drizzle (camelCase), par table. */
const COLUMN_MAP: Record<string, Map<string, string>> = Object.fromEntries(
  Object.entries(SYNCED_TABLES).map(([name, table]) => {
    const map = new Map<string, string>();
    for (const [key, column] of Object.entries(table as unknown as Record<string, { name?: string }>)) {
      if (column && typeof column === "object" && typeof column.name === "string") map.set(column.name, key);
    }
    return [name, map];
  }),
);

function fromServer(table: string, data: Record<string, unknown>): Record<string, unknown> {
  const map = COLUMN_MAP[table];
  const out: Record<string, unknown> = {};
  if (!map) return out;
  for (const [column, value] of Object.entries(data)) {
    const key = map.get(column);
    if (key) out[key] = value;
  }
  return out;
}

export const sqliteSyncStore: SyncStore = {
  pendingShop() {
    const s = db.select().from(shops).where(eq(shops.serverSynced, false)).get();
    if (!s) return null;
    return { id: s.id, name: s.name, activity_type: s.activityType, zone: s.zone, city: s.city, phone: s.phone };
  },
  markShopSynced(shopId) {
    db.update(shops).set({ serverSynced: true }).where(eq(shops.id, shopId)).run();
  },
  dirtyProfile() {
    if (getState("profile_dirty") !== "1") return null;
    const s = useSettings.getState();
    return {
      usage_mode: s.usageMode,
      ...(s.mainDifficulty ? { main_difficulty: s.mainDifficulty } : {}),
      ...(s.language ? { language: s.language } : {}),
    };
  },
  clearDirtyProfile() {
    db.delete(syncState).where(eq(syncState.key, "profile_dirty")).run();
    const s = useSettings.getState();
    db.update(profile).set({ usageMode: s.usageMode, mainDifficulty: s.mainDifficulty }).run();
  },
  dirtyShop() {
    // Clé « shop_dirty:<id> » ; l'ancienne clé « shop_dirty » visait l'unique boutique.
    const keys = db
      .select({ key: syncState.key })
      .from(syncState)
      .where(or(eq(syncState.key, "shop_dirty"), like(syncState.key, "shop_dirty:%")))
      .all()
      .map((r) => r.key);
    for (const key of keys) {
      const id = key === "shop_dirty" ? null : key.slice("shop_dirty:".length);
      const s = db
        .select()
        .from(shops)
        .where(id ? and(eq(shops.id, id), eq(shops.serverSynced, true)) : eq(shops.serverSynced, true))
        .get();
      if (s) return { id: s.id, patch: shopProfilePatch(s) };
      if (key === "shop_dirty") db.delete(syncState).where(eq(syncState.key, key)).run();
    }
    return null;
  },
  clearDirtyShop(shopId) {
    db.delete(syncState).where(inArray(syncState.key, ["shop_dirty", `shop_dirty:${shopId}`])).run();
  },
  outboxShops() {
    return db
      .selectDistinct({ shopId: outbox.shopId })
      .from(outbox)
      .where(isNotNull(outbox.shopId))
      .all()
      .map((r) => r.shopId!);
  },
  takeBatch(shopId, max, newBatchId, withUnassigned) {
    const mine = withUnassigned ? or(eq(outbox.shopId, shopId), isNull(outbox.shopId)) : eq(outbox.shopId, shopId);
    return db.transaction((tx) => {
      const inflight = tx
        .select({ b: outbox.batchId })
        .from(outbox)
        .where(and(isNotNull(outbox.batchId), mine))
        .limit(1)
        .get();
      let batchId = inflight?.b ?? null;
      if (!batchId) {
        const ids = tx
          .select({ id: outbox.id })
          .from(outbox)
          .where(and(isNull(outbox.batchId), mine))
          .orderBy(asc(outbox.id))
          .limit(max)
          .all()
          .map((r) => r.id);
        if (ids.length === 0) return null;
        batchId = newBatchId();
        tx.update(outbox).set({ batchId }).where(inArray(outbox.id, ids)).run();
      }
      const rows = tx.select().from(outbox).where(eq(outbox.batchId, batchId)).orderBy(asc(outbox.id)).all();
      tx.update(outbox)
        .set({ attempts: sql`${outbox.attempts} + 1` })
        .where(eq(outbox.batchId, batchId))
        .run();
      const items: OutboxItem[] = rows.map((r) => ({
        id: r.id,
        tableName: r.tableName,
        rowId: r.rowId,
        op: r.op,
        payload: r.payload,
        baseVersion: r.baseVersion,
        fields: r.fields ?? null,
      }));
      return { batchId, items };
    });
  },
  completeBatch(batchId) {
    db.delete(outbox).where(eq(outbox.batchId, batchId)).run();
  },
  logRejected(rejected) {
    if (rejected.length === 0) return;
    // Gardé pour le diagnostic (écran d'aide, retour d'expérience) : jamais bloquant.
    const previous = JSON.parse(getState("last_rejected") ?? "[]") as unknown[];
    setState("last_rejected", JSON.stringify([...rejected, ...previous].slice(0, 50)));
  },
  getCursor(shopId) {
    return Number(getState(`cursor:${shopId}`) ?? 0);
  },
  setCursor(shopId, cursor) {
    setState(`cursor:${shopId}`, String(cursor));
  },
  applyPulled(rows: PulledRow[]) {
    let applied = 0;
    db.transaction((tx) => {
      const pending = new Set(
        tx.select({ id: outbox.rowId }).from(outbox).all().map((r) => r.id),
      );
      for (const row of rows) {
        const table = SYNCED_TABLES[row.table as SyncedTableName];
        if (!table || pending.has(row.id)) continue;
        const values = { ...fromServer(row.table, row.data), serverSeq: row.server_seq };
        tx.insert(table)
          .values(values as never)
          .onConflictDoUpdate({ target: table.id, set: values as never })
          .run();
        applied++;
      }
    });
    return applied;
  },
  pendingCount() {
    return db.select({ n: sql<number>`count(*)` }).from(outbox).get()?.n ?? 0;
  },
};

export const _testing = { fromServer };
