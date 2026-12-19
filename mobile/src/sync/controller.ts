/**
 * Déclenche la synchronisation au bon moment : au démarrage, au retour du réseau, au retour
 * au premier plan, quelques secondes après chaque écriture, toutes les 2 minutes, et à la
 * demande (« Synchroniser maintenant »). Respecte l'option « Wi-Fi seulement ».
 */
import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { addDatabaseChangeListener } from "expo-sqlite";
import { AppState } from "react-native";

import { eq } from "drizzle-orm";

import { api, ApiError } from "@/api";
import { db } from "@/db/client";
import { shops } from "@/db/schema";
import { newId, nowIso } from "@/lib/ids";
import { useSession, deviceId } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useSyncState } from "@/store/sync";

import { runSync } from "./engine";
import { sqliteSyncStore } from "./sqliteStore";

const PERIOD_MS = 2 * 60_000;
/** Liste des boutiques (rôle, retrait d'un employé) relue au plus toutes les 10 minutes. */
const SHOPS_EVERY_MS = 10 * 60_000;
let shopsCheckedAt = 0;

function checkShops(force = false) {
  if (!force && Date.now() - shopsCheckedAt < SHOPS_EVERY_MS) return;
  shopsCheckedAt = Date.now();
  void useSession.getState().refreshShops().catch(() => undefined);
}
const DEBOUNCE_MS = 3_000;

let network: NetInfoState | null = null;
let running: Promise<void> | null = null;
let debounce: ReturnType<typeof setTimeout> | null = null;

function canSync(): boolean {
  if (!network?.isConnected || network.isInternetReachable === false) return false;
  if (useSettings.getState().wifiOnlySync && network.type !== "wifi") return false;
  return true;
}

export function refreshPendingCount() {
  useSyncState.getState().set({ pendingCount: sqliteSyncStore.pendingCount() });
}

export async function syncNow(): Promise<void> {
  if (running) return running;
  const { status, shop, locked, demo } = useSession.getState();
  if (status !== "signedIn" || !shop || locked || demo) return;
  const state = useSyncState.getState();
  if (!canSync()) {
    state.set({ online: false });
    refreshPendingCount();
    return;
  }
  running = (async () => {
    state.set({ phase: "syncing", online: true, lastError: null, lastErrorCode: null });
    try {
      // Les autres boutiques du compte sont aussi tenues à jour (vue « Mes boutiques »).
      const otherShopIds = db.select({ id: shops.id }).from(shops).where(eq(shops.serverSynced, true)).all().map((r) => r.id);
      await runSync({ store: sqliteSyncStore, api, shopId: shop.id, otherShopIds, deviceId: deviceId(), newBatchId: newId });
      state.set({ phase: "idle", lastSyncAt: nowIso() });
      checkShops();
    } catch (e) {
      const offline = e instanceof ApiError && e.status === 0;
      // Boutique introuvable pour ce compte : l'employé a été retiré de l'équipe.
      if (e instanceof ApiError && e.status === 404) checkShops(true);
      const code = e instanceof ApiError ? e.code : null;
      state.set({ phase: offline ? "idle" : "error", online: !offline, lastError: String(e), lastErrorCode: code });
    } finally {
      refreshPendingCount();
      running = null;
    }
  })();
  return running;
}

function scheduleSoon() {
  refreshPendingCount();
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), DEBOUNCE_MS);
}

/** À appeler une fois, au démarrage de l'application. Renvoie la fonction d'arrêt. */
export function startSyncController(): () => void {
  const unsubscribeNet = NetInfo.addEventListener((state) => {
    const wasOffline = !network?.isConnected;
    network = state;
    useSyncState.getState().set({ online: Boolean(state.isConnected && state.isInternetReachable !== false) });
    if (wasOffline && state.isConnected) void syncNow();
  });
  const appState = AppState.addEventListener("change", (s) => {
    if (s === "active") void syncNow();
  });
  // Toute écriture locale dans l'outbox déclenche un envoi quelques secondes plus tard.
  const dbListener = addDatabaseChangeListener((event) => {
    if (event.tableName === "outbox") scheduleSoon();
  });
  const timer = setInterval(() => void syncNow(), PERIOD_MS);
  refreshPendingCount();
  return () => {
    unsubscribeNet();
    appState.remove();
    dbListener.remove();
    clearInterval(timer);
    if (debounce) clearTimeout(debounce);
  };
}
