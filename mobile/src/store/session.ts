/**
 * Session de l'utilisateur : connexion Supabase, profil, boutique, verrouillage par PIN.
 *
 * Le profil et la boutique sont gardés dans SQLite : l'application s'ouvre hors ligne
 * (avec le PIN) dès qu'une première connexion a réussi.
 */
import { asc, eq, sql } from "drizzle-orm";
import { Platform } from "react-native";
import { create } from "zustand";

import { api, ApiError, type BootstrapOut, type ShopOut, type ShopUpdate, type UserOut } from "@/api";
import { hasPin, clearPin } from "@/auth/pin";
import { signOutEverywhere } from "@/auth/providers";
import { supabase } from "@/auth/supabase";
import { db } from "@/db/client";
import { deleteState, setState, wipeLocalData, wipeShopData } from "@/db/local";
import { products, profile, shops } from "@/db/schema";
import { config } from "@/lib/config";
import { newId } from "@/lib/ids";
import { shopProfilePatch } from "@/sync/shopProfile";

import { useLastSale } from "./lastSale";
import { useScan } from "./scan";
import { useSettings, type MainDifficulty, type UsageMode } from "./settings";

export type LocalProfile = typeof profile.$inferSelect;
export type LocalShop = typeof shops.$inferSelect;
export type ShopProfile = Pick<
  LocalShop,
  "name" | "activityType" | "zone" | "city" | "phone" | "address" | "email" | "ninea" | "rccm" | "logo" | "creditLimit" | "creditLimitBlock" | "loyaltyEvery" | "loyaltyReward" | "loyaltyMinAmount"
>;

export type NewShop = { name: string; activityType: LocalShop["activityType"]; zone: string | null };

type SessionState = {
  /** Mode démonstration : données locales d'exemple, jamais synchronisées. */
  demo: boolean;
  status: "loading" | "signedOut" | "signedIn";
  locked: boolean;
  profile: LocalProfile | null;
  shop: LocalShop | null;
  /** Lien public et position (connus du serveur, gardés en mémoire). */
  publicInfo: { url: string | null; hasLocation: boolean } | null;
  init: () => Promise<void>;
  completeSignIn: () => Promise<void>;
  createShop: (input: NewShop) => Promise<void>;
  /**
   * Boutique de plus sur le même compte (formule premium). Créée d'abord sur le serveur,
   * qui vérifie la formule : il faut internet. Elle devient la boutique ouverte.
   */
  addShop: (input: NewShop) => Promise<string>;
  /** Ouvre une autre boutique du compte : tous les écrans montrent ses données. */
  switchShop: (shopId: string) => void;
  /** Employé : rejoint la boutique du patron avec son code (il faut internet). */
  joinShop: (code: string) => Promise<LocalShop>;
  /** Employé : quitte la boutique ; elle disparaît du téléphone. */
  leaveShop: (shopId: string) => Promise<void>;
  /**
   * Boutiques du compte selon le serveur : rôle à jour, et celles dont l'employé a été
   * retiré sont effacées du téléphone (avec leurs données).
   */
  refreshShops: () => Promise<void>;
  updatePreferences: (patch: { usageMode?: UsageMode; mainDifficulty?: MainDifficulty }) => void;
  /** Réglages publics de la boutique (visibilité, position) : nécessite internet. */
  updateShop: (patch: ShopUpdate) => Promise<ShopOut>;
  /** Profil de la boutique : enregistré sur le téléphone tout de suite, envoyé au serveur dès que possible. */
  saveShopProfile: (patch: Partial<ShopProfile>) => Promise<void>;
  refreshPublicInfo: () => Promise<void>;
  lock: () => void;
  unlock: () => void;
  forgotPin: () => Promise<void>;
  signOut: () => Promise<void>;
};

/** Boutiques du téléphone, dans l'ordre où elles ont été ajoutées. */
export function localShops(): LocalShop[] {
  return db.select().from(shops).orderBy(asc(sql`rowid`)).all();
}

function loadLocal() {
  const p = db.select().from(profile).get() ?? null;
  const all = localShops();
  const activeId = useSettings.getState().activeShopId;
  const s = all.find((shop) => shop.id === activeId) ?? all[0] ?? null;
  return { profile: p, shop: s };
}

