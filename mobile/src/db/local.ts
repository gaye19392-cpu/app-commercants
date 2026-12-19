/**
 * Écritures locales : chaque modification d'une table synchronisée est enregistrée dans
 * SQLite ET dans l'outbox, dans la même transaction. L'écran n'attend jamais le réseau.
 */
import { eq, like, sql } from "drizzle-orm";

import { nowIso } from "@/lib/ids";

import { db } from "./client";
import { outbox, shops, SYNCED_TABLES, syncState, type SyncedTableName } from "./schema";

type Row = Record<string, unknown> & { id: string };

/** Colonnes qui n'existent que sur le téléphone : jamais envoyées au serveur. */
const LOCAL_ONLY = new Set(["localPhotoUri", "serverSeq"]);

/** Nom de colonne SQL (snake_case) pour l'envoi au serveur. */
export function toServerColumns(table: SyncedTableName, row: Record<string, unknown>) {
  const columns = SYNCED_TABLES[table] as unknown as Record<string, { name?: string }>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (LOCAL_ONLY.has(key)) continue;
    const name = columns[key]?.name ?? key;
    out[name] = value;
  }
  return out;
}

export type LocalWrite = {
  table: SyncedTableName;
  row: Row & { shopId: string };
  changedFields?: string[];
  baseVersion?: number | null;
};

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function writeOne(tx: Tx, w: LocalWrite): void {
  const t = SYNCED_TABLES[w.table];
  const values = { ...w.row, updatedAt: nowIso() };
  tx.insert(t)
    .values(values as never)
    .onConflictDoUpdate({ target: t.id, set: values as never })
    .run();
  const fields = w.changedFields?.map((f) => Object.keys(toServerColumns(w.table, { [f]: null }))[0]!);
  tx.insert(outbox)
    .values({
      tableName: w.table,
      rowId: w.row.id,
      shopId: w.row.shopId,
      op: "upsert",
      payload: toServerColumns(w.table, values),
      baseVersion: w.baseVersion ?? null,
      fields: fields ?? null,
    })
    .run();
}

/**
 * Enregistre plusieurs lignes d'un coup (ex. une vente et ses lignes), dans UNE transaction :
 * tout est écrit, ou rien. `extra` permet d'ajouter des mises à jour locales (stock) dans
 * la même transaction.
 */
export function saveManyLocal(writes: LocalWrite[], extra?: (tx: Tx) => void): void {
  db.transaction((tx) => {
    for (const w of writes) writeOne(tx, w);
    extra?.(tx);
  });
}

/** Crée ou modifie une ligne localement et la met dans la file d'envoi. */
export function saveLocal(
  table: SyncedTableName,
  row: Row & { shopId: string },
  options: { changedFields?: string[]; baseVersion?: number | null } = {},
): void {
  saveManyLocal([{ table, row, ...options }]);
}

/** Suppression logique, propagée aux autres appareils. */
export function deleteLocal(table: SyncedTableName, id: string): void {
  const t = SYNCED_TABLES[table];
  db.transaction((tx) => {
    const shopId = tx.select({ shopId: t.shopId }).from(t).where(eq(t.id, id)).get()?.shopId ?? null;
    tx.update(t)
      .set({ deletedAt: nowIso() } as never)
      .where(eq(t.id, id))
      .run();
    tx.insert(outbox).values({ tableName: table, rowId: id, shopId, op: "delete", payload: {} }).run();
  });
}

/**
 * Envoie un changement « brut » sans réécrire la ligne locale (ex. réassort : on envoie
 * `stock_delta`, le serveur l'ajoute à SON stock au lieu de l'écraser).
 */
export function queueRawChange(table: SyncedTableName, rowId: string, payload: Record<string, unknown>, fields: string[]): void {
  const t = SYNCED_TABLES[table];
  const shopId = (payload.shop_id as string | undefined) ?? db.select({ shopId: t.shopId }).from(t).where(eq(t.id, rowId)).get()?.shopId ?? null;
  db.insert(outbox).values({ tableName: table, rowId, shopId, op: "upsert", payload, fields }).run();
}

export function getState(key: string): string | null {
  return db.select().from(syncState).where(eq(syncState.key, key)).get()?.value ?? null;
}

export function setState(key: string, value: string): void {
  db.insert(syncState)
    .values({ key, value })
    .onConflictDoUpdate({ target: syncState.key, set: { value } })
    .run();
}

export function deleteState(key: string): void {
  db.delete(syncState).where(eq(syncState.key, key)).run();
}

export function pendingCount(): number {
  return db.select({ n: sql<number>`count(*)` }).from(outbox).get()?.n ?? 0;
}

/**
 * Efface une boutique du téléphone et tout ce qui la concerne (l'employé a été retiré de
 * l'équipe, ou il a quitté la boutique) : ses lignes, ses envois en attente, son curseur.
 */
export function wipeShopData(shopId: string): void {
  db.transaction((tx) => {
    for (const t of Object.values(SYNCED_TABLES)) tx.delete(t).where(eq(t.shopId, shopId)).run();
    tx.delete(outbox).where(eq(outbox.shopId, shopId)).run();
    tx.delete(syncState).where(like(syncState.key, `%:${shopId}`)).run();
    tx.delete(shops).where(eq(shops.id, shopId)).run();
  });
}

/** Efface toutes les données locales (changement de compte sur ce téléphone). */
export function wipeLocalData(): void {
  db.transaction((tx) => {
    for (const t of Object.values(SYNCED_TABLES)) tx.delete(t).run();
    tx.run(sql`DELETE FROM outbox`);
    tx.run(sql`DELETE FROM sync_state`);
    tx.run(sql`DELETE FROM shops`);
    tx.run(sql`DELETE FROM profile`);
  });
}
