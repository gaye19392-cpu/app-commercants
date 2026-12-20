/**
 * Configuration Expo. Les identifiants viennent des variables d'environnement (.env à la
 * racine de mobile/, voir .env.example du dépôt) : rien de secret n'est écrit ici.
 */
import { existsSync } from "node:fs";

import type { ConfigContext, ExpoConfig } from "expo/config";

const IOS_BUNDLE_ID = process.env.APP_IOS_BUNDLE_ID ?? "sn.moncommerce.app";
const ANDROID_PACKAGE = process.env.APP_ANDROID_PACKAGE ?? "sn.moncommerce.app";
// Schéma inversé du client OAuth iOS de Google (com.googleusercontent.apps.XXXX).
const GOOGLE_IOS_URL_SCHEME = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME;
// Firebase (notifications Android) : variable EAS de type fichier GOOGLE_SERVICES_JSON pour les
// constructions dans le cloud, ou fichier local mobile/google-services.json (ignoré par git).
const GOOGLE_SERVICES_FILE =
  process.env.GOOGLE_SERVICES_JSON ?? (existsSync("./google-services.json") ? "./google-services.json" : undefined);

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: "Mon Commerce",
  slug: "mon-commerce",
  owner: "xaviergaye",
  scheme: "moncommerce",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "automatic",
  backgroundColor: "#F3F5F4",
  ios: {
    bundleIdentifier: IOS_BUNDLE_ID,
    // Téléphone seulement : pas de captures iPad à fournir à l'App Store.
    supportsTablet: false,
    usesAppleSignIn: true,
    infoPlist: {
      NSFaceIDUsageDescription: "Pour ouvrir l'application avec votre visage.",
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: ANDROID_PACKAGE,
    ...(GOOGLE_SERVICES_FILE ? { googleServicesFile: GOOGLE_SERVICES_FILE } : {}),
    adaptiveIcon: {
      backgroundColor: "#1B7F4C",
      foregroundImage: "./assets/android-icon-foreground.png",
      backgroundImage: "./assets/android-icon-background.png",
      monochromeImage: "./assets/android-icon-monochrome.png",
    },
    predictiveBackGestureEnabled: false,
    permissions: ["USE_BIOMETRIC", "USE_FINGERPRINT"],
    // Jamais de micro ni de position en arrière-plan : moins d'autorisations, revue plus simple.
    blockedPermissions: ["android.permission.RECORD_AUDIO", "android.permission.ACCESS_BACKGROUND_LOCATION"],
  },
  web: { favicon: "./assets/favicon.png", output: "single" },
  plugins: [
    "expo-router",
    "expo-sqlite",
    "expo-secure-store",
    "expo-localization",
    "expo-font",
    "expo-apple-authentication",
    ["expo-notifications", { color: "#1B7F4C" }],
    [
      "expo-location",
      { locationWhenInUsePermission: "Pour placer votre boutique dans l'annuaire et trouver les commerçants proches." },
    ],
    [
      "expo-image-picker",
      {
        cameraPermission: "Pour photographier vos produits et scanner leurs codes-barres.",
        photosPermission: "Pour choisir la photo d'un produit.",
        microphonePermission: false,
      },
    ],
    [
      "expo-camera",
      {
        cameraPermission: "Pour scanner les codes-barres de vos produits.",
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      "expo-local-authentication",
      { faceIDPermission: "Pour ouvrir l'application avec votre visage." },
    ],
    ["expo-splash-screen", { image: "./assets/splash-icon.png", backgroundColor: "#F3F5F4", imageWidth: 160 }],
    // Android 8 (API 26) minimum comme demandé ; iOS 16.4 = minimum imposé par Expo SDK 58.
    ["expo-build-properties", { android: { minSdkVersion: 26 }, ios: { deploymentTarget: "16.4" } }],
    ...(GOOGLE_IOS_URL_SCHEME
      ? [["@react-native-google-signin/google-signin", { iosUrlScheme: GOOGLE_IOS_URL_SCHEME }] as [string, object]]
      : ["@react-native-google-signin/google-signin"]),
  ],
  experiments: { typedRoutes: true },
  // Projet EAS (expo.dev/accounts/xaviergaye/projects/mon-commerce) : identifiant public.
  extra: { router: {}, eas: { projectId: "f0f0bae0-2136-4fa2-a1fb-c684cc5a28a9" } },
});
