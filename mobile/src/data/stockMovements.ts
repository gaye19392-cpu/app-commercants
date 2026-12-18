/**
 * Mouvements de stock (module pertes et inventaire) : chaque changement de stock est noté
 * avec son motif. Le stock local change tout de suite ; le serveur ajoute qty_delta au sien
 * à la réception (jamais écrasé, même si un autre téléphone vend en même temps).
 */
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";

import { db } from "@/db/client";
import { saveManyLocal, type LocalWrite } from "@/db/local";
import { products, stockMovements } from "@/db/schema";
import type { LossReason, MovementKind } from "@/domain/stockMovements";
import { newId, nowIso } from "@/lib/ids";
import { deviceId } from "@/store/session";

export type MovementInput = {
  productId: string;
  kind: MovementKind;
  qtyDelta: number;
  reason?: LossReason | null;
  note?: string | null;
};

type Tx = Parameters<NonNullable<Parameters<typeof saveManyLocal>[1]>>[0];

/**
 * Prépare des mouvements : lignes à écrire et mise à jour du stock local, à passer à
 * saveManyLocal (pour les écrire avec d'autres lignes dans la même transaction). Le prix
 * d'achat et le stock « avant » sont lus dans la base.
 */
export function prepareMovements(shopId: string, moves: MovementInput[], at = nowIso()): { writes: LocalWrite[]; applyStock: (tx: Tx) => void } {
  const ids = [...new Set(moves.map((m) => m.productId))];
  const current = new Map(
    ids.length
      ? db
          .select({ id: products.id, stockQty: products.stockQty, buyPrice: products.buyPrice })
          .from(products)
          .where(and(eq(products.shopId, shopId), inArray(products.id, ids)))
          .all()
          .map((p) => [p.id, p])
      : [],
  );
  const writes: LocalWrite[] = [];
  const running = new Map<string, number>();
  for (const m of moves) {
    const p = current.get(m.productId);
    if (!p) throw new Error("unknown_product");
    if (!Number.isInteger(m.qtyDelta)) throw new Error("invalid_qty");
    if (m.kind === "loss" && (m.qtyDelta >= 0 || !m.reason)) throw new Error("invalid_loss");
    if (m.kind === "restock" && m.qtyDelta <= 0) throw new Error("invalid_qty");
    if (m.kind !== "count" && m.qtyDelta === 0) throw new Error("invalid_qty");
    const before = running.get(m.productId) ?? p.stockQty;
    running.set(m.productId, before + m.qtyDelta);
    writes.push({
      table: "stock_movements",
      row: {
        id: newId(),
        shopId,
        productId: m.productId,
        kind: m.kind,
        reason: m.kind === "loss" ? m.reason! : null,
        qtyDelta: m.qtyDelta,
        qtyBefore: before,
        unitCost: p.buyPrice,
        movedAt: at,
        note: m.note?.trim().slice(0, 200) || null,
        deviceId: deviceId(),
      },
    });
  }
  const applyStock = (tx: Tx) => {
    for (const m of moves) {
      if (!m.qtyDelta) continue;
      tx.update(products).set({ stockQty: sql`${products.stockQty} + ${m.qtyDelta}` }).where(eq(products.id, m.productId)).run();
    }
  };
  return { writes, applyStock };
}

/** Enregistre des mouvements en UNE transaction (tout ou rien). Renvoie leurs identifiants. */
export function recordMovements(shopId: string, moves: MovementInput[], at = nowIso()): string[] {
  if (!moves.length) return [];
  const { writes, applyStock } = prepareMovements(shopId, moves, at);
  saveManyLocal(writes, applyStock);
  return writes.map((w) => w.row.id);
}

export function recordLoss(shopId: string, productId: string, qty: number, reason: LossReason, note?: string | null): string {
  if (!Number.isInteger(qty) || qty <= 0) throw new Error("invalid_qty");
  return recordMovements(shopId, [{ productId, kind: "loss", qtyDelta: -qty, reason, note }])[0]!;
}

/** Inventaire : pour chaque produit compté, l'écart avec le stock actuel (même s'il est nul). */
export function recordInventory(shopId: string, counts: { productId: string; counted: number }[]): number {
  if (!counts.length) return 0;
  const stock = new Map(
    db
      .select({ id: products.id, stockQty: products.stockQty })
      .from(products)
      .where(and(eq(products.shopId, shopId), inArray(products.id, counts.map((c) => c.productId))))
      .all()
      .map((p) => [p.id, p.stockQty]),
  );
  const moves = counts
    .filter((c) => stock.has(c.productId) && Number.isInteger(c.counted) && c.counted >= 0)
    .map((c) => ({ productId: c.productId, kind: "count" as const, qtyDelta: c.counted - stock.get(c.productId)! }));
  recordMovements(shopId, moves);
  return moves.length;
}

const movementColumns = {
  id: stockMovements.id,
  productId: stockMovements.productId,
  product: products.name,
  unit: products.unit,
  kind: stockMovements.kind,
  reason: stockMovements.reason,
  qtyDelta: stockMovements.qtyDelta,
  qtyBefore: stockMovements.qtyBefore,
  unitCost: stockMovements.unitCost,
  movedAt: stockMovements.movedAt,
  note: stockMovements.note,
};

export type Movement = {
  id: string;
  productId: string;
  product: string | null;
  unit: string | null;
  kind: MovementKind;
  reason: LossReason | null;
  qtyDelta: number;
  qtyBefore: number | null;
  unitCost: number;
  movedAt: string;
  note: string | null;
};

function movementsQuery(shopId: string, range?: { start: string; end: string }, productId?: string) {
  return db
    .select(movementColumns)
    .from(stockMovements)
    .leftJoin(products, eq(products.id, stockMovements.productId))
    .where(
      and(
        eq(stockMovements.shopId, shopId),
        isNull(stockMovements.deletedAt),
        range ? gte(stockMovements.movedAt, range.start) : undefined,
        range ? lt(stockMovements.movedAt, range.end) : undefined,
        productId ? eq(stockMovements.productId, productId) : undefined,
      ),
    )
    .orderBy(desc(stockMovements.movedAt), desc(stockMovements.createdAt));
}

export function listMovements(shopId: string, range?: { start: string; end: string }, productId?: string): Movement[] {
  return movementsQuery(shopId, range, productId).all() as Movement[];
}

export function useMovements(shopId: string, range: { start: string; end: string }): Movement[] {
  return useLiveQuery(movementsQuery(shopId, range), [shopId, range.start, range.end]).data as Movement[];
}

export function useProductMovements(shopId: string, productId: string, limit = 5): Movement[] {
  return useLiveQuery(movementsQuery(shopId, undefined, productId).limit(limit), [shopId, productId, limit]).data as Movement[];
}
