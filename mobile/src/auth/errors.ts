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
