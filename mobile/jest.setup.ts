/* Doublures des modules natifs pour les tests unitaires (Node, sans téléphone). */
jest.mock("expo-sqlite/kv-store", () => {
  const map = new Map<string, string>();
  const Storage = {
    getItemSync: (k: string) => map.get(k) ?? null,
    setItemSync: (k: string, v: string) => void map.set(k, v),
    removeItemSync: (k: string) => map.delete(k),
  };
  return { __esModule: true, Storage, default: Storage };
});

jest.mock("expo-secure-store", () => {
  const map = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
    getItemAsync: jest.fn(async (k: string) => map.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void map.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void map.delete(k)),
    __reset: () => map.clear(),
  };
});

jest.mock("expo-crypto", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nodeCrypto = require("node:crypto") as typeof import("node:crypto");
  return {
  randomUUID: () => nodeCrypto.randomUUID(),
  getRandomBytes: (n: number) => new Uint8Array(nodeCrypto.randomBytes(n)),
  digestStringAsync: jest.fn(async () => "digest"),
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  };
});

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

jest.mock("expo-speech", () => ({ speak: jest.fn(), stop: jest.fn(async () => undefined) }));

// Lottie : composant natif, remplacé par une vue vide dans les tests.
jest.mock("lottie-react-native", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native") as typeof import("react-native");
  return { __esModule: true, default: View };
});
