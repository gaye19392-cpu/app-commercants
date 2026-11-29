/**
 * Client HTTP de l'API FastAPI : jeton Supabase, erreurs normalisées, délai maximal,
 * nouvelle tentative unique après rafraîchissement de la session si le jeton a expiré.
 */
import type { AccountDeleted, BootstrapOut, DirectoryEntry, GroupOrder, SubscriptionOut, GroupOrderCreate, TrustScore, PullOut, PushIn, PushOut, ShopCreate, ShopOut, ShopUpdate, UserOut } from "./types";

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
    registerDevice: (device: { id: string; platform: "android" | "ios"; app_version?: string | null }) =>
      request<unknown>("PUT", "/me/devices", device),
    createShop: (shop: ShopCreate) => request<ShopOut>("POST", "/shops", shop),
    getShop: (id: string) => request<ShopOut>("GET", `/shops/${encodeURIComponent(id)}`),
    updateShop: (id: string, patch: ShopUpdate) => request<ShopOut>("PATCH", `/shops/${encodeURIComponent(id)}`, patch),
    computeTrustScore: (shopId: string) =>
      request<TrustScore>("POST", `/reports/trust-score?shop_id=${encodeURIComponent(shopId)}`),
    setTrustConsent: (scoreId: string, shopId: string, shared: boolean) =>
      request<TrustScore>("PUT", `/reports/trust-score/${encodeURIComponent(scoreId)}/consent?shop_id=${encodeURIComponent(shopId)}`, { shared }),
    subscription: () => request<SubscriptionOut>("GET", "/me/subscription"),
    startTrial: () => request<SubscriptionOut>("POST", "/me/subscription/trial"),
    exportData: () => request<Record<string, unknown>>("GET", "/me/export"),
    deleteAccount: () => request<AccountDeleted>("DELETE", "/me", { confirm: "SUPPRIMER" }),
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
