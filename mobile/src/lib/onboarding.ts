/** Étape suivante du parcours d'accueil (moins de 2 minutes, 3 étapes maximum par action). */
import type { Href } from "expo-router";

import type { LocalShop } from "@/store/session";
import type { Language, OnboardingStep } from "@/store/settings";

export function onboardingRoute(state: {
  language: Language | null;
  status: "loading" | "signedOut" | "signedIn";
  step: OnboardingStep;
  shop: LocalShop | null;
}): Href {
  if (!state.language) return "/language";
  if (state.status !== "signedIn") return "/sign-in";
  switch (state.step) {
    case "language":
    case "sign-in":
    case "pin":
      return "/pin";
    case "usage-mode":
      return "/usage-mode";
    case "difficulty":
      return "/difficulty";
    case "tutorial":
      return "/tutorial";
    case "shop":
      return "/shop";
    case "done":
      return state.shop ? "/" : "/shop";
  }
}
