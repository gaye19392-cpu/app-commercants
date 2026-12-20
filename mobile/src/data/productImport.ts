/**
 * Import Excel / CSV des produits : choix du fichier, lecture, plan (domain/productImport),
 * puis écriture locale en UNE transaction (tout ou rien), envoyée au serveur par l'outbox.
 */
import * as DocumentPicker from "expo-document-picker";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { File as FsFile, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { db } from "@/db/client";
import { saveManyLocal, type LocalWrite } from "@/db/local";
import { products } from "@/db/schema";
import { planImport, templateSheet, type ExistingProduct, type ImportPlan } from "@/domain/productImport";
import { newId } from "@/lib/ids";
import { readSheet } from "@/lib/sheetRead";
import { buildXlsx } from "@/lib/xlsx";

import { priceChangeWrite } from "./priceChanges";
import { prepareMovements } from "./stockMovements";
import { deviceId } from "@/store/session";

export const IMPORT_MIME_TYPES = [
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "text/csv",
  "text/comma-separated-values",
  "text/plain",
];

export function existingProducts(shopId: string): ExistingProduct[] {
  return db
    .select({
      id: products.id,
      name: products.name,
      sellPrice: products.sellPrice,
      buyPrice: products.buyPrice,
      stockQty: products.stockQty,
      lowStockThreshold: products.lowStockThreshold,
      unit: products.unit,
      category: products.category,
      wholesalePrice: products.wholesalePrice,
      wholesaleMinQty: products.wholesaleMinQty,
      barcode: products.barcode,
    })
    .from(products)
    .where(and(eq(products.shopId, shopId), isNull(products.deletedAt)))
    .orderBy(asc(products.name))
    .all();
}

export type PickedFile = { name: string; plan: ImportPlan };

/** Ouvre le sélecteur de fichiers et prépare le plan. null si la personne annule. */
export async function pickImportFile(shopId: string): Promise<PickedFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: IMPORT_MIME_TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets[0]) return null;
  const asset = res.assets[0];
  const bytes = asset.file ? new Uint8Array(await asset.file.arrayBuffer()) : await new FsFile(asset.uri).bytes();
  return { name: asset.name, plan: planFromBytes(shopId, bytes) };
}

export function planFromBytes(shopId: string, bytes: Uint8Array): ImportPlan {
  return planImport(readSheet(bytes), existingProducts(shopId));
}

/** Écrit le plan. Renvoie le nombre de produits créés et mis à jour. */
export function applyImport(shopId: string, plan: ImportPlan): { created: number; updated: number } {
  const device = deviceId();
  const writes: LocalWrite[] = plan.creates.map((p) => ({
    table: "products",
    row: {
      id: newId(),
      shopId,
      name: p.name,
      sellPrice: p.sellPrice,
      buyPrice: p.buyPrice,
      stockQty: p.stockQty,
      lowStockThreshold: p.lowStockThreshold,
      unit: p.unit,
      category: p.category,
      wholesalePrice: p.wholesalePrice,
      wholesaleMinQty: p.wholesaleMinQty,
      barcode: p.barcode,
      deviceId: device,
    },
  }));
  const ids = plan.updates.map((u) => u.id);
  const current = new Map(ids.length ? db.select().from(products).where(inArray(products.id, ids)).all().map((p) => [p.id, p]) : []);
  const deltas: { id: string; delta: number }[] = [];
  let updated = 0;
  for (const u of plan.updates) {
    const row = current.get(u.id);
    if (!row || row.deletedAt) continue;
    updated++;
    const changed = Object.keys(u.patch);
    // Prix et quantité de gros vont ensemble (voir updateProduct).
    if (changed.includes("wholesalePrice") !== changed.includes("wholesaleMinQty")) {
      changed.push(changed.includes("wholesalePrice") ? "wholesaleMinQty" : "wholesalePrice");
    }
    if (changed.length) {
      const next = { ...row, ...u.patch, deviceId: device };
      writes.push({ table: "products", row: next, changedFields: changed, baseVersion: row.version });
      // Nouveaux prix du fichier : gardés dans l'historique des prix.
      const history = priceChangeWrite(shopId, row.id, row, next, { source: "import" });
      if (history) writes.push(history);
    }
    if (u.stockDelta) deltas.push({ id: u.id, delta: u.stockDelta });
  }
  // Le stock du fichier est un comptage : noté comme un inventaire (différence avec le stock
  // actuel), dans la même transaction que les fiches produits.
  const counts = prepareMovements(
    shopId,
    deltas.map(({ id, delta }) => ({ productId: id, kind: "count" as const, qtyDelta: delta })),
  );
  saveManyLocal([...writes, ...counts.writes], counts.applyStock);
  return { created: plan.creates.length, updated };
}

/** Modèle Excel à remplir (ou le stock actuel, pour tout modifier d'un coup), puis partage. */
export async function shareTemplate(shopId: string, titles: { title: string; hint: string }): Promise<void> {
  const file = new FsFile(Paths.cache, "Mon-Commerce-produits.xlsx");
  if (file.exists) file.delete();
  file.create();
  file.write(buildXlsx([templateSheet(existingProducts(shopId), titles)]));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      UTI: "org.openxmlformats.spreadsheetml.sheet",
      dialogTitle: "Excel",
    });
  }
}
