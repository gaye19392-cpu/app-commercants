/**
 * Achats groupés (module 9) : en ligne seulement (plusieurs boutiques). La dernière liste
 * reçue reste en mémoire pendant la session. Mode démonstration : exemples locaux.
 */
import { create } from "zustand";

import { api, type GroupOrder, type GroupOrderCreate } from "@/api";
import { addDays, todayIso } from "@/domain/debts";
import { useSession } from "@/store/session";

export function demoGroupOrders(): GroupOrder[] {
  const today = todayIso();
  return [
    { id: "g1", product_label: "Sac de riz 50 kg", target_price: 18000, target_qty: 20, deadline: addDays(today, 6), joined_qty: 14, participants: 4, status: "open", my_qty: 0, is_organizer: false, organizer_name: "Chez Awa", organizer_place: "Médina, Dakar", organizer_whatsapp: "https://wa.me/221781234567" },
    { id: "g2", product_label: "Bidon d'huile 20 L", target_price: 22000, target_qty: 10, deadline: addDays(today, 12), joined_qty: 10, participants: 3, status: "reached", my_qty: 3, is_organizer: false, organizer_name: "Épicerie Ndiaye", organizer_place: "Parcelles Assainies, Dakar", organizer_whatsapp: "https://wa.me/221771112233" },
    { id: "g3", product_label: "Carton de sucre 25 kg", target_price: 15500, target_qty: 15, deadline: addDays(today, 20), joined_qty: 5, participants: 1, status: "open", my_qty: 5, is_organizer: true, organizer_name: "Boutique Moussa", organizer_place: "Parcelles Assainies, Dakar", organizer_whatsapp: null },
  ];
}

/** Recalcule l'état d'une proposition après un changement local (démonstration). */
export function withQty(order: GroupOrder, qty: number): GroupOrder {
  const joined = order.joined_qty - order.my_qty + qty;
  const participants = order.participants + (order.my_qty === 0 && qty > 0 ? 1 : 0) - (order.my_qty > 0 && qty === 0 ? 1 : 0);
  const status = order.status === "cancelled" || order.status === "closed" ? order.status : joined >= order.target_qty ? "reached" : "open";
  return { ...order, my_qty: qty, joined_qty: joined, participants, status };
}

type State = {
  orders: GroupOrder[] | null;
  loading: boolean;
  error: boolean;
  refresh: () => Promise<void>;
  propose: (order: GroupOrderCreate) => Promise<void>;
  participate: (orderId: string, qty: number) => Promise<void>;
  cancel: (orderId: string) => Promise<void>;
};

async function run(set: (s: Partial<State>) => void, action: () => Promise<GroupOrder[]>) {
  set({ loading: true, error: false });
  try {
    set({ orders: await action(), loading: false });
  } catch (e) {
    set({ loading: false, error: true });
    throw e;
  }
}

export const useGroupOrders = create<State>()((set, get) => ({
  orders: null,
  loading: false,
  error: false,
  async refresh() {
    const { shop, demo } = useSession.getState();
    if (demo) return set({ orders: get().orders ?? demoGroupOrders() });
    await run(set, () => api.groupOrders(shop!.id)).catch(() => undefined);
  },
  async propose(order) {
    const { shop, demo } = useSession.getState();
    if (demo) {
      const local: GroupOrder = { ...order, joined_qty: order.my_qty, participants: order.my_qty ? 1 : 0, status: "open", is_organizer: true, organizer_name: shop!.name, organizer_place: shop!.zone, organizer_whatsapp: null };
      return set({ orders: [local, ...(get().orders ?? [])] });
    }
    await run(set, () => api.createGroupOrder(shop!.id, order));
  },
  async participate(orderId, qty) {
    const { shop, demo } = useSession.getState();
    if (demo) return set({ orders: (get().orders ?? []).map((o) => (o.id === orderId ? withQty(o, qty) : o)) });
    await run(set, () => api.joinGroupOrder(shop!.id, orderId, qty));
  },
  async cancel(orderId) {
    const { shop, demo } = useSession.getState();
    if (demo) return set({ orders: (get().orders ?? []).map((o) => (o.id === orderId ? { ...o, status: "cancelled" } : o)) });
    await run(set, () => api.cancelGroupOrder(shop!.id, orderId));
  },
}));
