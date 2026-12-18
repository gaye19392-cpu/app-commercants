/** Prix de gros : quel prix unitaire appliquer à une ligne de vente. */
import { unitPriceFor, unitsToWholesale, wholesaleApplies, wholesaleError } from "@/domain/wholesale";

const riz = { sellPrice: 900, wholesalePrice: 850, wholesaleMinQty: 10 };
const sucre = { sellPrice: 700, wholesalePrice: null, wholesaleMinQty: null };

describe("prix de gros", () => {
  it("s'applique dès la quantité minimum", () => {
    expect([1, 9, 10, 25].map((q) => unitPriceFor(riz, q))).toEqual([900, 900, 850, 850]);
    expect(wholesaleApplies(riz, 0)).toBe(false);
  });

  it("« Vente en gros » : prix de gros quelle que soit la quantité, sauf sans prix de gros", () => {
    expect(unitPriceFor(riz, 1, true)).toBe(850);
    expect(unitPriceFor(sucre, 50, true)).toBe(700);
  });

  it("indique combien il manque pour le prix de gros", () => {
    expect([0, 3, 9, 10].map((q) => unitsToWholesale(riz, q))).toEqual([null, 7, 1, null]);
    expect(unitsToWholesale(sucre, 3)).toBeNull();
  });

  it("contrôle la saisie", () => {
    expect(wholesaleError(900, null, null)).toBeNull();
    expect(wholesaleError(900, 850, 10)).toBeNull();
    expect(wholesaleError(900, 850, null)).toBe("wholesale_incomplete");
    expect(wholesaleError(900, 0, 10)).toBe("wholesale_price");
    expect(wholesaleError(900, 850, 1)).toBe("wholesale_min_qty");
    expect(wholesaleError(900, 900, 10)).toBe("wholesale_not_lower");
  });
});
