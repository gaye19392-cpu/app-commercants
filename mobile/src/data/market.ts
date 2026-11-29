/**
 * Marketplace (module 12) : en ligne seulement (plusieurs utilisateurs). En mode
 * démonstration, mêmes fonctions sur des données d'exemple.
 */
import { api, ApiError, type ListingInput } from "@/api";
import { publicBaseUrl } from "@/lib/config";
import { useSession } from "@/store/session";

import { demoMarket } from "./marketDemo";

export const market = new Proxy({} as typeof api.market, {
  get(_target, key: keyof typeof api.market) {
    return useSession.getState().demo ? (demoMarket as unknown as typeof api.market)[key] : api.market[key];
  },
});

/** Adresse complète d'une photo (le serveur renvoie un chemin, la démo une adresse locale). */
export function photoUri(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.startsWith("/") ? `${publicBaseUrl()}${url}` : url;
}

/** Envoie les nouvelles photos (adresse locale + base64) puis enregistre l'annonce. */
export async function saveListing(
  id: string,
  input: Omit<ListingInput, "photo_ids">,
  photos: { uri: string; id?: string; base64?: string }[],
) {
  const demo = useSession.getState().demo;
  const ids: string[] = [];
  for (const p of photos) {
    if (p.id) ids.push(p.id);
    else if (demo) ids.push(p.uri);
    else if (p.base64) ids.push((await api.market.uploadPhoto(p.base64)).id);
  }
  return market.save(id, { ...input, photo_ids: ids });
}

/** Code d'erreur du serveur (ou « network ») pour afficher un message traduit. */
export function errorCode(e: unknown): string {
  if (e instanceof ApiError) return e.status === 0 ? "network" : e.code;
  return (e as { code?: string })?.code ?? "unknown";
}
