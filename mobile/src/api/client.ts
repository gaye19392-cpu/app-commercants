/**
 * Client HTTP de l'API FastAPI : jeton Supabase, erreurs normalisées, délai maximal,
 * nouvelle tentative unique après rafraîchissement de la session si le jeton a expiré.
 */
import type { BootstrapOut, PullOut, PushIn, PushOut, ShopCreate, ShopOut, UserOut } from "./types";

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

export function createApi(baseUrl: string, tokens: TokenSource, fetchImpl: typeof fetch = fetch) {
  async function request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
    const token = await tokens.getAccessToken();
    if (!token) throw new ApiError(401, "unauthorized", "Connexion requise.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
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
      return request<T>(method, path, body, true);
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
    push: (payload: PushIn) => request<PushOut>("POST", "/sync/push", payload),
    pull: (shopId: string, cursor: number, limit = 500) =>
      request<PullOut>("GET", `/sync/pull?shop_id=${encodeURIComponent(shopId)}&cursor=${cursor}&limit=${limit}`),
  };
}

export type Api = ReturnType<typeof createApi>;
