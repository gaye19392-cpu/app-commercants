/** Droits du patron, du gérant et du vendeur ; codes d'invitation ; ventes par personne. */
import { can, isEmployee, routeAllowed } from "@/domain/roles";
import { codeReady, daysLeft, joinError, normalizeCode, salesByPerson, teamError } from "@/domain/staff";

describe("droits selon le rôle", () => {
  it("le patron peut tout", () => {
    for (const a of ["staff", "shopProfile", "reports", "cancel", "products", "profit"] as const) expect(can("owner", a)).toBe(true);
    expect(can(undefined, "staff")).toBe(true); // ancienne boutique sans rôle : la sienne
  });

  it("le gérant fait tout sauf l'équipe, le profil, l'abonnement, le score et la tontine", () => {
    for (const a of ["reports", "cancel", "products", "stockMoves", "suppliers", "profit", "groupOrders"] as const) expect(can("manager", a)).toBe(true);
    for (const a of ["staff", "shopProfile", "onlineShop", "subscription", "trustScore", "tontine"] as const) expect(can("manager", a)).toBe(false);
  });

  it("le vendeur n'annule rien, ne gère pas le stock et ne voit pas les bénéfices", () => {
    for (const a of ["reports", "cancel", "products", "stockMoves", "suppliers", "profit", "staff", "health"] as const) expect(can("seller", a)).toBe(false);
    expect(isEmployee("seller")).toBe(true);
    expect(isEmployee("owner")).toBe(false);
  });

  it("les écrans réservés sont fermés, les autres restent ouverts", () => {
    expect(routeAllowed("seller", "/reports")).toBe(false);
    expect(routeAllowed("seller", "/product/new")).toBe(false);
    expect(routeAllowed("seller", "/supplier/abc")).toBe(false);
    expect(routeAllowed("seller", "/restock")).toBe(false);
    expect(routeAllowed("manager", "/restock")).toBe(true);
    expect(routeAllowed("seller", "/sales")).toBe(false);
    expect(routeAllowed("seller", "/invoices")).toBe(false);
    expect(routeAllowed("seller", "/broadcast/new")).toBe(false);
    expect(routeAllowed("manager", "/broadcast")).toBe(true);
    expect(routeAllowed("seller", "/monthly")).toBe(false);
    expect(routeAllowed("manager", "/monthly")).toBe(true);
    expect(routeAllowed("seller", "/expiry")).toBe(false);
    expect(routeAllowed("manager", "/expiry")).toBe(true);
    expect(routeAllowed("seller", "/goal")).toBe(false);
    expect(routeAllowed("seller", "/prices")).toBe(false);
    expect(routeAllowed("manager", "/prices")).toBe(true);
    expect(routeAllowed("manager", "/goal")).toBe(true);
    expect(routeAllowed("seller", "/sale/new")).toBe(true);
    expect(routeAllowed("seller", "/debt/payment")).toBe(true);
    expect(routeAllowed("seller", "/cash-closing")).toBe(true);
    expect(routeAllowed("manager", "/reports")).toBe(true);
    expect(routeAllowed("manager", "/employees")).toBe(false);
    expect(routeAllowed("manager", "/shop-profile")).toBe(false);
    expect(routeAllowed("owner", "/employees/invite")).toBe(true);
  });
});

describe("codes d'invitation", () => {
  it("majuscules, sans espaces ni tirets", () => {
    expect(normalizeCode(" ab3-k7p ")).toBe("AB3K7P");
    expect(codeReady("ab3 k7")).toBe(false);
    expect(codeReady("ab3k7p")).toBe(true);
  });

  it("jours restants arrondis au jour supérieur, jamais négatifs", () => {
    const now = new Date("2026-12-18T10:00:00Z");
    expect(daysLeft("2026-12-25T10:00:00Z", now)).toBe(7);
    expect(daysLeft("2026-12-18T11:00:00Z", now)).toBe(1);
    expect(daysLeft("2026-12-17T10:00:00Z", now)).toBe(0);
  });

  it("messages d'erreur", () => {
    expect(joinError({ code: "invite_invalid", status: 404 })).toBe("invite_invalid");
    expect(joinError({ code: "already_member", status: 409 })).toBe("already_member");
    expect(joinError({ status: 0 })).toBe("need_internet");
    expect(joinError(new Error("x"))).toBe("generic");
    expect(teamError({ code: "too_many_members", status: 409 })).toBe("too_many_members");
    expect(teamError({ status: 503, retryable: true })).toBe("need_internet");
    // L'équipe fait partie de Premium (patron sans abonnement, ou abonnement arrêté).
    expect(teamError({ code: "premium_required", status: 403 })).toBe("premium_required");
    expect(joinError({ code: "premium_required", status: 403 })).toBe("premium_required");
  });
});

describe("ventes par personne", () => {
  it("les ventes sans auteur comptent pour le patron", () => {
    const m = salesByPerson(
      [
        { createdBy: null, total: 25000, count: 1 },
        { createdBy: "boss", total: 5000, count: 2 },
        { createdBy: "awa", total: 17000, count: 1 },
      ],
      "boss",
    );
    expect(m.get("boss")).toEqual({ total: 30000, count: 3 });
    expect(m.get("awa")).toEqual({ total: 17000, count: 1 });
  });
});
