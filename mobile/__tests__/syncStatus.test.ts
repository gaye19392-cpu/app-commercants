import { syncLabel } from "@/store/sync";

describe("syncLabel (indicateur de synchronisation)", () => {
  it.each([
    [{ phase: "idle", online: true, pendingCount: 0 }, "synced"],
    [{ phase: "idle", online: true, pendingCount: 3 }, "local"],
    [{ phase: "syncing", online: true, pendingCount: 3 }, "pending"],
    [{ phase: "idle", online: false, pendingCount: 0 }, "offline"],
    [{ phase: "idle", online: false, pendingCount: 2 }, "offline_pending"],
    [{ phase: "error", online: true, pendingCount: 1 }, "error"],
  ] as const)("%o → %s", (state, label) => {
    expect(syncLabel(state)).toBe(label);
  });
});
