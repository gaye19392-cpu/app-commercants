/** Plusieurs boutiques : vue d'ensemble, droit d'ajout, messages d'erreur. */
import { addShopError, canAddShop, shopCards } from "@/domain/shops";

const shop = (id: string, over: Partial<{ zone: string | null; city: string | null }> = {}) => ({ id, name: `Boutique ${id}`, zone: null, city: null, logo: null, ...over });

describe("shopCards", () => {
  it("garde l'ordre d'ajout, marque la boutique ouverte et additionne les ventes du jour", () => {
    const r = shopCards(
      [shop("A", { zone: "Médina", city: "Dakar" }), shop("B"), shop("C", { zone: " " })],
      [{ shopId: "B", total: 12000, count: 3 }, { shopId: "A", total: 5000, count: 1 }],
      "B",
    );
    expect(r.cards.map((c) => [c.id, c.active, c.salesToday, c.salesCount, c.place])).toEqual([
      ["A", false, 5000, 1, "Médina, Dakar"],
      ["B", true, 12000, 3, null],
      ["C", false, 0, 0, null],
    ]);
    expect(r.total).toBe(17000);
    expect(r.count).toBe(4);
  });
});

describe("canAddShop", () => {
  it("la première boutique est gratuite, les suivantes demandent le premium", () => {
    expect(canAddShop(0, false)).toBe(true);
    expect(canAddShop(1, false)).toBe(false);
    expect(canAddShop(1, true)).toBe(true);
  });
});

describe("addShopError", () => {
  it("traduit les refus du serveur et les coupures", () => {
    expect(addShopError({ status: 403, code: "premium_required" })).toBe("premium_required");
    expect(addShopError({ status: 0, code: "network" })).toBe("need_internet");
    expect(addShopError({ status: 503, retryable: true })).toBe("need_internet");
    expect(addShopError(new Error("x"))).toBe("generic");
  });
});
