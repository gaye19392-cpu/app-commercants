/**
 * Client HTTP de l'API FastAPI : jeton Supabase, erreurs normalisées, délai maximal,
 * nouvelle tentative unique après rafraîchissement de la session si le jeton a expiré.
 */
import type {
  AccountDeleted,
  ChatMessage,
  Conversation,
  UserReportReason,
  ListingDetail,
  ListingInput,
  ListingPage,
  MarketCategory,
  MarketOrder,
  MySpace,
  OnlinePayment,
  OrderInput,
  OrderStatus,
  ShopOrder,
  ShopOrderStatus,
  Thread,
  BootstrapOut, DirectoryEntry, GroupOrder, SubscriptionOut, GroupOrderCreate, TrustScore, PullOut, PushIn, PushOut, ShopCreate, ShopOut, ShopUpdate, UserOut, MembersOut, InviteOut, MemberRole } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: Record<string, unknown> = {},
  ) {
    super(message);
  }
  /** Erreur réseau ou serveur indisponible : réessayer plus tard, rien n'est perdu. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

export type TokenSource = {
  getAccessToken: () => Promise<string | null>;
  refresh: () => Promise<string | null>;
};

const TIMEOUT_MS = 20_000;

export function directoryQuery(q: { lat: number; lng: number; radiusKm: number; activity?: string | null }): string {
  const params = [`lat=${q.lat.toFixed(4)}`, `lng=${q.lng.toFixed(4)}`, `radius_km=${q.radiusKm}`];
  if (q.activity) params.push(`activity=${encodeURIComponent(q.activity)}`);
  return params.join("&");
}

export function createApi(baseUrl: string, tokens: TokenSource, fetchImpl: typeof fetch = fetch) {
  async function request<T>(method: string, path: string, body?: unknown, retried = false, auth = true): Promise<T> {
    const token = auth ? await tokens.getAccessToken() : null;
    if (auth && !token) throw new ApiError(401, "unauthorized", "Connexion requise.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          Accept: "application/json",
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(0, "network", "Pas de connexion au serveur.");
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 204) return undefined as T;
    if (response.ok) return (await response.json()) as T;

    let error: { code?: string; message?: string; details?: Record<string, unknown> } = {};
    try {
      error = ((await response.json()) as { error?: typeof error }).error ?? {};
    } catch {
      // corps non JSON (proxy, page d'erreur) : on garde le code HTTP
    }
    if (response.status === 401 && error.code === "token_expired" && !retried) {
      await tokens.refresh();
      return request<T>(method, path, body, true, auth);
    }
    throw new ApiError(response.status, error.code ?? "http_error", error.message ?? "Erreur", error.details);
  }

  return {
    bootstrap: () => request<BootstrapOut>("POST", "/me/bootstrap"),
    getMe: () => request<UserOut>("GET", "/me"),
    updateMe: (patch: Partial<Pick<UserOut, "full_name" | "language" | "usage_mode" | "main_difficulty">>) =>
      request<UserOut>("PATCH", "/me", patch),
    giveConsent: (version: string) => request<UserOut>("POST", "/me/consent", { version, accepted: true }),
    registerDevice: (device: { id: string; platform: "android" | "ios"; app_version?: string | null; push_token?: string | null }) =>
      request<unknown>("PUT", "/me/devices", device),
    createShop: (shop: ShopCreate) => request<ShopOut>("POST", "/shops", shop),
    getShop: (id: string) => request<ShopOut>("GET", `/shops/${encodeURIComponent(id)}`),
    updateShop: (id: string, patch: ShopUpdate) => request<ShopOut>("PATCH", `/shops/${encodeURIComponent(id)}`, patch),
    listShops: () => request<ShopOut[]>("GET", "/shops"),
    members: {
      list: (shopId: string) => request<MembersOut>("GET", `/shops/${encodeURIComponent(shopId)}/members`),
      invite: (shopId: string, invite: { name: string; role: MemberRole }) =>
        request<InviteOut>("POST", `/shops/${encodeURIComponent(shopId)}/invites`, invite),
      cancelInvite: (shopId: string, inviteId: string) =>
        request<void>("DELETE", `/shops/${encodeURIComponent(shopId)}/invites/${encodeURIComponent(inviteId)}`),
      setRole: (shopId: string, userId: string, role: MemberRole) =>
        request<unknown>("PATCH", `/shops/${encodeURIComponent(shopId)}/members/${encodeURIComponent(userId)}`, { role }),
      remove: (shopId: string, userId: string) =>
        request<void>("DELETE", `/shops/${encodeURIComponent(shopId)}/members/${encodeURIComponent(userId)}`),
      join: (code: string) => request<ShopOut>("POST", "/invites/join", { code }),
    },
    orders: {
      list: (shopId: string, done = false) =>
        request<ShopOrder[]>("GET", `/shops/${encodeURIComponent(shopId)}/orders${done ? "?done=true" : ""}`),
      update: (shopId: string, orderId: string, status: ShopOrderStatus, saleId?: string) =>
        request<ShopOrder>("PATCH", `/shops/${encodeURIComponent(shopId)}/orders/${encodeURIComponent(orderId)}`, {
          status,
          ...(saleId ? { sale_id: saleId } : {}),
        }),
    },
    computeTrustScore: (shopId: string) =>
      request<TrustScore>("POST", `/reports/trust-score?shop_id=${encodeURIComponent(shopId)}`),
    setTrustConsent: (scoreId: string, shopId: string, shared: boolean) =>
      request<TrustScore>("PUT", `/reports/trust-score/${encodeURIComponent(scoreId)}/consent?shop_id=${encodeURIComponent(shopId)}`, { shared }),
    subscription: () => request<SubscriptionOut>("GET", "/me/subscription"),
    subscriptionCheckout: (months: 1 | 12) =>
      request<{ payment_id: string; checkout_url: string; amount: number }>("POST", "/me/subscription/checkout", { months }),
    paymentsConfig: () => request<{ enabled: boolean; mode: "test" | "live" }>("GET", "/payments/config"),
    payment: (id: string) => request<OnlinePayment>("GET", `/payments/${encodeURIComponent(id)}`),
    startTrial: () => request<SubscriptionOut>("POST", "/me/subscription/trial"),
    exportData: () => request<Record<string, unknown>>("GET", "/me/export"),
    deleteAccount: () => request<AccountDeleted>("DELETE", "/me", { confirm: "SUPPRIMER" }),
    market: {
      browse: (p: { q?: string; category?: MarketCategory | null; city?: string; before?: string | null; others?: boolean; limit?: number }) => {
        const query = new URLSearchParams();
        if (p.others) query.set("others", "true");
        if (p.limit) query.set("limit", String(p.limit));
        if (p.q) query.set("q", p.q);
        if (p.category) query.set("category", p.category);
        if (p.city) query.set("city", p.city);
        if (p.before) query.set("before", p.before);
        const qs = query.toString();
        return request<ListingPage>("GET", `/marketplace/listings${qs ? `?${qs}` : ""}`);
      },
      listing: (id: string) => request<ListingDetail>("GET", `/marketplace/listings/${encodeURIComponent(id)}`),
      save: (id: string, input: ListingInput) => request<ListingDetail>("PUT", `/marketplace/listings/${encodeURIComponent(id)}`, input),
      setStatus: (id: string, status: "active" | "sold" | "removed") =>
        request<ListingDetail>("POST", `/marketplace/listings/${encodeURIComponent(id)}/status`, { status }),
      report: (id: string, reason: "scam" | "forbidden" | "wrong_info" | "other") =>
        request<void>("POST", `/marketplace/listings/${encodeURIComponent(id)}/report`, { reason }),
      uploadPhoto: (base64: string) => request<{ id: string; url: string }>("POST", "/marketplace/photos", { data: base64 }),
      mySpace: () => request<MySpace>("GET", "/marketplace/me"),
      openConversation: (listingId: string) =>
        request<Conversation>("POST", `/marketplace/listings/${encodeURIComponent(listingId)}/conversation`),
      conversations: () => request<Conversation[]>("GET", "/marketplace/conversations"),
      thread: (id: string, after?: string) =>
        request<Thread>("GET", `/marketplace/conversations/${encodeURIComponent(id)}${after ? `?after=${encodeURIComponent(after)}` : ""}`),
      send: (conversationId: string, message: { id: string; body: string }) =>
        request<ChatMessage>("POST", `/marketplace/conversations/${encodeURIComponent(conversationId)}/messages`, message),
      sharePhone: (conversationId: string) =>
        request<Conversation>("POST", `/marketplace/conversations/${encodeURIComponent(conversationId)}/share-phone`),
      block: (conversationId: string) =>
        request<Conversation>("POST", `/marketplace/conversations/${encodeURIComponent(conversationId)}/block`),
      unblock: (conversationId: string) =>
        request<Conversation>("DELETE", `/marketplace/conversations/${encodeURIComponent(conversationId)}/block`),
      reportUser: (conversationId: string, reason: UserReportReason, block = true) =>
        request<Conversation>("POST", `/marketplace/conversations/${encodeURIComponent(conversationId)}/report`, { reason, block }),
      order: (listingId: string, input: OrderInput) =>
        request<MarketOrder>("POST", `/marketplace/listings/${encodeURIComponent(listingId)}/orders`, input),
      orders: () => request<{ bought: MarketOrder[]; sold: MarketOrder[] }>("GET", "/marketplace/orders"),
      setOrderStatus: (orderId: string, status: Exclude<OrderStatus, "pending" | "unpaid">) =>
        request<MarketOrder>("POST", `/marketplace/orders/${encodeURIComponent(orderId)}/status`, { status }),
    },
    groupOrders: (shopId: string) => request<GroupOrder[]>("GET", `/group-orders?shop_id=${encodeURIComponent(shopId)}`),
    createGroupOrder: (shopId: string, order: GroupOrderCreate) =>
      request<GroupOrder[]>("POST", `/group-orders?shop_id=${encodeURIComponent(shopId)}`, order),
    joinGroupOrder: (shopId: string, orderId: string, qty: number) =>
      request<GroupOrder[]>("PUT", `/group-orders/${encodeURIComponent(orderId)}/participation?shop_id=${encodeURIComponent(shopId)}`, { qty }),
    cancelGroupOrder: (shopId: string, orderId: string) =>
      request<GroupOrder[]>("DELETE", `/group-orders/${encodeURIComponent(orderId)}?shop_id=${encodeURIComponent(shopId)}`),
    /** Annuaire : public, sans connexion. */
    directory: (q: { lat: number; lng: number; radiusKm: number; activity?: string | null }) =>
      request<DirectoryEntry[]>("GET", `/directory?${directoryQuery(q)}`, undefined, false, false),
    push: (payload: PushIn) => request<PushOut>("POST", "/sync/push", payload),
    pull: (shopId: string, cursor: number, limit = 500) =>
      request<PullOut>("GET", `/sync/pull?shop_id=${encodeURIComponent(shopId)}&cursor=${cursor}&limit=${limit}`),
  };
}

export type Api = ReturnType<typeof createApi>;
