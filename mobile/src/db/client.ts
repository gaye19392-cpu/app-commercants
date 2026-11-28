/** Base SQLite locale (une par installation) et instance Drizzle. */
import { drizzle } from "drizzle-orm/expo-sqlite";
import { openDatabaseSync } from "expo-sqlite";

import migrations from "./migrations";
import * as schema from "./schema";

export const DATABASE_NAME = "commerce.db";

// enableChangeListener : les écrans (useLiveQuery) se mettent à jour à chaque écriture.
export const sqlite = openDatabaseSync(DATABASE_NAME, { enableChangeListener: true });
sqlite.execSync("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;");

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;
export { migrations, schema };
