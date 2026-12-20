/**
 * Connexion par Google, Apple ou numéro de téléphone, via Supabase Auth.
 * Google et Apple : connexion native sur le téléphone → idToken → signInWithIdToken.
 * Google sans module natif (Expo Go) : page Google sécurisée dans l'application
 * (signInWithOAuth + expo-web-browser), qui renvoie la session dans le lien de retour.
 */
import type * as GoogleModule from "@react-native-google-signin/google-signin";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { config } from "@/lib/config";

import { supabase } from "./supabase";

export type AuthErrorCode =
  | "cancelled"
  | "play_services"
  | "config"
  | "network"
  | "invalid_code"
  | "rate_limited"
  | "provider_disabled"
  | "unknown";

export class AuthFlowError extends Error {
  constructor(readonly code: AuthErrorCode, message?: string) {
    super(message ?? code);
  }
}

function fromSupabase(error: { message: string; status?: number; code?: string } | null): never | void {
  if (!error) return;
  if (error.status === 429) throw new AuthFlowError("rate_limited", error.message);
  if (error.code === "provider_disabled") throw new AuthFlowError("provider_disabled", error.message);
  if (error.code === "otp_expired" || /token|otp/i.test(error.message)) {
    throw new AuthFlowError("invalid_code", error.message);
  }
  if (/fetch|network/i.test(error.message)) throw new AuthFlowError("network", error.message);
  throw new AuthFlowError("unknown", error.message);
}

let googleConfigured = false;

/**
 * Module Google chargé seulement au moment de la connexion : il n'existe pas dans
 * Expo Go (tests sur iPhone sans compte Apple Developer), où il lèverait une erreur
 * dès l'ouverture de l'application.
 */
function loadGoogle(): typeof GoogleModule | null {
  try {
    return require("@react-native-google-signin/google-signin") as typeof GoogleModule; // eslint-disable-line @typescript-eslint/no-require-imports
  } catch {
    return null;
  }
}

/** Google est proposé sur le téléphone (natif ou page sécurisée) ; sur le web seulement s'il est configuré. */
export const googleAvailable = () => Platform.OS !== "web" || Boolean(config.googleWebClientId);

/**
 * Connexion Google par la page sécurisée (Expo Go, ou build sans identifiant Google natif).
 * Le lien de retour (exp://… dans Expo Go, moncommerce://… dans l'application) doit figurer
 * dans « Redirect URLs » de Supabase.
 */
async function signInWithGoogleBrowser(): Promise<void> {
  const redirectTo = Linking.createURL("auth/callback");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: "select_account" } },
  });
  fromSupabase(error);
  if (!data?.url) throw new AuthFlowError("config", "URL de connexion absente");
  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== "success") throw new AuthFlowError("cancelled");
  const session = parseAuthRedirect(result.url);
  if ("error" in session) {
    throw new AuthFlowError(/provider|disabled/i.test(session.error) ? "provider_disabled" : "unknown", session.error);
  }
  const { error: setError } = await supabase.auth.setSession(session);
  fromSupabase(setError);
}

/** Jetons (ou erreur) renvoyés par Supabase dans le lien de retour, après « # » ou « ? ». */
export function parseAuthRedirect(url: string): { access_token: string; refresh_token: string } | { error: string } {
  const params = new URLSearchParams();
  for (const part of [url.split("#")[1], url.split("?")[1]?.split("#")[0]]) {
    if (part) new URLSearchParams(part).forEach((v, k) => params.set(k, v));
  }
  const access = params.get("access_token");
  const refresh = params.get("refresh_token");
  if (access && refresh) return { access_token: access, refresh_token: refresh };
  return { error: params.get("error_description") ?? params.get("error") ?? "jetons absents" };
}

export async function signInWithGoogle(): Promise<void> {
  // Sur iPhone, le module natif exige l'identifiant iOS (sinon l'application se ferme) :
  // sans lui, on passe par la page sécurisée.
  const native = Boolean(config.googleWebClientId) && (Platform.OS !== "ios" || Boolean(config.googleIosClientId));
  const google = native ? loadGoogle() : null;
  // Expo Go (pas de module natif) ou identifiant Google absent : page sécurisée.
  if (!google) return signInWithGoogleBrowser();
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = google;
  if (!googleConfigured) {
    GoogleSignin.configure({
      webClientId: config.googleWebClientId,
      iosClientId: config.googleIosClientId || undefined,
    });
    googleConfigured = true;
  }
  try {
    if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) throw new AuthFlowError("cancelled");
    const idToken = response.data.idToken;
    if (!idToken) throw new AuthFlowError("config", "idToken absent : vérifier webClientId");
    const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken });
    fromSupabase(error);
  } catch (e) {
    if (e instanceof AuthFlowError) throw e;
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED || e.code === statusCodes.IN_PROGRESS) {
        throw new AuthFlowError("cancelled");
      }
      if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) throw new AuthFlowError("play_services");
    }
    throw new AuthFlowError("unknown", String(e));
  }
}

export async function isAppleAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

export async function signInWithApple(): Promise<void> {
  // Nonce : la version hachée va à Apple, la version brute à Supabase (anti-rejeu).
  const rawNonce = Array.from(Crypto.getRandomBytes(16), (b) => b.toString(16).padStart(2, "0")).join("");
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string }).code === "ERR_REQUEST_CANCELED") throw new AuthFlowError("cancelled");
    throw new AuthFlowError("unknown", String(e));
  }
  if (!credential.identityToken) throw new AuthFlowError("unknown", "identityToken absent");
  const { error } = await supabase.auth.signInWithIdToken({
    provider: "apple",
    token: credential.identityToken,
    nonce: rawNonce,
  });
  fromSupabase(error);
  // Apple ne donne le nom qu'à la toute première connexion : on le garde dans le profil.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ");
  if (name) await supabase.auth.updateUser({ data: { full_name: name } });
}

/** +221 + 9 chiffres. */
export const toE164 = (localDigits: string) => `+221${localDigits.replace(/\D/g, "")}`;

export async function sendPhoneCode(localDigits: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({ phone: toE164(localDigits) });
  fromSupabase(error);
}

export async function verifyPhoneCode(localDigits: string, code: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ phone: toE164(localDigits), token: code, type: "sms" });
  fromSupabase(error);
}

export async function signOutEverywhere(): Promise<void> {
  await supabase.auth.signOut().catch(() => undefined);
  if (googleConfigured) await loadGoogle()?.GoogleSignin.signOut().catch(() => undefined);
}
