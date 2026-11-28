import { AppText } from "./AppText";

/** Message d'erreur simple, annoncé par les lecteurs d'écran. */
export function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <AppText variant="bodySm" color="danger" accessibilityLiveRegion="polite" accessibilityRole="alert">
      {children}
    </AppText>
  );
}
