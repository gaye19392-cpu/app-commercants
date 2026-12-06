/**
 * Reçu de vente : modèle, texte (WhatsApp / SMS) et HTML (PDF imprimé sur le téléphone,
 * hors ligne). Le serveur produit le même reçu en PDF (backend/app/services/receipts.py).
 */
import { formatAmount, formatPhone } from "@/lib/format";

export type ReceiptLine = { label: string; qty: number; unitPrice: number };

export type ReceiptModel = {
  shopName: string;
  shopPlace: string | null;
  shopPhone: string | null;
  /** Profil de la boutique (facultatif) : adresse, NINEA/RCCM, logo en data URI. */
  shopAddress?: string | null;
  shopIds?: string | null;
  shopLogo?: string | null;
  number: string;
  date: string; // ISO
  lines: ReceiptLine[];
  total: number;
  paid: number;
  remaining: number;
  method: "cash" | "wave" | "orange_money" | "credit";
  customerName: string | null;
  cancelled: boolean;
};

const METHOD_LABEL = { cash: "en espèces", wave: "par Wave", orange_money: "par Orange Money", credit: "à crédit" } as const;

export function formatReceiptNumber(n: number): string {
  return String(n).padStart(4, "0");
}

export function receiptDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Une vente au montant libre devient une ligne « Vente ». */
export function receiptLines(model: Pick<ReceiptModel, "lines" | "total">): ReceiptLine[] {
  return model.lines.length > 0 ? model.lines : [{ label: "Vente", qty: 1, unitPrice: model.total }];
}

export function paymentLine(model: ReceiptModel): string {
  if (model.cancelled) return "VENTE ANNULÉE";
  if (model.remaining === 0) return `Payé ${METHOD_LABEL[model.method === "credit" ? "cash" : model.method]}`;
  return `Vente ${METHOD_LABEL.credit}`;
}

/** Texte court pour WhatsApp ou SMS. */
export function receiptText(m: ReceiptModel): string {
  const lines = receiptLines(m).map((l) =>
    l.qty === 1 ? `- ${l.label} : ${formatAmount(l.unitPrice)}` : `- ${l.label} : ${l.qty} × ${formatAmount(l.unitPrice)} = ${formatAmount(l.qty * l.unitPrice)}`,
  );
  return [
    `${m.shopName} — Reçu n° ${m.number}`,
    receiptDate(m.date),
    ...lines,
    `Total : ${formatAmount(m.total)}`,
    ...(m.remaining > 0 ? [`Déjà payé : ${formatAmount(m.paid)}`, `Reste à payer : ${formatAmount(m.remaining)}`] : []),
    paymentLine(m),
    "Merci pour votre confiance !",
  ].join("\n");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** HTML sobre et lisible, imprimé en PDF (format ticket A6). */
export function receiptHtml(m: ReceiptModel): string {
  const rows = receiptLines(m)
    .map(
      (l) =>
        `<tr><td>${esc(l.label)}<br><small>${l.qty} × ${esc(formatAmount(l.unitPrice))}</small></td><td class="r">${esc(formatAmount(l.qty * l.unitPrice))}</td></tr>`,
    )
    .join("");
  const extra =
    m.remaining > 0
      ? `<tr><td>Déjà payé</td><td class="r">${esc(formatAmount(m.paid))}</td></tr><tr><td><b>Reste à payer</b></td><td class="r"><b>${esc(formatAmount(m.remaining))}</b></td></tr>`
      : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A6; margin: 10mm; }
  body { font-family: -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #1F2421; font-size: 12px; }
  h1 { font-size: 16px; margin: 0; letter-spacing: .5px; } .muted { color: #5E6660; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; } td { padding: 4px 0; border-bottom: 1px solid #E6E1D8; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; } .total td { border: 0; font-size: 14px; font-weight: bold; color: #1B7F4C; }
  .status { margin-top: 8px; color: ${m.cancelled ? "#C8372D" : "#1B7F4C"}; font-weight: bold; }
</style></head><body>
  ${m.shopLogo && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(m.shopLogo) ? `<img src="${m.shopLogo}" alt="" style="width:40px;height:40px;border-radius:6px;object-fit:cover;margin-bottom:4px">` : ""}
  <h1>${esc(m.shopName.toUpperCase())}</h1>
  ${m.shopAddress ? `<div class="muted">${esc(m.shopAddress)}</div>` : ""}
  ${m.shopPlace ? `<div class="muted">${esc(m.shopPlace)}</div>` : ""}
  ${m.shopPhone ? `<div class="muted">${esc(formatPhone(m.shopPhone))}</div>` : ""}
  ${m.shopIds ? `<div class="muted">${esc(m.shopIds)}</div>` : ""}
  <p><b>Reçu n° ${esc(m.number)}</b> <span class="muted">· ${esc(receiptDate(m.date))}</span>${m.customerName ? `<br>Client : ${esc(m.customerName)}` : ""}</p>
  <table>${rows}<tr class="total"><td>Total</td><td class="r">${esc(formatAmount(m.total))}</td></tr>${extra}</table>
  <div class="status">✓ ${esc(paymentLine(m))}</div>
  <p class="muted">Merci pour votre confiance !</p>
</body></html>`;
}
