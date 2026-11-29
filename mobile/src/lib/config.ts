import Constants from "expo-constants";

/** Configuration publique (préfixe EXPO_PUBLIC_ : visible dans l'application, jamais de secret). */
export const config = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "",
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000/api/v1",
  googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "",
  googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? "",
  appVersion: Constants.expoConfig?.version ?? "1.0.0",
  /** Bouton « Payer par Wave ou Orange Money » : seulement pour les APK hors stores. */
  externalPayment: process.env.EXPO_PUBLIC_EXTERNAL_PAYMENT === "1",
};

/** Adresse publique du serveur (pages légales), sans /api/v1. */
export const publicBaseUrl = () => config.apiUrl.replace(/\/api\/v1\/?$/, "");
export const privacyUrl = () => process.env.EXPO_PUBLIC_PRIVACY_URL || `${publicBaseUrl()}/confidentialite`;

export const isConfigured = () => Boolean(config.supabaseUrl && config.supabaseAnonKey);
