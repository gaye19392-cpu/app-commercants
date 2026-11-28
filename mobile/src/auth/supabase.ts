/** Client Supabase (connexion uniquement : les données passent par l'API FastAPI). */
import { createClient } from "@supabase/supabase-js";
import { AppState } from "react-native";

import { config } from "@/lib/config";

import { chunkedSecureStorage } from "./secureStorage";

export const supabase = createClient(
  config.supabaseUrl || "https://configuration-manquante.supabase.co",
  config.supabaseAnonKey || "configuration-manquante",
  {
    auth: {
      storage: chunkedSecureStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);

// Rafraîchit le jeton seulement quand l'application est au premier plan.
AppState.addEventListener("change", (state) => {
  if (state === "active") void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});

export const tokenSource = {
  getAccessToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
  refresh: async () => (await supabase.auth.refreshSession()).data.session?.access_token ?? null,
};
