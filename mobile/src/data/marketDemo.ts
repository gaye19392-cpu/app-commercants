/** Marketplace du mode démonstration : données d'exemple en mémoire, mêmes réponses que l'API. */
import type { ChatMessage, Conversation, ListingCard, ListingDetail, ListingInput, MarketOrder, MySpace, OrderInput } from "@/api";
import { newId } from "@/lib/ids";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

type Item = ListingDetail & { sellerName: string };

function item(p: Partial<Item> & Pick<Item, "id" | "title" | "price" | "category" | "condition" | "city">, seller: string, mine = false): Item {
  return {
    zone: null,
    photo: null,
    photos: [],
    status: "active",
    views: 12,
    published_at: ago(120),
    description: "",
    delivery_fee: 2000,
    accepts_cash_on_delivery: true,
    accepts_online: false,
    seller: { name: seller, phone_verified: true, member_since: "2025-06-01", active_listings: 2 },
    is_mine: mine,
    created_at: ago(200),
    sellerName: seller,
    ...p,
  };
}

const state = {
  listings: [
    item({ id: "m1", title: "Sac à main en wax", price: 18000, category: "fashion", condition: "new", city: "Dakar", zone: "Parcelles Assainies", delivery_fee: 2500, description: "Sac neuf, confectionné à Dakar. Doublure intérieure et fermeture zippée. Idéal pour vos sorties du quotidien.", published_at: ago(120) }, "Awa Créations"),
    item({ id: "m2", title: "Chaise en bois", price: 25000, category: "home", condition: "good", city: "Thiès", published_at: ago(300) }, "Atelier Ndiaye"),
    item({ id: "m3", title: "Téléphone Android 128 Go", price: 65000, category: "electronics", condition: "good", city: "Dakar", zone: "Médina", published_at: ago(60 * 26) }, "Phone Center"),
    item({ id: "m4", title: "Baskets neuves pointure 42", price: 15000, category: "fashion", condition: "new", city: "Rufisque", published_at: ago(60 * 50) }, "Moda Rufisque"),
    item({ id: "m5", title: "Bissap séché 1 kg", price: 2500, category: "food", condition: "new", city: "Kaolack", published_at: ago(60 * 70) }, "Coopérative Saloum"),
    item({ id: "mine1", title: "Carton de lait en poudre", price: 12500, category: "food", condition: "new", city: "Dakar", zone: "Parcelles Assainies", views: 42, published_at: ago(60 * 30) }, "Boutique Moussa", true),
    item({ id: "mine2", title: "Réfrigérateur 2 portes", price: 90000, category: "home", condition: "used", city: "Dakar", status: "draft", published_at: null, views: 0 }, "Boutique Moussa", true),
  ] as Item[],
  conversations: [] as (Conversation & { messages: ChatMessage[] })[],
  orders: [] as MarketOrder[],
};

const card = (l: Item): ListingCard => ({
  id: l.id, title: l.title, price: l.price, condition: l.condition, category: l.category, city: l.city, zone: l.zone,
  photo: l.photos[0] ?? null, status: l.status, views: l.views, published_at: l.published_at,
});

state.conversations.push({
  id: "c1",
  listing: card(state.listings[0]!),
  my_role: "buyer",
  other_name: "Awa Créations",
  other_phone: "+221770000000",
  my_phone_shared: false,
  last_message: "Bonjour ! Oui, il est disponible. Je peux vous livrer demain à Dakar.",
  last_message_at: ago(30),
  unread: true,
  blocked_by_me: false,
  can_write: true,
  messages: [
    { id: "x1", mine: true, body: "Bonjour Awa, le sac est-il encore disponible ?", created_at: ago(40) },
    { id: "x2", mine: false, body: "Bonjour ! Oui, il est disponible. Je peux vous livrer demain à Dakar.", created_at: ago(30) },
  ],
});
state.orders.push({
  id: "o1", listing: card(state.listings[5]!), my_role: "seller", other_name: "Fatou", price: 12500, delivery_fee: 2000, total: 14500,
  payment_method: "cash_on_delivery", delivery_address: "Grand Yoff, près de la mosquée", buyer_phone: "+221781234567", status: "pending", created_at: ago(90),
  paid_online: false, payment_id: null, checkout_url: null,
});

const fail = (code: string) => Object.assign(new Error(code), { code });

