/**
 * Commandes en ligne de la boutique : lues sur le serveur (il faut internet), puis
 * transformées en vente sur le téléphone (hors ligne possible). Si le serveur n'a pas pu
 * être prévenu, le lien commande → vente est gardé et renvoyé au prochain chargement :
 * une commande n'est jamais encaissée deux fois.
 */
import { and, eq } from "drizzle-orm";
import { create } from "zustand";

import { api, type ShopOrder, type ShopOrderStatus } from "@/api";
import { db } from "@/db/client";
import { deleteState, getState, setState } from "@/db/local";
import { customers, products } from "@/db/schema";
import { demoOrders, orderCartLines, phoneKey } from "@/domain/orders";
import { useSession } from "@/store/session";

import { createCustomer, recordCreditSale } from "./debts";
import { recordSale, type PaymentMethod } from "./sales";

const doneKey = (orderId: string) => `order-sale:${orderId}`;

/** Client de la boutique avec ce numéro, ou nouveau client (sa commande compte pour sa fidélité). */
export function customerForOrder(shopId: string, name: string, phone: string): string {
  const key = phoneKey(phone);
  const found = db
    .select({ id: customers.id, phone: customers.phone })
    .from(customers)
    .where(and(eq(customers.shopId, shopId)))
    .all()
    .find((c) => key && phoneKey(c.phone) === key);
  return found?.id ?? createCustomer({ shopId, name, phone, smsConsent: false });
}

/** Enregistre la vente de la commande (stock, caisse ou crédit, fidélité). */
export function saleFromOrder(shopId: string, order: ShopOrder, method: PaymentMethod): string {
  const existing = getState(doneKey(order.id));
  if (existing) return existing;
  const customerId = customerForOrder(shopId, order.customer_name, order.customer_phone);
  const cost = (id: string) => db.select({ c: products.buyPrice }).from(products).where(eq(products.id, id)).get()?.c ?? 0;
  const lines = orderCartLines(order, cost);
  const saleId =
    method === "credit"
      ? recordCreditSale({ shopId, customerId, amount: order.total, dueDate: null, lines }).saleId
      : recordSale({ shopId, total: 0, method, lines, customerId });
  setState(doneKey(order.id), saleId);
  return saleId;
}

type State = {
  open: ShopOrder[] | null;
  done: ShopOrder[] | null;
  loading: boolean;
  error: boolean;
  refresh: (withDone?: boolean) => Promise<void>;
  setStatus: (order: ShopOrder, status: ShopOrderStatus) => Promise<void>;
  complete: (order: ShopOrder, method: PaymentMethod) => string;
};

function replace(list: ShopOrder[] | null, order: ShopOrder): ShopOrder[] {
  return (list ?? []).map((o) => (o.id === order.id ? order : o));
}

export const useShopOrders = create<State>()((set, get) => ({
  open: null,
  done: null,
  loading: false,
  error: false,
  async refresh(withDone = false) {
    const { shop, demo } = useSession.getState();
    if (!shop) return;
    if (demo) {
      if (!get().open) set({ open: demoOrders(), done: [] });
      return;
    }
    set({ loading: true, error: false });
    try {
      const listed = await api.orders.list(shop.id);
      // Ventes déjà enregistrées sur le téléphone : on prévient le serveur maintenant.
      const closed = new Set<string>();
      for (const o of listed) {
        const saleId = getState(doneKey(o.id));
        if (!saleId) continue;
        closed.add(o.id);
        await api.orders.update(shop.id, o.id, "done", saleId);
        deleteState(doneKey(o.id));
      }
      const open = listed.filter((o) => !closed.has(o.id) && (o.status === "new" || o.status === "ready"));
      const done = withDone || closed.size ? await api.orders.list(shop.id, true) : get().done;
      set({ open, done, loading: false });
    } catch {
      set({ loading: false, error: true });
    }
  },
  async setStatus(order, status) {
    const { shop, demo } = useSession.getState();
    const next = demo ? { ...order, status } : await api.orders.update(shop!.id, order.id, status);
    if (status === "cancelled") {
      set({ open: (get().open ?? []).filter((o) => o.id !== order.id), done: [next, ...(get().done ?? [])] });
    } else {
      set({ open: replace(get().open, next) });
    }
  },
  complete(order, method) {
    const { shop, demo } = useSession.getState();
    const saleId = saleFromOrder(shop!.id, order, method);
    const closed: ShopOrder = { ...order, status: "done", sale_id: saleId, done_at: new Date().toISOString() };
    set({ open: (get().open ?? []).filter((o) => o.id !== order.id), done: [closed, ...(get().done ?? [])] });
    if (demo) {
      deleteState(doneKey(order.id));
    } else {
      void api.orders
        .update(shop!.id, order.id, "done", saleId)
        .then(() => deleteState(doneKey(order.id)))
        .catch(() => undefined); // renvoyé au prochain chargement
    }
    return saleId;
  },
}));

/** Commandes à traiter (nouvelles), pour les badges de l'accueil et de Plus. */
export const useNewOrdersCount = () => useShopOrders((s) => (s.open ?? []).filter((o) => o.status === "new").length);
