/**
 * Export des données : fichier JSON partagé (WhatsApp, e-mail, Drive…).
 * En ligne, le serveur fournit l'export complet. Sans internet (ou en démonstration),
 * l'application exporte ce qui est sur le téléphone.
 */
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { api } from "@/api";
import { db } from "@/db/client";
import { SYNCED_TABLES, shops } from "@/db/schema";
import { useSession } from "@/store/session";

import { todayIso } from "@/domain/debts";

export function localExport(): Record<string, unknown> {
  const tables = Object.fromEntries(
    Object.entries(SYNCED_TABLES).map(([name, table]) => [name, db.select().from(table).all()]),
  );
  return {
    format: "mon-commerce-export-local/1",
    exported_at: new Date().toISOString(),
    source: "phone",
    shops: db.select().from(shops).all(),
    ...tables,
  };
}

export async function exportMyData(): Promise<{ source: "server" | "phone" }> {
  let data: Record<string, unknown>;
  let source: "server" | "phone" = "server";
  if (useSession.getState().demo) {
    data = localExport();
    source = "phone";
  } else {
    try {
      data = await api.exportData();
    } catch {
      data = localExport();
      source = "phone";
    }
  }
  const file = new File(Paths.cache, `mon-commerce-${todayIso()}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify(data, null, 2));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: "application/json", UTI: "public.json", dialogTitle: "Mes données" });
  }
  return { source };
}