export const demoMarket = {
  async browse(p: { q?: string; category?: string | null; city?: string; limit?: number }) {
    const q = p.q?.toLowerCase() ?? "";
    const items = state.listings
      .filter((l) => l.status === "active" && !l.is_mine)
      .filter((l) => !q || l.title.toLowerCase().includes(q))
      .filter((l) => !p.category || l.category === p.category)
      .filter((l) => !p.city || l.city.toLowerCase().startsWith(p.city.toLowerCase()))
      .map(card)
      .slice(0, p.limit ?? undefined);
    return { items, next_before: null };
  },
  async listing(id: string): Promise<ListingDetail> {
    const l = state.listings.find((x) => x.id === id);
    if (!l) throw fail("not_found");
    return l;
  },
  async save(id: string, input: ListingInput): Promise<ListingDetail> {
    const existing = state.listings.find((x) => x.id === id);
    const { photo_ids, publish, legal_confirmed: _legal, ...fields } = input;
    const base = existing ?? item({ id, ...fields, views: 0, published_at: null, status: "draft" }, "Boutique Moussa", true);
    Object.assign(base, fields, { photos: photo_ids, photo: photo_ids[0] ?? null });
    if (publish && base.status === "draft") Object.assign(base, { status: "active", published_at: new Date().toISOString() });
    if (!existing) state.listings.unshift(base);
    return base;
  },
  async setStatus(id: string, status: "active" | "sold" | "removed") {
    const l = state.listings.find((x) => x.id === id)!;
    l.status = status;
    return l;
  },
  async report() {},
  async uploadPhoto() {
    throw fail("demo");
  },
  async mySpace(): Promise<MySpace> {
    const mine = state.listings.filter((l) => l.is_mine && l.status !== "removed");
    return {
      name: "Boutique Moussa",
      member_since: "2025-06-01",
      stats: {
        active: mine.filter((l) => l.status === "active").length,
        drafts: mine.filter((l) => l.status === "draft").length,
        sold: mine.filter((l) => l.status === "sold").length,
        unread_conversations: state.conversations.filter((c) => c.unread).length,
        orders_to_handle: state.orders.filter((o) => o.my_role === "seller" && (o.status === "pending" || o.status === "confirmed")).length,
      },
      listings: mine.map(card),
    };
  },
  async openConversation(listingId: string): Promise<Conversation> {
    let conv = state.conversations.find((c) => c.listing.id === listingId);
    if (!conv) {
      const l = state.listings.find((x) => x.id === listingId)!;
      conv = { id: newId(), listing: card(l), my_role: "buyer", other_name: l.sellerName, other_phone: null, my_phone_shared: false, last_message: null, last_message_at: null, unread: false, blocked_by_me: false, can_write: true, messages: [] };
      state.conversations.unshift(conv);
    }
    return conv;
  },
  async conversations(): Promise<Conversation[]> {
    return state.conversations.map((c) => ({ ...c }));
  },
  async thread(id: string) {
    const conv = state.conversations.find((c) => c.id === id)!;
    conv.unread = false;
    return { conversation: { ...conv }, messages: [...conv.messages] };
  },
  async send(conversationId: string, message: { id: string; body: string }): Promise<ChatMessage> {
    const conv = state.conversations.find((c) => c.id === conversationId)!;
    const out = { ...message, mine: true, created_at: new Date().toISOString() };
    conv.messages.push(out);
    conv.last_message = message.body;
    conv.last_message_at = out.created_at;
    return out;
  },
  async block(conversationId: string): Promise<Conversation> {
    const conv = state.conversations.find((c) => c.id === conversationId)!;
    Object.assign(conv, { blocked_by_me: true, can_write: false });
    return { ...conv };
  },
  async unblock(conversationId: string): Promise<Conversation> {
    const conv = state.conversations.find((c) => c.id === conversationId)!;
    Object.assign(conv, { blocked_by_me: false, can_write: true });
    return { ...conv };
  },
  async reportUser(conversationId: string, _reason: string, block = true): Promise<Conversation> {
    return block ? this.block(conversationId) : { ...state.conversations.find((c) => c.id === conversationId)! };
  },
  async sharePhone(conversationId: string): Promise<Conversation> {
    const conv = state.conversations.find((c) => c.id === conversationId)!;
    conv.my_phone_shared = true;
    return conv;
  },
  async order(listingId: string, input: OrderInput): Promise<MarketOrder> {
    if (input.payment_method === "online") throw fail("online_payment_unavailable");
    const l = state.listings.find((x) => x.id === listingId)!;
    const order: MarketOrder = {
      id: input.id, listing: card(l), my_role: "buyer", other_name: l.sellerName, price: l.price, delivery_fee: l.delivery_fee,
      total: l.price + l.delivery_fee, payment_method: input.payment_method, delivery_address: input.delivery_address,
      buyer_phone: input.phone, status: "pending", created_at: new Date().toISOString(),
      paid_online: false, payment_id: null, checkout_url: null,
    };
    state.orders.unshift(order);
    return order;
  },
  async orders() {
    return { bought: state.orders.filter((o) => o.my_role === "buyer"), sold: state.orders.filter((o) => o.my_role === "seller") };
  },
  async setOrderStatus(orderId: string, status: "confirmed" | "completed" | "cancelled") {
    const o = state.orders.find((x) => x.id === orderId)!;
    o.status = status;
    if (status === "completed") {
      const l = state.listings.find((x) => x.id === o.listing.id);
      if (l) l.status = "sold";
    }
    return o;
  },
};
