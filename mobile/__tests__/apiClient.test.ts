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

describe("annuaire", () => {
  it("construit la requête (position à 4 décimales, activité facultative)", () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { directoryQuery } = require("@/api/client") as typeof import("@/api/client");
    expect(directoryQuery({ lat: 14.693712, lng: -17.447938, radiusKm: 5 })).toBe("lat=14.6937&lng=-17.4479&radius_km=5");
    expect(directoryQuery({ lat: 1, lng: 2, radiusKm: 20, activity: "tailoring" })).toBe("lat=1.0000&lng=2.0000&radius_km=20&activity=tailoring");
  });

  it("est appelé sans jeton (page publique)", async () => {
    const fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => [] }) as unknown as Response);
    const getToken = jest.fn(async () => null);
    const api = createApi("https://api.test", { getAccessToken: getToken, refresh: async () => null }, fetchMock as unknown as typeof fetch);
    await expect(api.directory({ lat: 14.69, lng: -17.44, radiusKm: 5 })).resolves.toEqual([]);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });
});

describe("compte", () => {
  it("la suppression envoie la confirmation SUPPRIMER en DELETE /me", async () => {
    const fetchMock = jest.fn(async () => json(200, { deleted: true, auth_deleted: true }));
    const api = createApi("https://api.test/api/v1", { getAccessToken: async () => "tok", refresh: async () => null }, fetchMock as unknown as typeof fetch);
    await expect(api.deleteAccount()).resolves.toEqual({ deleted: true, auth_deleted: true });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect([url, init.method, init.body]).toEqual(["https://api.test/api/v1/me", "DELETE", JSON.stringify({ confirm: "SUPPRIMER" })]);
  });
});