function saveProfile(user: UserOut, authUserId: string) {
  const row = {
    id: user.id,
    authUserId,
    phone: user.phone,
    email: user.email,
    fullName: user.full_name,
    avatarUrl: user.avatar_url,
    authProviders: user.auth_providers,
    language: user.language,
    usageMode: user.usage_mode,
    mainDifficulty: user.main_difficulty,
    consentVersion: user.consent_version,
    consentAt: user.consent_at,
  };
  db.insert(profile).values(row).onConflictDoUpdate({ target: profile.id, set: row }).run();
}

function saveShop(shop: ShopOut, ownerId: string) {
  const role = shop.role ?? "owner";
  const before = db.select({ role: shops.role }).from(shops).where(eq(shops.id, shop.id)).get();
  // Nouveau rôle : tout est relu depuis le début (un vendeur ne recevait ni prix d'achat, ni fournisseurs).
  if (before && before.role !== role) deleteState(`cursor:${shop.id}`);
  const row = {
    role,
    id: shop.id,
    ownerId,
    name: shop.name,
    activityType: shop.activity_type,
    zone: shop.zone,
    city: shop.city,
    phone: shop.phone,
    address: shop.address ?? null,
    email: shop.email ?? null,
    ninea: shop.ninea ?? null,
    rccm: shop.rccm ?? null,
    logo: shop.logo ?? null,
    creditLimit: shop.credit_limit ?? null,
    creditLimitBlock: shop.credit_limit_block ?? false,
    loyaltyEvery: shop.loyalty_every ?? null,
    loyaltyReward: shop.loyalty_reward ?? null,
    loyaltyMinAmount: shop.loyalty_min_amount ?? 0,
    isPublic: shop.is_public,
    acceptsOrders: shop.accepts_orders ?? false,
    slug: shop.slug,
    currency: shop.currency,
    version: shop.version,
    updatedAt: shop.updated_at,
    serverSynced: true,
  };
  db.insert(shops).values(row).onConflictDoUpdate({ target: shops.id, set: row }).run();
}

function demoJoin(userId: string, copyFrom: string | null): LocalShop {
  const id = newId();
  db.insert(shops)
    .values({ id, ownerId: userId, name: "Boutique Fatou", activityType: "clothing", zone: "Sandaga", city: "Dakar", role: "seller", serverSynced: true, creditLimit: 50_000, creditLimitBlock: true })
    .run();
  if (copyFrom) {
    const list = db.select().from(products).where(eq(products.shopId, copyFrom)).all();
    for (const p of list) {
      db.insert(products).values({ ...p, id: newId(), shopId: id, buyPrice: 0, localPhotoUri: null }).run();
    }
  }
  return db.select().from(shops).where(eq(shops.id, id)).get()!;
}

/** Retire une boutique du téléphone ; si c'était celle ouverte, on passe à une autre. */
function forgetShop(shopId: string) {
  wipeShopData(shopId);
  const state = useSession.getState();
  if (state.shop?.id !== shopId) return;
  const next = localShops()[0] ?? null;
  useScan.setState({ saleCart: {}, assigned: null });
  useLastSale.setState({ sale: null });
  useSettings.getState().setActiveShopId(next?.id ?? null);
  useSession.setState({ shop: next, publicInfo: null });
  // Plus aucune boutique : on propose d'en créer une (ou de rejoindre une autre équipe).
  if (!next) useSettings.getState().setOnboardingStep("shop");
}

const info = (s: ShopOut) => ({ url: s.public_url, hasLocation: s.latitude !== null });

export function deviceId(): string {
  const settings = useSettings.getState();
  if (settings.deviceId) return settings.deviceId;
  const id = `${Platform.OS}-${newId()}`;
  settings.setDeviceId(id);
  return id;
}

