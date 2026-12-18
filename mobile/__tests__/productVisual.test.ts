/** Vignette d'un produit sans photo : initiales et teinte stable. */
import { productInitials, productTone } from "@/components/ProductVisual";

describe("productInitials", () => {
  it("prend les deux premiers mots utiles", () => {
    expect(productInitials("Savon de Marseille")).toBe("SM");
    expect(productInitials("Riz parfumé 5 kg")).toBe("RP");
    expect(productInitials("Huile 2 L")).toBe("H2");
    expect(productInitials("Thé")).toBe("T");
  });
  it("ignore la ponctuation et les apostrophes", () => {
    expect(productInitials("Lait d'Afrique (1 L)")).toBe("LA");
    expect(productInitials("  écran -- télé ")).toBe("ÉT");
  });
  it("garde un repli pour un nom vide ou fait de petits mots", () => {
    expect(productInitials("")).toBe("?");
    expect(productInitials("de la")).toBe("DL");
  });
});

describe("productTone", () => {
  it("donne toujours la même teinte au même produit", () => {
    expect(productTone("Savon de Marseille")).toBe(productTone("Savon de Marseille"));
    expect([0, 1]).toContain(productTone("Huile 2 L"));
  });
});
