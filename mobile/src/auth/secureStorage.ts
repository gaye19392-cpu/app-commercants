/**
 * Stockage chiffré de la session Supabase (Keychain iOS / Keystore Android).
 * SecureStore limite chaque valeur à ~2 Ko : la session (plus longue) est découpée.
 */
import * as SecureStore from "expo-secure-store";

import { secure } from "@/lib/secure";

const CHUNK = 1800;
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, "_");

export const chunkedSecureStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safeKey(key);
    const count = await secure.get(`${k}.n`, OPTIONS);
    if (!count) return null;
    const parts: string[] = [];
    for (let i = 0; i < Number(count); i++) {
      const part = await secure.get(`${k}.${i}`, OPTIONS);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join("");
  },
  async setItem(key: string, value: string): Promise<void> {
    const k = safeKey(key);
    const old = Number((await secure.get(`${k}.n`, OPTIONS)) ?? 0);
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, "g")) ?? [""];
    for (let i = 0; i < parts.length; i++) await secure.set(`${k}.${i}`, parts[i]!, OPTIONS);
    for (let i = parts.length; i < old; i++) await secure.delete(`${k}.${i}`, OPTIONS);
    await secure.set(`${k}.n`, String(parts.length), OPTIONS);
  },
  async removeItem(key: string): Promise<void> {
    const k = safeKey(key);
    const count = Number((await secure.get(`${k}.n`, OPTIONS)) ?? 0);
    for (let i = 0; i < count; i++) await secure.delete(`${k}.${i}`, OPTIONS);
    await secure.delete(`${k}.n`, OPTIONS);
  },
};