export const useSession = create<SessionState>()((set, get) => ({
  demo: false,
  status: "loading",
  locked: false,
  profile: null,
  shop: null,
  publicInfo: null,

  async init() {
    const { data } = await supabase.auth.getSession();
    const local = loadLocal();
    const signedIn = Boolean(data.session && local.profile);
    set({
      ...local,
      status: signedIn ? "signedIn" : "signedOut",
      locked: signedIn && (await hasPin()),
    });
    supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && get().status === "signedIn") set({ status: "signedOut" });
    });
  },

  /** Après Google, Apple ou code SMS : profil sur le serveur, puis copie locale. */
  async completeSignIn() {
    const { data } = await supabase.auth.getSession();
    const authUserId = data.session?.user.id;
    if (!authUserId) throw new ApiError(401, "unauthorized", "Pas de session");
    let boot: BootstrapOut = await api.bootstrap();

    // Un autre compte que celui des données locales : on repart de zéro sur ce téléphone.
    const local = loadLocal();
    if (local.profile && local.profile.id !== boot.user.id) wipeLocalData();

    // Le commerçant a lu la mention « En continuant, vous acceptez… » sous les boutons.
    if (boot.user.consent_required) {
      boot = { ...boot, user: await api.giveConsent(boot.consent_version) };
    }
    saveProfile(boot.user, authUserId);
    for (const shop of boot.shops) saveShop(shop, boot.user.id);
    const activeId = useSettings.getState().activeShopId;
    const opened = boot.shops.find((s) => s.id === activeId) ?? boot.shops[0];
    if (opened) set({ publicInfo: info(opened) });
    void api
      .registerDevice({ id: deviceId(), platform: Platform.OS === "ios" ? "ios" : "android", app_version: config.appVersion })
      .catch(() => undefined);

    const settings = useSettings.getState();
    if (boot.shops.length > 0 && !local.profile) {
      // Nouveau téléphone d'un commerçant existant : on reprend ses préférences.
      settings.setUsageMode(boot.user.usage_mode);
      if (boot.user.main_difficulty) settings.setMainDifficulty(boot.user.main_difficulty);
    }
    set({ ...loadLocal(), status: "signedIn", locked: false });
    const pinExists = await hasPin();
    settings.setOnboardingStep(
      !pinExists ? "pin" : boot.shops.length > 0 || get().shop ? "done" : "usage-mode",
    );
  },

  async createShop({ name, activityType, zone }) {
    const owner = get().profile;
    if (!owner) throw new Error("Profil absent");
    const id = newId();
    db.insert(shops)
      .values({ id, ownerId: owner.id, name, activityType, zone, phone: owner.phone, serverSynced: false })
      .run();
    useSettings.getState().setActiveShopId(id);
    set({ shop: db.select().from(shops).where(eq(shops.id, id)).get() ?? null });
    // Envoi immédiat si possible ; sinon la synchronisation s'en chargera (même UUID).
    try {
      saveShop(await api.createShop({ id, name, activity_type: activityType, zone }), owner.id);
      set({ shop: db.select().from(shops).where(eq(shops.id, id)).get() ?? null });
    } catch (e) {
      if (!(e instanceof ApiError) || !e.retryable) throw e;
    }
  },

  async addShop({ name, activityType, zone }) {
    const { profile: owner, demo } = get();
    if (!owner) throw new Error("Profil absent");
    const id = newId();
    if (demo) {
      db.insert(shops)
        .values({ id, ownerId: owner.id, name, activityType, zone, phone: owner.phone, serverSynced: true })
        .run();
    } else {
      saveShop(await api.createShop({ id, name, activity_type: activityType, zone }), owner.id);
    }
    get().switchShop(id);
    return id;
  },

  switchShop(shopId) {
    const next = db.select().from(shops).where(eq(shops.id, shopId)).get();
    if (!next || next.id === get().shop?.id) return;
    useSettings.getState().setActiveShopId(next.id);
    // Rien de l'ancienne boutique ne doit suivre : panier scanné, vente en cours.
    useScan.setState({ saleCart: {}, assigned: null });
    useLastSale.setState({ sale: null });
    set({ shop: next, publicInfo: null });
  },

  async joinShop(code) {
    const { profile: user, demo } = get();
    if (!user) throw new Error("Profil absent");
    let local: LocalShop;
    if (demo) {
      // Démonstration : une boutique où l'on est vendeur, avec les produits de la boutique ouverte.
      local = demoJoin(user.id, get().shop?.id ?? null);
    } else {
      const joined = await api.members.join(code);
      saveShop(joined, user.id);
      local = db.select().from(shops).where(eq(shops.id, joined.id)).get()!;
    }
    if (get().shop) get().switchShop(local.id);
    else {
      useSettings.getState().setActiveShopId(local.id);
      set({ shop: local, publicInfo: null });
    }
    // Employé sans boutique à lui : il entre directement dans celle du patron.
    if (useSettings.getState().onboardingStep !== "done") useSettings.getState().setOnboardingStep("done");
    return local;
  },

  async leaveShop(shopId) {
    const user = get().profile;
    if (!user) throw new Error("Profil absent");
    if (!get().demo) await api.members.remove(shopId, user.id);
    forgetShop(shopId);
  },

  async refreshShops() {
    const { profile: user, demo } = get();
    if (!user || demo) return;
    const remote = await api.listShops();
    const known = new Set(remote.map((s) => s.id));
    for (const s of remote) saveShop(s, user.id);
    for (const local of localShops()) {
      // Une boutique créée hors ligne pas encore envoyée n'est pas encore connue du serveur.
      if (local.serverSynced && !known.has(local.id)) forgetShop(local.id);
    }
    const current = get().shop;
    if (current && known.has(current.id)) {
      set({ shop: db.select().from(shops).where(eq(shops.id, current.id)).get() ?? null });
    }
  },

  updatePreferences(patch) {
    const settings = useSettings.getState();
    if (patch.usageMode) settings.setUsageMode(patch.usageMode);
    if (patch.mainDifficulty) settings.setMainDifficulty(patch.mainDifficulty);
    // Envoyé au serveur à la prochaine synchronisation (fonctionne hors ligne).
    setState("profile_dirty", "1");
  },

  async updateShop(patch) {
    const { shop, profile: owner } = get();
    if (!shop || !owner) throw new Error("Boutique absente");
    const updated = await api.updateShop(shop.id, patch);
    saveShop(updated, owner.id);
    set({ shop: db.select().from(shops).where(eq(shops.id, shop.id)).get() ?? null, publicInfo: info(updated) });
    return updated;
  },

  async saveShopProfile(patch) {
    const { shop, profile: owner, demo } = get();
    if (!shop) throw new Error("Boutique absente");
    db.update(shops).set(patch).where(eq(shops.id, shop.id)).run();
    set({ shop: db.select().from(shops).where(eq(shops.id, shop.id)).get() ?? null });
    if (demo) return;
    setState(`shop_dirty:${shop.id}`, "1");
    if (!shop.serverSynced || !owner) return; // la boutique part d'abord au serveur (synchronisation)
    try {
      const updated = await api.updateShop(shop.id, shopProfilePatch({ ...shop, ...patch }));
      deleteState(`shop_dirty:${shop.id}`);
      saveShop(updated, owner.id);
      set({ shop: db.select().from(shops).where(eq(shops.id, shop.id)).get() ?? null, publicInfo: info(updated) });
    } catch (e) {
      // Hors ligne : la prochaine synchronisation enverra le profil.
      if (!(e instanceof ApiError) || !e.retryable) throw e;
    }
  },

  async refreshPublicInfo() {
    const shop = get().shop;
    if (!shop || get().demo) return;
    set({ publicInfo: info(await api.getShop(shop.id)) });
  },

  lock: () => set({ locked: true }),
  unlock: () => set({ locked: false }),

  /** PIN oublié : on se reconnecte (mêmes données si c'est le même compte). */
  async forgotPin() {
    await signOutEverywhere();
    await clearPin();
    useSettings.getState().setOnboardingStep("sign-in");
    set({ status: "signedOut", locked: false });
  },

  async signOut() {
    await signOutEverywhere();
    await clearPin();
    wipeLocalData();
    useSettings.getState().reset();
    useSettings.getState().setOnboardingStep("sign-in");
    set({ status: "signedOut", locked: false, profile: null, shop: null });
  },
}));
