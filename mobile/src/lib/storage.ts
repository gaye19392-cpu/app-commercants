/** Stockage clé/valeur local (SQLite), synchrone : préférences non sensibles uniquement.
 *  Les secrets (session, PIN) vont dans expo-secure-store (voir auth/secureSession.ts). */
import { Storage } from "expo-sqlite/kv-store";
import type { StateStorage } from "zustand/middleware";

export const kvStorage: StateStorage = {
  getItem: (key) => Storage.getItemSync(key),
  setItem: (key, value) => Storage.setItemSync(key, value),
  removeItem: (key) => {
    Storage.removeItemSync(key);
  },
};
