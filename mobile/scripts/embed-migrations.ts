/**
 * Embarque les migrations SQLite générées par drizzle-kit dans un fichier TypeScript
 * (src/db/migrations/index.ts), pour que Metro les charge sans plugin d'import de .sql.
 * Lancé automatiquement par `npm run db:generate`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dir = resolve(import.meta.dirname, "../src/db/migrations");
const journal = JSON.parse(readFileSync(resolve(dir, "meta/_journal.json"), "utf8")) as {
  entries: { idx: number; tag: string }[];
};

const lines = journal.entries.map((entry) => {
  const sql = readFileSync(resolve(dir, `${entry.tag}.sql`), "utf8");
  const key = `m${String(entry.idx).padStart(4, "0")}`;
  return `    ${key}: ${JSON.stringify(sql)},`;
});

const out = `// FICHIER GÉNÉRÉ par scripts/embed-migrations.ts : ne pas modifier.
import journal from "./meta/_journal.json";

export default {
  journal,
  migrations: {
${lines.join("\n")}
  },
};
`;
writeFileSync(resolve(dir, "index.ts"), out);
console.log(`${journal.entries.length} migration(s) embarquée(s) dans src/db/migrations/index.ts`);
