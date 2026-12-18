import type { PulledRow, PushOut, ShopCreate, SyncChange } from "@/api/types";
import { PUSH_BATCH, runSync, type OutboxItem, type SyncApi, type SyncStore } from "@/sync/engine";

/** SyncStore en mémoire qui reproduit le comportement de la version SQLite. */
function memoryStore(outboxSize: number, opts: { pendingShop?: ShopCreate; dirtyProfile?: boolean; dirtyShop?: boolean } = {}) {
  let nextId = 1;
  const outbox: (OutboxItem & { batchId: string | null; shopId?: string | null })[] = Array.from({ length: outboxSize }, () => ({
    id: nextId++,
    tableName: "sales",
    rowId: `row-${nextId}`,
    op: "upsert" as const,
    payload: { total: 100 },
    baseVersion: null,
    fields: null,
    batchId: null,
  }));
  const state = {
    outbox,
    shop: opts.pendingShop ?? null,
    dirty: opts.dirtyProfile ?? false,
    dirtyShop: opts.dirtyShop ?? false,
    cursor: 0,
    cursors: {} as Record<string, number>,
    applied: [] as PulledRow[],
    rejected: [] as PushOut["rejected"],
  };
  const store: SyncStore = {
    pendingShop: () => state.shop,
    markShopSynced: () => void (state.shop = null),
    dirtyProfile: () => (state.dirty ? { usage_mode: "voice" } : null),
    clearDirtyProfile: () => void (state.dirty = false),
    dirtyShop: () => (state.dirtyShop ? { id: "shop-1", patch: { address: "Sandaga" } } : null),
    clearDirtyShop: () => void (state.dirtyShop = false),
    outboxShops: () => [...new Set(state.outbox.map((o) => o.shopId).filter((id): id is string => Boolean(id)))],
    takeBatch(shopId, max, newBatchId, withUnassigned) {
      const mine = (o: { shopId?: string | null }) => o.shopId === shopId || (withUnassigned && !o.shopId);
      const inflight = state.outbox.find((o) => o.batchId && mine(o));
      let batchId = inflight?.batchId ?? null;
      if (!batchId) {
        const free = state.outbox.filter((o) => !o.batchId && mine(o)).slice(0, max);
        if (free.length === 0) return null;
        batchId = newBatchId();
        for (const o of free) o.batchId = batchId;
      }
      return { batchId, items: state.outbox.filter((o) => o.batchId === batchId) };
    },
    completeBatch: (batchId) => void (state.outbox = state.outbox.filter((o) => o.batchId !== batchId)),
    logRejected: (r) => void state.rejected.push(...r),
    getCursor: (shop) => state.cursors[shop] ?? state.cursor,
    setCursor: (shop, c) => void ((state.cursors[shop] = c), (state.cursor = c)),
    applyPulled: (rows) => (state.applied.push(...rows), rows.length),
    pendingCount: () => state.outbox.length,
  };
  return { store, state };
}

function fakeApi(pages: { changes: PulledRow[]; next_cursor: number; has_more: boolean }[] = []) {
  const calls: string[] = [];
  const pushed: { batch_id: string; shop_id: string; changes: SyncChange[] }[] = [];
  const refused = new Set<string>();
  let failNextPush = false;
  let shopError: unknown = null;
  const api: SyncApi & { failNextPush: () => void; failShop: (e: unknown) => void; refuse: (shop: string) => void } = {
    failNextPush: () => void (failNextPush = true),
    refuse: (shop) => void refused.add(shop),
    failShop: (e) => void (shopError = e),
    createShop: async () => void calls.push("createShop"),
    updateMe: async () => void calls.push("updateMe"),
    async updateShop() {
      calls.push("updateShop");
      if (shopError) throw shopError;
    },
    async push(payload) {
      calls.push("push");
      if (refused.has(payload.shop_id)) throw Object.assign(new Error("introuvable"), { status: 404 });
      if (failNextPush) {
        failNextPush = false;
        throw new Error("coupure réseau");
      }
      pushed.push(payload);
      const [first, ...rest] = payload.changes;
      return {
        batch_id: payload.batch_id,
        accepted: rest.map((c) => c.id),
        rejected: first ? [{ table: first.table, id: first.id, code: "invalid_data", message: "x" }] : [],
        conflicts: [],
        replayed: false,
      };
    },
    async pull(shop, cursor) {
      calls.push(`pull:${cursor}`);
      if (refused.has(shop)) throw Object.assign(new Error("introuvable"), { status: 404 });
      return pages.shift() ?? { changes: [], next_cursor: cursor, has_more: false };
    },
  };
  return { api, calls, pushed };
}

