/** Promotions et remises : prix appliqué, durée, remise du panier, total des remises. */
import { can } from "@/domain/roles";
import {
  discountAmount,
  discountError,
  discountsGiven,
  linePrice,
  promoActive,
  promoEnded,
  promoError,
  promoPercent,
  promoUntilFor,
} from "@/domain/promo";

const TODAY = "2026-12-19";
const riz = { sellPrice: 1000, wholesalePrice: 850, wholesaleMinQty: 10, promoPrice: 900, promoUntil: "2026-12-25" };
const sucre = { sellPrice: 700, wholesalePrice: null, wholesaleMinQty: null, promoPrice: null, promoUntil: null };

describe("promotion d'un produit", () => {
  it("est en cours jusqu'à la date de fin incluse, ou sans fin", () => {
    expect(promoActive(riz, TODAY)).toBe(true);
    expect(promoActive(riz, "2026-12-25")).toBe(true);
    expect(promoActive(riz, "2026-12-26")).toBe(false);
    expect(promoEnded(riz, "2026-12-26")).toBe(true);
    expect(promoActive({ ...riz, promoUntil: null }, "2030-01-01")).toBe(true);
    expect(promoActive(sucre, TODAY)).toBe(false);
    // Prix promo pas plus bas (le prix normal a baissé depuis) : ignorée.
    expect(promoActive({ ...riz, sellPrice: 900 }, TODAY)).toBe(false);
  });

  it("donne la baisse en %", () => {
    expect(promoPercent(1000, 900)).toBe(10);
    expect(promoPercent(1500, 1000)).toBe(33);
    expect(promoPercent(1000, 1000)).toBe(0);
  });

  it("applique le prix le plus bas entre la promotion et le prix de gros", () => {
    expect(linePrice(riz, 1, false, TODAY)).toEqual({ unitPrice: 900, originalPrice: 1000, kind: "promo" });
    expect(linePrice(riz, 10, false, TODAY)).toEqual({ unitPrice: 850, originalPrice: null, kind: "wholesale" });
    expect(linePrice(riz, 1, false, "2026-12-26")).toEqual({ unitPrice: 1000, originalPrice: null, kind: null });
    expect(linePrice({ ...riz, promoPrice: 800 }, 10, false, TODAY)).toEqual({ unitPrice: 800, originalPrice: 1000, kind: "promo" });
    expect(linePrice(sucre, 3, true, TODAY)).toEqual({ unitPrice: 700, originalPrice: null, kind: null });
  });

  it("calcule la date de fin selon la durée choisie", () => {
    expect(promoUntilFor("1w", TODAY)).toBe("2026-12-25");
    expect(promoUntilFor("2w", TODAY)).toBe("2027-01-01");
    expect(promoUntilFor("1m", TODAY)).toBe("2027-01-17");
    expect(promoUntilFor("none", TODAY)).toBeNull();
  });

  it("contrôle la saisie", () => {
    expect(promoError(1000, null)).toBeNull();
    expect(promoError(1000, 900)).toBeNull();
    expect(promoError(1000, 0)).toBe("promo_price");
    expect(promoError(1000, 1000)).toBe("promo_not_lower");
  });
});

describe("remise sur la vente", () => {
  it("en % (arrondie au franc) ou en F, jamais plus que le total", () => {
    expect(discountAmount(8500, { kind: "percent", value: 10 })).toBe(850);
    expect(discountAmount(2475, { kind: "percent", value: 5 })).toBe(124);
    expect(discountAmount(8500, { kind: "amount", value: 500 })).toBe(500);
    expect(discountAmount(300, { kind: "amount", value: 500 })).toBe(300);
    expect(discountAmount(8500, null)).toBe(0);
  });

  it("refuse une remise de tout le total", () => {
    expect(discountError(8500, { kind: "percent", value: 20 })).toBeNull();
    expect(discountError(8500, { kind: "percent", value: 100 })).toBe("discount_too_big");
    expect(discountError(8500, { kind: "amount", value: 8500 })).toBe("discount_too_big");
    expect(discountError(8500, null)).toBeNull();
  });

  it("est réservée au patron et au gérant", () => {
    expect([can("owner", "discount"), can("manager", "discount"), can("seller", "discount")]).toEqual([true, true, false]);
  });

  it("additionne les promotions et les remises accordées", () => {
    const sales = [{ discount: 500 }, { discount: 0 }];
    const items = [
      { qty: 2, unitPrice: 900, originalPrice: 1000 },
      { qty: 10, unitPrice: 850, originalPrice: null },
    ];
    expect(discountsGiven(sales, items)).toEqual({ promos: 200, discounts: 500, total: 700 });
  });
});
