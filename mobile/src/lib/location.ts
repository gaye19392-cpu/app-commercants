/**
 * Position actuelle, arrondie à ~500 m dans le téléphone avant tout envoi (comme le serveur) :
 * la position précise ne quitte jamais l'appareil. Précision moyenne : économise la batterie.
 */
import * as Location from "expo-location";

/** Pas de la grille, en degrés (≈ 500 m) : identique à LOCATION_PRECISION côté serveur. */
export const LOCATION_PRECISION = 0.005;

export function approximatePosition(latitude: number, longitude: number): { latitude: number; longitude: number } {
  const snap = (v: number) => Number((Math.round(v / LOCATION_PRECISION) * LOCATION_PRECISION).toFixed(4));
  return { latitude: snap(latitude), longitude: snap(longitude) };
}

export async function currentPosition(): Promise<{ latitude: number; longitude: number } | null> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return null;
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return approximatePosition(position.coords.latitude, position.coords.longitude);
}
