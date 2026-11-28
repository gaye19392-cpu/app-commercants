/**
 * Stockage sécurisé : Keychain (iOS) / Keystore (Android) via expo-secure-store.
 * Sur le web (aperçu de développement uniquement, pas une cible de l'application),
 * SecureStore n'existe pas : repli sur localStorage, qui n'est PAS sécurisé.
 */
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const web = Platform.OS === "web";

export const secure = {
  get: (key: string, options?: SecureStore.SecureStoreOptions) =>
    web ? Promise.resolve(globalThis.localStorage?.getItem(key) ?? null) : SecureStore.getItemAsync(key, options),
  set: (key: string, value: string, options?: SecureStore.SecureStoreOptions) =>
    web ? Promise.resolve(globalThis.localStorage?.setItem(key, value)) : SecureStore.setItemAsync(key, value, options),
  delete: (key: string, options?: SecureStore.SecureStoreOptions) =>
    web ? Promise.resolve(globalThis.localStorage?.removeItem(key)) : SecureStore.deleteItemAsync(key, options),
};
