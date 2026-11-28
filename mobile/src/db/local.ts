/**
 * Écritures locales : chaque modification d'une table synchronisée est enregistrée dans
 * SQLite ET dans l'outbox, dans la même transaction. L'écran n'attend jamais le réseau.
 */
import { eq, sql } from "drizzle-orm";

import { nowIso } from "@/lib/ids";

import { db } from "./client";
import { outbox, SYNCED_TABLES, syncState, type SyncedTableName } from "./schema";

type Row = Record<string, unknown> & { id: string };

/** Nom de colonne SQL (snake_case) pour l'envoi au serveur. */
function toServerColumns(table: SyncedTableName, row: Record<string, unknown>) {
  const columns = SYNCED_TABLES[table] as unknown as Record<string, { name?: string }>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const name = columns[key]?.name ?? key;
    out[name] = value;
  }
  return out;
}

/**
 * Crée ou modifie une ligne localement et la met dans la file d'envoi.
 * `changedFields` (noms camelCase) sert à la fusion champ par champ côté serveur.
 */
export function saveLocal(
  table: SyncedTableName,
  row: Row & { shopId: string },
  options: { changedFields?: string[]; baseVersion?: number | null } = {},
): void {
  const t = SYNCED_TABLES[table];
  const values = { ...row, updatedAt: nowIso() };
  db.transaction((tx) => {
    tx.insert(t)
      .values(values as never)
      .onConflictDoUpdate({ target: t.id, set: values as never })
      .run();
    const fields = options.changedFields?.map((f) => Object.keys(toServerColumns(table, { [f]: null }))[0]!);
    tx.insert(outbox)
      .values({
        tableName: table,
        rowId: row.id,
        op: "upsert",
        payload: toServerColumns(table, values),
        baseVersion: options.baseVersion ?? null,
        fields: fields ?? null,
      })
      .run();
  });
}

/** Suppression logique, propagée aux autres appareils. */
export function deleteLocal(table: SyncedTableName, id: string): void {
  const t = SYNCED_TABLES[table];
  db.transaction((tx) => {
    tx.update(t)
      .set({ deletedAt: nowIso() } as never)
      .where(eq(t.id, id))
      .run();
    tx.insert(outbox).values({ tableName: table, rowId: id, op: "delete", payload: {} }).run();
  });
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

export function pendingCount(): number {
  return db.select({ n: sql<number>`count(*)` }).from(outbox).get()?.n ?? 0;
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
