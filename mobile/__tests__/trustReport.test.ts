import { DEMO_TRUST_SCORE, trustReportHtml } from "@/domain/trustReport";

describe("rapport de confiance PDF", () => {
  it("contient le score, chaque facteur, l'avertissement et le lien de vérification", () => {
    const html = trustReportHtml("Boutique <Moussa>", { ...DEMO_TRUST_SCORE, shared_with_consent: true, verify_url: "https://api/v/abc" });
    expect(html).toContain("Boutique &lt;Moussa&gt;");
    expect(html).toContain("68 / 100");
    for (const f of DEMO_TRUST_SCORE.factors) expect(html).toContain(`${f.points} / ${f.max_points}`);
    expect(html).toContain("pas une décision de crédit");
    expect(html).toContain("https://api/v/abc");
  });
  it("sans accord, aucun lien de vérification", () => {
    expect(trustReportHtml("B", DEMO_TRUST_SCORE)).not.toContain("Vérifier l'authenticité");
  });
  it("l'exemple de démonstration est cohérent (somme des facteurs = score)", () => {
    expect(DEMO_TRUST_SCORE.factors.reduce((s, f) => s + f.points, 0)).toBe(DEMO_TRUST_SCORE.score);
    expect(DEMO_TRUST_SCORE.factors.reduce((s, f) => s + f.max_points, 0)).toBe(100);
  });
});
