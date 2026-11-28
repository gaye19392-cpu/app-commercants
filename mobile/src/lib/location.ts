/** Position actuelle (précision moyenne : économise la batterie ; le serveur arrondit à ~500 m). */
import * as Location from "expo-location";

export async function currentPosition(): Promise<{ latitude: number; longitude: number } | null> {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) return null;
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { latitude: position.coords.latitude, longitude: position.coords.longitude };
}
