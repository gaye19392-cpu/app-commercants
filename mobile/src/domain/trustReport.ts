/** Rapport de confiance en PDF (HTML imprimé sur le téléphone), à partager avec accord. */
import type { TrustScore } from "@/api/types";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function trustReportHtml(shopName: string, s: TrustScore): string {
  const date = new Date(s.computed_at);
  const day = `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}/${date.getUTCFullYear()}`;
  const rows = s.factors
    .map((f) => `<tr><td><b>${esc(f.label)}</b><br><small>${esc(f.detail)}</small></td><td class="r">${f.points} / ${f.max_points}</td></tr>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 18mm; } body { font-family: -apple-system, Roboto, Arial, sans-serif; color: #1F2421; font-size: 12px; }
  h1 { color: #1B7F4C; font-size: 20px; margin: 0 0 4px; } .score { font-size: 40px; font-weight: bold; color: #1B7F4C; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; } td { padding: 8px 0; border-bottom: 1px solid #E6E1D8; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; font-weight: bold; } .warn { background: #FDF1E1; color: #A85A06; padding: 10px; border-radius: 8px; margin-top: 16px; }
  .muted { color: #5E6660; }
</style></head><body>
  <h1>Rapport de confiance</h1>
  <div><b>${esc(shopName)}</b> <span class="muted">· calculé le ${day}</span></div>
  <p><span class="score">${s.score} / 100</span> &nbsp; Niveau : <b>${esc(s.level)}</b></p>
  <table>${rows}</table>
  ${s.verify_url ? `<p>Vérifier l'authenticité de ce rapport : <b>${esc(s.verify_url)}</b><br><span class="muted">Le lien ne fonctionne que tant que le commerçant partage son rapport.</span></p>` : ""}
  <p class="warn">${esc(s.disclaimer)}</p>
</body></html>`;
}

/** Exemple affiché en mode démonstration (aucun serveur). */
export const DEMO_TRUST_SCORE: TrustScore = {
  id: "demo",
  score: 68,
  level: "bon",
  computed_at: new Date().toISOString(),
  shared_with_consent: false,
  verify_url: null,
  disclaimer: "Ce score résume l'activité notée dans l'application. Ce n'est pas une décision de crédit.",
  factors: [
    { key: "regularity", label: "Régularité de saisie", points: 22, max_points: 30, detail: "44 jours avec des ventes notées sur 60.", tip: "Notez vos ventes chaque jour, même les petites." },
    { key: "seniority", label: "Ancienneté", points: 8, max_points: 15, detail: "95 jours depuis la première vente notée.", tip: "Ce facteur augmente tout seul avec le temps (plein à 6 mois)." },
    { key: "volume", label: "Volume d'activité", points: 19, max_points: 20, detail: "Ventes moyennes : 420 000 F par mois (3 derniers mois).", tip: "Notez toutes vos ventes, y compris celles payées par Wave ou Orange Money." },
    { key: "repayments", label: "Remboursements des clients", points: 10, max_points: 20, detail: "3 dettes soldées à temps sur 6 échues.", tip: "Fixez une échéance à chaque vente à crédit et envoyez des rappels." },
    { key: "expenses", label: "Suivi des dépenses", points: 9, max_points: 15, detail: "Dépenses notées pendant 7 semaines sur les 12 dernières.", tip: "Notez vos dépenses, en séparant le commerce et la maison." },
  ],
};
