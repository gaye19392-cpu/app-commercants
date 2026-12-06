/**
 * Photo d'un produit : prise ou choisie, recadrée en carré, réduite (600 px, JPEG 60 %,
 * environ 50 à 120 Ko) pour économiser la mémoire et les données mobiles, puis gardée
 * dans le dossier de l'application.
 */
import { Directory, File, Paths } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";

import { newId } from "./ids";

export type PhotoSource = "camera" | "library";

export async function pickProductPhoto(source: PhotoSource): Promise<string | null> {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 };
  const result =
    source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;

  const image = await ImageManipulator.manipulate(asset.uri).resize({ width: 600 }).renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG });
  if (Platform.OS === "web") return saved.uri; // aperçu navigateur : pas de dossier persistant

  const dir = new Directory(Paths.document, "products");
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, `${newId()}.jpg`);
  await new File(saved.uri).copy(target);
  return target.uri;
}

export function deletePhoto(uri: string | null): void {
  if (!uri || Platform.OS === "web") return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // photo déjà absente : rien à faire
  }
}

/**
 * Photo d'annonce du marketplace : carrée, 800 px, JPEG 60 % (environ 80 à 200 Ko, sous
 * la limite de 300 Ko du serveur). Renvoie aussi le contenu en base64 pour l'envoi.
 */
export async function pickListingPhoto(source: PhotoSource): Promise<{ uri: string; base64: string } | null> {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.8 };
  const result =
    source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  const image = await ImageManipulator.manipulate(asset.uri).resize({ width: 800 }).renderAsync();
  const saved = await image.saveAsync({ compress: 0.6, format: SaveFormat.JPEG, base64: true });
  if (!saved.base64) return null;
  return { uri: saved.uri, base64: saved.base64 };
}

/**
 * Logo de la boutique : carré, 256 px, JPEG 70 % (environ 10 à 30 Ko), rendu en data URI.
 * Il voyage avec le profil de la boutique (synchronisation) et s'imprime sur les rapports et reçus.
 */
export async function pickShopLogo(source: PhotoSource): Promise<string | null> {
  const permission =
    source === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return null;
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.9 };
  const result =
    source === "camera" ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  for (const [width, compress] of [[256, 0.7], [192, 0.5]] as const) {
    const image = await ImageManipulator.manipulate(asset.uri).resize({ width }).renderAsync();
    const saved = await image.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    const uri = saved.base64 ? `data:image/jpeg;base64,${saved.base64}` : null;
    if (uri && uri.length <= 75_000) return uri; // limite du serveur : 80 000 caractères
  }
  throw new Error("logo_too_large");
}
