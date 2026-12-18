import { onboardingRoute } from "@/lib/onboarding";
import type { LocalShop } from "@/store/session";

const shop = { id: "s" } as LocalShop;

describe("onboardingRoute", () => {
  it("commence par la langue, puis la connexion", () => {
    expect(onboardingRoute({ language: null, status: "signedOut", step: "language", shop: null })).toBe("/language");
    expect(onboardingRoute({ language: "fr", status: "signedOut", step: "sign-in", shop: null })).toBe("/sign-in");
  });
  it("reprend à l'étape en cours après la connexion", () => {
    expect(onboardingRoute({ language: "wo", status: "signedIn", step: "pin", shop: null })).toBe("/pin");
    expect(onboardingRoute({ language: "wo", status: "signedIn", step: "difficulty", shop: null })).toBe("/difficulty");
    expect(onboardingRoute({ language: "wo", status: "signedIn", step: "shop", shop: null })).toBe("/shop");
  });
  it("sans boutique, impossible d'entrer dans l'application", () => {
    expect(onboardingRoute({ language: "fr", status: "signedIn", step: "done", shop: null })).toBe("/shop");
    expect(onboardingRoute({ language: "fr", status: "signedIn", step: "done", shop })).toBe("/");
  });
});

describe("connexion Google par page sécurisée", () => {
  it("lit les jetons du lien de retour, ou l'erreur", () => {
    const { parseAuthRedirect } = jest.requireActual("@/auth/providers") as typeof import("@/auth/providers");
    expect(parseAuthRedirect("exp://192.168.1.2:8081/--/auth/callback#access_token=a1&refresh_token=r1&expires_in=3600")).toEqual({
      access_token: "a1",
      refresh_token: "r1",
    });
    expect(parseAuthRedirect("moncommerce://auth/callback?error=access_denied&error_description=Provider+is+not+enabled")).toEqual({
      error: "Provider is not enabled",
    });
  });
});
