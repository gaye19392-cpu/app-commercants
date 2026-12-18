import { Redirect, router } from "expo-router";
import { useEffect, useState } from "react";

/**
 * Lien de retour de la connexion Google par page sécurisée. Sur iPhone, la page le capte
 * elle-même ; sur Android, le lien peut aussi ouvrir cet écran : on revient simplement en arrière.
 */
export default function AuthCallback() {
  const [canGoBack] = useState(() => router.canGoBack());
  useEffect(() => {
    if (canGoBack) router.back();
  }, [canGoBack]);
  return canGoBack ? null : <Redirect href="/" />;
}
