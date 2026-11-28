import * as Crypto from "expo-crypto";

/** UUID v4 généré sur le téléphone (écriture hors ligne possible). */
export const newId = (): string => Crypto.randomUUID();

/** Horodatage ISO 8601 UTC (format attendu par le serveur). */
export const nowIso = (): string => new Date().toISOString();
