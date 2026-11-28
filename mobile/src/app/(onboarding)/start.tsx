import { Redirect } from "expo-router";

import { onboardingRoute } from "@/lib/onboarding";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

/** Point d'entrée du parcours d'accueil : reprend là où l'utilisateur s'était arrêté. */
export default function Start() {
  const language = useSettings((s) => s.language);
  const step = useSettings((s) => s.onboardingStep);
  const status = useSession((s) => s.status);
  const shop = useSession((s) => s.shop);
  return <Redirect href={onboardingRoute({ language, status, step, shop })} />;
}
