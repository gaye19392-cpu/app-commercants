/**
 * Code secret (PIN) qui verrouille l'application sur ce téléphone.
 *
 * - Jamais stocké en clair : dérivé avec scrypt (sel aléatoire), dans le stockage chiffré.
 * - Paramètres choisis pour rester rapides (< 1 s) sur un téléphone d'entrée de gamme.
 * - Après 5 erreurs, attente croissante (30 s, 60 s, 120 s…).
 * - Ce n'est pas un mot de passe serveur : il ne quitte jamais le téléphone.
 */
import { scryptAsync } from "@noble/hashes/scrypt.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import * as Crypto from "expo-crypto";
import { secure } from "@/lib/secure";

const KEY = "pin.v1";
const ATTEMPTS_KEY = "pin.attempts";
const PARAMS = { N: 2 ** 14, r: 8, p: 1, dkLen: 32 } as const;
export const PIN_LENGTH = 4;
export const MAX_ATTEMPTS = 5;

type Stored = { salt: string; hash: string; N: number; r: number; p: number };
type Attempts = { failures: number; lockedUntil: number };

async function derive(pin: string, salt: Uint8Array, params: { N: number; r: number; p: number }) {
  return scryptAsync(new TextEncoder().encode(pin), salt, { ...params, dkLen: 32 });
}

function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

export async function hasPin(): Promise<boolean> {
  return (await secure.get(KEY)) !== null;
}

export async function setPin(pin: string): Promise<void> {
  if (!/^\d{4,6}$/.test(pin)) throw new Error("PIN invalide");
  const salt = Crypto.getRandomBytes(16);
  const hash = await derive(pin, salt, PARAMS);
  const stored: Stored = { salt: bytesToHex(salt), hash: bytesToHex(hash), N: PARAMS.N, r: PARAMS.r, p: PARAMS.p };
  await secure.set(KEY, JSON.stringify(stored));
  await secure.delete(ATTEMPTS_KEY);
}

export async function clearPin(): Promise<void> {
  await secure.delete(KEY);
  await secure.delete(ATTEMPTS_KEY);
}

async function readAttempts(): Promise<Attempts> {
  const raw = await secure.get(ATTEMPTS_KEY);
  return raw ? (JSON.parse(raw) as Attempts) : { failures: 0, lockedUntil: 0 };
}

/** Délai d'attente après `failures` erreurs (0 tant qu'il reste des essais). */
export function lockDelayMs(failures: number): number {
  if (failures < MAX_ATTEMPTS) return 0;
  return 30_000 * 2 ** Math.min(failures - MAX_ATTEMPTS, 5);
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; remaining: number; lockedForMs: number };

export async function verifyPin(pin: string, now = Date.now()): Promise<VerifyResult> {
  const attempts = await readAttempts();
  if (attempts.lockedUntil > now) {
    return { ok: false, remaining: 0, lockedForMs: attempts.lockedUntil - now };
  }
  const raw = await secure.get(KEY);
  if (!raw) return { ok: false, remaining: 0, lockedForMs: 0 };
  const stored = JSON.parse(raw) as Stored;
  const hash = await derive(pin, hexToBytes(stored.salt), stored);
  if (equal(hash, hexToBytes(stored.hash))) {
    await secure.delete(ATTEMPTS_KEY);
    return { ok: true };
  }
  const failures = attempts.failures + 1;
  const delay = lockDelayMs(failures);
  await secure.set(ATTEMPTS_KEY, JSON.stringify({ failures, lockedUntil: delay ? now + delay : 0 }));
  return { ok: false, remaining: Math.max(MAX_ATTEMPTS - failures, 0), lockedForMs: delay };
}
