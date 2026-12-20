/**
 * Messages groupés : préparés sur le téléphone (hors ligne), envoyés client par client par
 * WhatsApp ou SMS, chaque envoi noté (« sent ») et synchronisé pour le patron et le gérant.
 */
import { and, asc, desc, eq, gte, isNotNull, isNull, max, sql } from "drizzle-orm";
import { useLiveQuery } from "drizzle-orm/expo-sqlite";
import { useMemo } from "react";

import { db } from "@/db/client";
import { saveLocal } from "@/db/local";
import { campaigns, customers, products, sales, shops } from "@/db/schema";
import {
  campaignEffect,
  messageError,
  parseSent,
  type CampaignEffect,
  type Channel,
  type CustomerForBroadcast,
  type Recipient,
  type Template,
} from "@/domain/broadcast";
import { promoActive } from "@/domain/promo";
import { newId } from "@/lib/ids";
import { publicBaseUrl } from "@/lib/config";
import { deviceId } from "@/store/session";

export type Campaign = typeof campaigns.$inferSelect;
type Product = typeof products.$inferSelect;

export type CampaignInput = {
  shopId: string;
  template: Template;
  channel: Channel;
  message: string;
  greeting: boolean;
  productId: string | null;
  recipients: Recipient[];
};

export function createCampaign(input: CampaignInput): string {
  const error = messageError(input.message, input.recipients.length);
  if (error) throw new Error(error);
  const id = newId();
  saveLocal("campaigns", {
    id,
    shopId: input.shopId,
    template: input.template,
    channel: input.channel,
    message: input.message.trim(),
    greeting: input.greeting,
    productId: input.productId,
    recipients: JSON.stringify(input.recipients.map((r) => ({ id: r.id, name: r.name.slice(0, 80), phone: r.phone }))),
    sent: "[]",
    deviceId: deviceId(),
  });
  return id;
}

/** Le client a reçu son message (WhatsApp ou SMS ouvert pour lui). Sans effet s'il l'a déjà. */
export function markSent(campaignId: string, customerId: string): void {
  const c = db.select().from(campaigns).where(eq(campaigns.id, campaignId)).get();
  if (!c) return;
  const sent = parseSent(c.sent);
  if (sent.includes(customerId)) return;
  saveLocal("campaigns", { ...c, sent: JSON.stringify([...sent, customerId]) }, { changedFields: ["sent"], baseVersion: c.version });
}

/** Message retiré de l'historique (les envois déjà faits restent faits). */
export function deleteCampaign(campaignId: string): void {
  const c = db.select().from(campaigns).where(eq(campaigns.id, campaignId)).get();
  if (!c) return;
  saveLocal("campaigns", { ...c, deletedAt: new Date().toISOString() }, { changedFields: ["deletedAt"], baseVersion: c.version });
}

/** Clients de la boutique avec leur dernier achat (pour choisir à qui écrire). */
export function useBroadcastCustomers(shopId: string): CustomerForBroadcast[] {
  const list = useLiveQuery(
    db.select().from(customers).where(and(eq(customers.shopId, shopId), isNull(customers.deletedAt))),
    [shopId],
  ).data;
  const visits = useLiveQuery(
    db
      .select({ customerId: sales.customerId, last: max(sales.soldAt) })
      .from(sales)
      .where(and(eq(sales.shopId, shopId), isNotNull(sales.customerId)))
      .groupBy(sales.customerId),
    [shopId],
  ).data;
  return useMemo(() => {
    const last = new Map(visits.map((v) => [v.customerId, v.last]));
    return list.map((c) => ({
      id: c.id,
      name: c.name,
      phone: c.phone,
      promoConsent: c.promoConsent,
      lastVisit: last.get(c.id)?.slice(0, 10) ?? null,
    }));
  }, [list, visits]);
}

export function useCampaigns(shopId: string): Campaign[] {
  return useLiveQuery(
    db
      .select()
      .from(campaigns)
      .where(and(eq(campaigns.shopId, shopId), isNull(campaigns.deletedAt)))
      .orderBy(desc(campaigns.createdAt)),
    [shopId],
  ).data;
}

export function useCampaign(id: string): Campaign | null {
  return useLiveQuery(db.select().from(campaigns).where(eq(campaigns.id, id)), [id]).data[0] ?? null;
}

/** Lien de la page publique de la boutique, si elle est visible en ligne. */
export function shopLink(shopId: string): string | null {
  const shop = db.select().from(shops).where(eq(shops.id, shopId)).get();
  return shop?.isPublic && shop.slug ? `${publicBaseUrl()}/s/${shop.slug}` : null;
}

/** Produit de départ : celui demandé, sinon (pour une promo) le premier produit en promotion. */
export function startProduct(shopId: string, productId: string | null, template: Template, today: string): Product | null {
  if (productId) return db.select().from(products).where(eq(products.id, productId)).get() ?? null;
  if (template !== "promo") return null;
  return (
    db
      .select()
      .from(products)
      .where(and(eq(products.shopId, shopId), isNull(products.deletedAt), isNotNull(products.promoPrice)))
      .orderBy(asc(products.name))
      .all()
      .find((p) => promoActive(p, today)) ?? null
  );
}

/**
 * Effet de chaque message (clients revenus acheter dans les 7 jours), recalculé à chaque vente.
 * Une seule lecture des ventes au nom d'un client depuis le plus ancien message.
 */
export function useCampaignEffects(shopId: string, list: Campaign[]): Map<string, CampaignEffect> {
  const since = list.reduce((min, c) => (c.createdAt < min ? c.createdAt : min), list[0]?.createdAt ?? "9999");
  const rows = useLiveQuery(
    db
      .select({ customerId: sales.customerId, total: sales.total, soldAt: sales.soldAt })
      .from(sales)
      .where(
        and(
          eq(sales.shopId, shopId),
          isNotNull(sales.customerId),
          gte(sales.soldAt, since),
          isNull(sales.reversesId),
          sql`${sales.id} NOT IN (SELECT reverses_id FROM ${sales} WHERE reverses_id IS NOT NULL)`,
        ),
      ),
    [shopId, since],
  ).data;
  return useMemo(() => {
    const now = new Date();
    return new Map(list.map((c) => [c.id, campaignEffect({ createdAt: c.createdAt, sent: parseSent(c.sent) }, rows, now)]));
  }, [list, rows]);
}
