import { ApiError } from "@/api";

import { AuthFlowError } from "./providers";

/** Clé de traduction du message à afficher pour une erreur de connexion. */
export function authErrorKey(error: unknown): string {
  if (error instanceof AuthFlowError) {
    switch (error.code) {
      case "cancelled":
        return "signIn.error_cancelled";
      case "play_services":
        return "signIn.error_play_services";
      case "config":
        return "signIn.error_config";
      case "provider_disabled":
        return "signIn.error_provider_disabled";
      case "invalid_code":
        return "otp.invalid";
      case "network":
        return "common.error_network";
      default:
        return "common.error_generic";
    }
  }
  if (error instanceof ApiError && error.status === 0) return "common.error_network";
  return "common.error_generic";
}

/** Code technique court affiché sous le message (aide au dépannage, sans donnée personnelle). */
export function authErrorDetail(error: unknown): string {
  if (error instanceof ApiError) {
    const reason = typeof error.details.reason === "string" ? ` · ${error.details.reason}` : "";
    return ` (${error.status} ${error.code}${reason})`;
  }
  if (error instanceof AuthFlowError && error.code === "unknown") return ` (${error.message.slice(0, 60)})`;
  return "";
}
