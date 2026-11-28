import { defineConfig } from "drizzle-kit";

// Migrations SQLite locales, embarquées dans l'application (useMigrations d'expo-sqlite).
export default defineConfig({
  dialect: "sqlite",
  driver: "expo",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
});
