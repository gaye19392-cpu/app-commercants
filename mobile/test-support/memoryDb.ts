/** Base SQLite réelle en mémoire (better-sqlite3 + mêmes migrations Drizzle que le téléphone). */
/* eslint-disable @typescript-eslint/no-require-imports */
export function createMemoryDb() {
  const Database = require("better-sqlite3");
  const { drizzle } = require("drizzle-orm/better-sqlite3");
  const schema = require("@/db/schema");
  const migrations = require("@/db/migrations").default;
  const sqlite = new Database(":memory:");
  for (const sqlText of Object.values(migrations.migrations) as string[]) {
    sqlite.exec(sqlText.replaceAll("--> statement-breakpoint", ""));
  }
  return { db: drizzle(sqlite, { schema }), sqlite, schema, migrations };
}

export function clearTables(sqlite: { exec: (s: string) => void }) {
  for (const t of ["sales", "sale_items", "sale_payments", "expenses", "products", "customers", "debts", "payments", "cash_closings", "stock_movements", "product_lots", "price_changes", "suppliers", "supplier_purchases", "reminders", "invoices", "campaigns", "outbox"]) {
    sqlite.exec(`DELETE FROM ${t}`);
  }
}
