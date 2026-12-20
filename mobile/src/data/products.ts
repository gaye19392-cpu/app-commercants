/**
 * Stock (module 3) : produits, prix, seuils d'alerte, réassort, marge.
 * Le stock baisse à chaque vente (data/sales.ts) ; le réassort envoie un `stock_delta`
 * que le serveur AJOUTE à son stock (jamais écrasé : deux téléphones peuvent vendre en même temps).
 */
import { and, asc, eq, isNull, like, ne, or, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { deleteLocal, saveLocal, saveManyLocal, type LocalWrite } from "@/db/local";
import { products } from "@/db/schema";
import { normalizeBarcode } from "@/domain/barcode";
import { promoError } from "@/domain/promo";
import { wholesaleError } from "@/domain/wholesale";
import { newId } from "@/lib/ids";
import { deletePhoto } from "@/lib/photos";
import { deviceId } from "@/store/session";

import { priceChangeWrite, type PriceContext } from "./priceChanges";
import { recordMovements } from "./stockMovements";

export type Product = typeof products.$inferSelect;
export type StockLevel = "out" | "low" | "ok";

export function stockLevel(qty: number, threshold: number): StockLevel {
  if (qty <= 0) return "out";
  if (threshold > 0 && qty <= threshold) return "low";
  return "ok";
}

/** Ce que le commerçant gagne par unité vendue. */
export function unitMargin(buyPrice: number, sellPrice: number): number {
  return sellPrice - buyPrice;
}

export type ProductInput = {
  name: string;
  buyPrice: number;
  sellPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  unit?: string | null;
  /** Prix de gros et quantité minimum : les deux ou aucun (null). */
  wholesalePrice?: number | null;
  wholesaleMinQty?: number | null;
  /** Promotion : prix promo et dernier jour (AAAA-MM-JJ, null : sans fin). */
  promoPrice?: number | null;
  promoUntil?: string | null;
  /** Code-barres (normalisé à l'enregistrement) ; null : aucun. */
  barcode?: string | null;
  localPhotoUri?: string | null;
  /** Fournisseur habituel (liste de réassort) ; null : aucun. */
  supplierId?: string | null;
};

function validate(input: ProductInput) {
  if (!input.name.trim()) throw new Error("name_required");
  if (!Number.isInteger(input.sellPrice) || input.sellPrice <= 0) throw new Error("price_required");
  if (input.buyPrice < 0 || input.lowStockThreshold < 0) throw new Error("invalid");
  const wholesale = wholesaleError(input.sellPrice, input.wholesalePrice ?? null, input.wholesaleMinQty ?? null);
  if (wholesale) throw new Error(wholesale);
  const promo = promoError(input.sellPrice, input.promoPrice ?? null);
  if (promo) throw new Error(promo);
}

export function createProduct(shopId: string, input: ProductInput): string {
  validate(input);
  const barcode = normalizeBarcode(input.barcode);
  const id = newId();
  saveLocal("products", {
    id,
    shopId,
    name: input.name.trim(),
    buyPrice: input.buyPrice,
    sellPrice: input.sellPrice,
    stockQty: input.stockQty,
    lowStockThreshold: input.lowStockThreshold,
    unit: input.unit ?? null,
    wholesalePrice: input.wholesalePrice ?? null,
    wholesaleMinQty: input.wholesaleMinQty ?? null,
    promoPrice: input.promoPrice ?? null,
    promoUntil: input.promoPrice != null ? (input.promoUntil ?? null) : null,
    barcode,
    localPhotoUri: input.localPhotoUri ?? null,
    supplierId: input.supplierId ?? null,
    deviceId: deviceId(),
  });
  return id;
}

/** Modification (nom, prix, seuil, photo). Le stock se change avec restock(). */
/**
 * Modifie la fiche. Si le prix d'achat ou de vente change, le changement est gardé dans
 * l'historique des prix (même transaction), avec son origine (fiche, arrivage, fournisseur).
 */
export function updateProduct(id: string, patch: Partial<Omit<ProductInput, "stockQty">>, price: PriceContext = { source: "edit" }): void {
  const current = db.select().from(products).where(eq(products.id, id)).get();
  if (!current) return;
  if (patch.barcode !== undefined) patch = { ...patch, barcode: normalizeBarcode(patch.barcode) };
  if (patch.promoPrice === null) patch = { ...patch, promoUntil: null }; // pas de date sans promotion
  const next = { ...current, ...patch, name: (patch.name ?? current.name).trim() };
  validate({ ...next, stockQty: current.stockQty });
  if (patch.localPhotoUri !== undefined && patch.localPhotoUri !== current.localPhotoUri) deletePhoto(current.localPhotoUri);
  const changed: string[] = (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => k !== "localPhotoUri" && patch[k] !== current[k]);
  // Prix et quantité de gros vont ensemble : un autre téléphone ne doit jamais garder l'un sans l'autre.
  if (changed.includes("wholesalePrice") !== changed.includes("wholesaleMinQty")) {
    changed.push(changed.includes("wholesalePrice") ? "wholesaleMinQty" : "wholesalePrice");
  }
  // Promotion : prix et date de fin ensemble (relancer une promotion change souvent les deux).
  if (changed.includes("promoPrice") !== changed.includes("promoUntil")) {
    changed.push(changed.includes("promoPrice") ? "promoUntil" : "promoPrice");
  }
  // Photo seule : changement local uniquement (la photo ne part pas encore au serveur).
  if (changed.length === 0) {
    db.update(products).set({ localPhotoUri: next.localPhotoUri }).where(eq(products.id, id)).run();
    return;
  }
  const writes: LocalWrite[] = [{ table: "products", row: { ...next, deviceId: deviceId() }, changedFields: changed, baseVersion: current.version }];
  const history = priceChangeWrite(current.shopId, id, current, next, price);
  if (history) writes.push(history);
  saveManyLocal(writes);
}

/**
 * Réassort (+) ou correction (−) depuis la fiche produit : noté dans l'historique du stock
 * (stock_movements), ajouté au stock du serveur, jamais écrasé.
 */
export function restock(id: string, delta: number): void {
  if (!Number.isInteger(delta) || delta === 0) return;
  const shopId = db.select({ shopId: products.shopId }).from(products).where(eq(products.id, id)).get()?.shopId;
  if (!shopId) return;
  recordMovements(shopId, [{ productId: id, kind: delta > 0 ? "restock" : "adjust", qtyDelta: delta }]);
}

/** Produit (non supprimé) qui porte ce code-barres ; le plus ancien si le code est en double. */
export function findByBarcode(shopId: string, raw: string): Product | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  return (
    db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), eq(products.barcode, code), isNull(products.deletedAt)))
      .orderBy(asc(products.createdAt))
      .get() ?? null
  );
}

