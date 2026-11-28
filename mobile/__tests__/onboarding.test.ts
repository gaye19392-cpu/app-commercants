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
