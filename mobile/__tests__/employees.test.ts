/** Employé sur son téléphone : rejoindre, rôle changé, retiré de l'équipe, quitter. */
import { db } from "@/db/client";
import { getState, saveLocal, setState } from "@/db/local";
import { customers, outbox, shops } from "@/db/schema";
import { useSession } from "@/store/session";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("@/lib/photos", () => ({ deletePhoto: jest.fn() }));
jest.mock("@/auth/pin", () => ({}));
jest.mock("@/auth/providers", () => ({}));
jest.mock("@/auth/supabase", () => ({ supabase: {} }));
jest.mock("@/lib/config", () => ({ config: { appVersion: "test" } }));
jest.mock("@/store/scan", () => ({ useScan: { setState: jest.fn() } }));
jest.mock("@/store/lastSale", () => ({ useLastSale: { setState: jest.fn() } }));
jest.mock("@/api", () => ({
  ApiError: class extends Error {},
  api: { listShops: jest.fn(), members: { join: jest.fn(), remove: jest.fn() } },
}));
const mockSettings = {
  deviceId: "test-device",
  activeShopId: null as string | null,
  onboardingStep: "shop",
  setActiveShopId: (id: string | null) => (mockSettings.activeShopId = id),
  setOnboardingStep: (s: string) => (mockSettings.onboardingStep = s),
};
jest.mock("@/store/settings", () => ({ useSettings: { getState: () => mockSettings } }));

const { api } = jest.requireMock("@/api") as {
  api: { listShops: jest.Mock; members: { join: jest.Mock; remove: jest.Mock } };
};
const sqlite = (jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite;

const ME = { id: "u-awa", authUserId: "a", phone: null, email: null, fullName: "Awa", avatarUrl: null, authProviders: [], language: "fr", usageMode: "icons", mainDifficulty: null, consentVersion: null, consentAt: null } as const;
const shopOut = (id: string, name: string, role: "owner" | "manager" | "seller") => ({
  id, name, role, activity_type: "food", zone: null, city: null, phone: null, employees_count: 0, is_public: false, slug: null,
  currency: "XOF", version: 1, latitude: null, longitude: null, public_url: null, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
});

beforeEach(() => {
  for (const t of ["customers", "outbox", "sync_state", "shops"]) sqlite.exec(`DELETE FROM ${t}`);
  jest.clearAllMocks();
  mockSettings.activeShopId = null;
  mockSettings.onboardingStep = "shop";
  useSession.setState({ demo: false, status: "signedIn", profile: { ...ME, authProviders: [] } as never, shop: null });
});

describe("employé", () => {
  it("rejoint la boutique du patron avec un code, sans boutique à lui", async () => {
    api.members.join.mockResolvedValue(shopOut("S1", "Boutique Moussa", "seller"));
    const shop = await useSession.getState().joinShop("K7P3QX");
    expect(api.members.join).toHaveBeenCalledWith("K7P3QX");
    expect(shop.role).toBe("seller");
    expect(useSession.getState().shop?.id).toBe("S1");
    expect(mockSettings.activeShopId).toBe("S1");
    expect(mockSettings.onboardingStep).toBe("done");
  });

  it("rôle changé par le patron : la boutique est relue depuis le début", async () => {
    api.members.join.mockResolvedValue(shopOut("S1", "Boutique Moussa", "seller"));
    await useSession.getState().joinShop("K7P3QX");
    setState("cursor:S1", "42");
    api.listShops.mockResolvedValue([shopOut("S1", "Boutique Moussa", "seller")]);
    await useSession.getState().refreshShops();
    expect(getState("cursor:S1")).toBe("42"); // même rôle : on garde le curseur
    api.listShops.mockResolvedValue([shopOut("S1", "Boutique Moussa", "manager")]);
    await useSession.getState().refreshShops();
    expect(getState("cursor:S1")).toBeNull();
    expect(useSession.getState().shop?.role).toBe("manager");
  });

  it("retiré de l'équipe : la boutique et ses données quittent le téléphone", async () => {
    db.insert(shops)
      .values([
        { id: "MINE", ownerId: ME.id, name: "Ma boutique", activityType: "food", serverSynced: true },
        { id: "S1", ownerId: ME.id, name: "Boutique Moussa", activityType: "food", role: "seller", serverSynced: true },
        { id: "LOCAL", ownerId: ME.id, name: "Pas encore envoyée", activityType: "food", serverSynced: false },
      ])
      .run();
    saveLocal("customers", { id: "c1", shopId: "S1", name: "Client du patron", phone: null });
    saveLocal("customers", { id: "c2", shopId: "MINE", name: "Mon client", phone: null });
    setState("cursor:S1", "10");
    useSession.setState({ shop: db.select().from(shops).all().find((s) => s.id === "S1")! });

    api.listShops.mockResolvedValue([shopOut("MINE", "Ma boutique", "owner")]);
    await useSession.getState().refreshShops();

    expect(db.select({ id: shops.id }).from(shops).all().map((s) => s.id).sort()).toEqual(["LOCAL", "MINE"]);
    expect(db.select({ id: customers.id }).from(customers).all()).toEqual([{ id: "c2" }]);
    expect(db.select({ row: outbox.rowId }).from(outbox).all()).toEqual([{ row: "c2" }]);
    expect(getState("cursor:S1")).toBeNull();
    expect(useSession.getState().shop?.id).toBe("MINE"); // on passe à une boutique restante
  });

  it("quitte la seule boutique : retour à l'écran de création", async () => {
    db.insert(shops).values({ id: "S1", ownerId: ME.id, name: "Boutique Moussa", activityType: "food", role: "seller", serverSynced: true }).run();
    useSession.setState({ shop: db.select().from(shops).get()! });
    mockSettings.onboardingStep = "done";
    api.members.remove.mockResolvedValue(undefined);
    await useSession.getState().leaveShop("S1");
    expect(api.members.remove).toHaveBeenCalledWith("S1", ME.id);
    expect(useSession.getState().shop).toBeNull();
    expect(mockSettings.onboardingStep).toBe("shop");
  });
});
