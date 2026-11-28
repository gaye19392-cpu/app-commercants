import { ApiError, createApi } from "@/api/client";

const json = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

describe("client API", () => {
  it("envoie le jeton et renvoie la réponse", async () => {
    const fetchMock = jest.fn(async () => json(200, { id: "u1" }));
    const api = createApi("https://api.test/api/v1", { getAccessToken: async () => "tok", refresh: async () => "tok2" }, fetchMock as unknown as typeof fetch);
    await expect(api.getMe()).resolves.toEqual({ id: "u1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.test/api/v1/me");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("rafraîchit la session une fois si le jeton a expiré", async () => {
    const responses = [json(401, { error: { code: "token_expired", message: "x" } }), json(200, { ok: true })];
    const fetchMock = jest.fn(async () => responses.shift()!);
    const refresh = jest.fn(async () => "new");
    const api = createApi("https://api.test", { getAccessToken: async () => "old", refresh }, fetchMock as unknown as typeof fetch);
    await expect(api.getMe()).resolves.toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("transforme les erreurs du serveur et du réseau en ApiError", async () => {
    const api = createApi(
      "https://api.test",
      { getAccessToken: async () => "tok", refresh: async () => null },
      (async () => json(409, { error: { code: "profile_missing", message: "x", details: {} } })) as unknown as typeof fetch,
    );
    await expect(api.getMe()).rejects.toMatchObject({ status: 409, code: "profile_missing" });

    const offline = createApi("https://api.test", { getAccessToken: async () => "tok", refresh: async () => null }, (async () => {
      throw new TypeError("Network request failed");
    }) as unknown as typeof fetch);
    const error = await offline.getMe().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).retryable).toBe(true);
  });

  it("refuse d'appeler l'API sans session", async () => {
    const fetchMock = jest.fn();
    const api = createApi("https://api.test", { getAccessToken: async () => null, refresh: async () => null }, fetchMock as unknown as typeof fetch);
    await expect(api.getMe()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
