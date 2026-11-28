import { hasPin, lockDelayMs, MAX_ATTEMPTS, setPin, verifyPin } from "@/auth/pin";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const store = require("expo-secure-store") as { __reset: () => void; setItemAsync: jest.Mock };

beforeEach(() => store.__reset());

describe("code secret", () => {
  it("n'est jamais stocké en clair", async () => {
    await setPin("4821");
    const saved = store.setItemAsync.mock.calls.map((c) => String(c[1])).join(" ");
    expect(saved).not.toContain("4821");
    expect(await hasPin()).toBe(true);
  });

  it("accepte le bon code et refuse un mauvais", async () => {
    await setPin("4821");
    expect(await verifyPin("4821")).toEqual({ ok: true });
    expect(await verifyPin("1111")).toEqual({ ok: false, remaining: MAX_ATTEMPTS - 1, lockedForMs: 0 });
  });

  it("bloque après 5 erreurs, puis attend de plus en plus longtemps", async () => {
    await setPin("4821");
    const now = 1_000_000;
    for (let i = 0; i < MAX_ATTEMPTS - 1; i++) await verifyPin("0000", now);
    const fifth = await verifyPin("0000", now);
    expect(fifth).toEqual({ ok: false, remaining: 0, lockedForMs: 30_000 });
    // Même le bon code est refusé pendant l'attente.
    expect((await verifyPin("4821", now + 1_000)).ok).toBe(false);
    expect((await verifyPin("4821", now + 31_000)).ok).toBe(true);
  });

  it("délais : 0 avant 5 erreurs, puis 30 s, 60 s, 120 s…", () => {
    expect([4, 5, 6, 7].map(lockDelayMs)).toEqual([0, 30_000, 60_000, 120_000]);
  });

  it("refuse un code qui n'est pas fait de 4 à 6 chiffres", async () => {
    await expect(setPin("12a4")).rejects.toThrow();
  });
});