/** Autre produit qui a déjà ce code (pour prévenir avant d'enregistrer). */
export function barcodeOwner(shopId: string, raw: string, exceptId?: string): Product | null {
  const code = normalizeBarcode(raw);
  if (!code) return null;
  return (
    db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), eq(products.barcode, code), isNull(products.deletedAt), exceptId ? ne(products.id, exceptId) : undefined))
      .get() ?? null
  );
}

export function deleteProduct(id: string): void {
  const current = db.select().from(products).where(eq(products.id, id)).get();
  deleteLocal("products", id);
  deletePhoto(current?.localPhotoUri ?? null);
}

export function useStock(shopId: string, search: string) {
  const q = useLiveQuery(
    db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), isNull(products.deletedAt), or(like(products.name, `%${search.trim()}%`), eq(products.barcode, normalizeBarcode(search) ?? "\u0000"))))
      .orderBy(
        // Épuisés et bientôt épuisés d'abord.
        sql`CASE WHEN ${products.stockQty} <= 0 THEN 0 WHEN ${products.lowStockThreshold} > 0 AND ${products.stockQty} <= ${products.lowStockThreshold} THEN 1 ELSE 2 END`,
        asc(products.name),
      ),
    [shopId, search],
  );
  return q.data;
}

export function useProduct(id: string) {
  return useLiveQuery(db.select().from(products).where(eq(products.id, id)), [id]).data[0] ?? null;
}