let n = 0;
const newBatchId = () => `batch-${++n}`;
const row = (seq: number): PulledRow => ({ table: "customers", id: `c${seq}`, server_seq: seq, deleted: false, data: {} });

describe("runSync", () => {
  beforeEach(() => (n = 0));

  it("envoie la boutique et les préférences avant les données", async () => {
    const { store } = memoryStore(1, {
      pendingShop: { id: "shop", name: "Boutique", activity_type: "food" },
      dirtyProfile: true,
    });
    const { api, calls } = fakeApi();
    await runSync({ store, api, shopId: "shop", deviceId: "d", newBatchId });
    expect(calls.slice(0, 3)).toEqual(["createShop", "updateMe", "push"]);
    expect(store.pendingShop()).toBeNull();
    expect(store.dirtyProfile()).toBeNull();
  });

  it("envoie le profil de la boutique modifié hors ligne, puis l'oublie", async () => {
    const { store } = memoryStore(1, { dirtyShop: true });
    const { api, calls } = fakeApi();
    await runSync({ store, api, shopId: "shop-1", deviceId: "d", newBatchId });
    expect(calls.slice(0, 2)).toEqual(["updateShop", "push"]);
    expect(store.dirtyShop()).toBeNull();
  });

  it("profil refusé (données invalides) : abandonné sans bloquer la synchronisation", async () => {
    const { store } = memoryStore(1, { dirtyShop: true });
    const { api, calls } = fakeApi();
    api.failShop(Object.assign(new Error("invalide"), { status: 422 }));
    await runSync({ store, api, shopId: "shop-1", deviceId: "d", newBatchId });
    expect(calls).toContain("push");
    expect(store.dirtyShop()).toBeNull();
  });

  it("profil non envoyé (réseau) : gardé pour la prochaine fois", async () => {
    const { store } = memoryStore(1, { dirtyShop: true });
    const { api } = fakeApi();
    api.failShop(Object.assign(new Error("réseau"), { status: 0 }));
    await expect(runSync({ store, api, shopId: "shop-1", deviceId: "d", newBatchId })).rejects.toThrow("réseau");
    expect(store.dirtyShop()).not.toBeNull();
  });

  it("vide l'outbox par lots de 200 et retire aussi les refus", async () => {
    const { store, state } = memoryStore(450);
    const { api, pushed } = fakeApi();
    const result = await runSync({ store, api, shopId: "s", deviceId: "d", newBatchId });
    expect(pushed.map((p) => p.changes.length)).toEqual([PUSH_BATCH, PUSH_BATCH, 50]);
    expect(state.outbox).toHaveLength(0);
    expect(result).toMatchObject({ pushed: 447, rejected: 3 });
    expect(state.rejected).toHaveLength(3);
  });

  it("après une coupure, renvoie le même lot avec le même batch_id", async () => {
    const { store, state } = memoryStore(3);
    const { api, pushed } = fakeApi();
    api.failNextPush();
    await expect(runSync({ store, api, shopId: "s", deviceId: "d", newBatchId })).rejects.toThrow("coupure");
    expect(state.outbox).toHaveLength(3); // rien n'est perdu
    await runSync({ store, api, shopId: "s", deviceId: "d", newBatchId });
    expect(pushed).toHaveLength(1);
    expect(pushed[0]!.batch_id).toBe("batch-1");
    expect(state.outbox).toHaveLength(0);
  });

  it("reçoit toutes les pages et retient le curseur", async () => {
    const { store, state } = memoryStore(0);
    const { api, calls } = fakeApi([
      { changes: [row(1), row(2)], next_cursor: 2, has_more: true },
      { changes: [row(3)], next_cursor: 3, has_more: false },
    ]);
    const result = await runSync({ store, api, shopId: "s", deviceId: "d", newBatchId });
    expect(calls).toEqual(["pull:0", "pull:2"]);
    expect(result.pulled).toBe(3);
    expect(state.cursor).toBe(3);
  });

  it("convertit l'outbox au format de l'API", async () => {
    const { store, state } = memoryStore(0);
    state.outbox.push(
      { id: 1, tableName: "products", rowId: "p1", op: "upsert", payload: { sell_price: 2700 }, baseVersion: 3, fields: ["sell_price"], batchId: null },
      { id: 2, tableName: "customers", rowId: "c1", op: "delete", payload: { name: "x" }, baseVersion: null, fields: null, batchId: null },
    );
    const { api, pushed } = fakeApi();
    await runSync({ store, api, shopId: "s", deviceId: "d", newBatchId });
    expect(pushed[0]!.changes).toEqual([
      { table: "products", op: "upsert", id: "p1", data: { sell_price: 2700 }, base_version: 3, fields: ["sell_price"] },
      { table: "customers", op: "delete", id: "c1", data: {} },
    ]);
  });

  describe("plusieurs boutiques", () => {
    const item = (id: number, shopId: string | null) => ({
      id, tableName: "sales", rowId: `r${id}`, op: "upsert" as const, payload: {}, baseVersion: null, fields: null, batchId: null, shopId,
    });

    it("chaque changement part avec le shop_id de sa boutique, la boutique ouverte d'abord", async () => {
      const { store, state } = memoryStore(0);
      state.outbox.push(item(1, "B"), item(2, "A"), item(3, "B"), item(4, null));
      const { api, pushed } = fakeApi();
      await runSync({ store, api, shopId: "A", deviceId: "d", newBatchId });
      expect(pushed.map((p) => [p.shop_id, p.changes.map((c) => c.id)])).toEqual([
        ["A", ["r2", "r4"]], // les anciens changements sans boutique vont à la boutique ouverte
        ["B", ["r1", "r3"]],
      ]);
      expect(state.outbox).toHaveLength(0);
    });

    it("reçoit la boutique ouverte puis les autres, chacune avec son curseur", async () => {
      const { store, state } = memoryStore(0);
      state.cursors = { A: 5, B: 9 };
      const { api, calls } = fakeApi();
      await runSync({ store, api, shopId: "A", otherShopIds: ["A", "B"], deviceId: "d", newBatchId });
      expect(calls).toEqual(["pull:5", "pull:9"]);
    });

    it("une autre boutique refusée ne bloque pas la boutique ouverte, ses changements restent", async () => {
      const { store, state } = memoryStore(0);
      state.outbox.push(item(1, "A"), item(2, "B"));
      const { api, pushed } = fakeApi();
      api.refuse("B");
      await runSync({ store, api, shopId: "A", otherShopIds: ["B"], deviceId: "d", newBatchId });
      expect(pushed.map((p) => p.shop_id)).toEqual(["A"]);
      expect(state.outbox.map((o) => o.rowId)).toEqual(["r2"]);
    });

    it("la boutique ouverte refusée reste une erreur", async () => {
      const { store } = memoryStore(1);
      const { api } = fakeApi();
      api.refuse("A");
      await expect(runSync({ store, api, shopId: "A", deviceId: "d", newBatchId })).rejects.toThrow("introuvable");
    });
  });
});
