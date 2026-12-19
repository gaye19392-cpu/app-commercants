/**
 * Devis et factures : lignes, totaux, numéros, état (en attente, expiré, en retard,
 * accepté, annulé), texte pour WhatsApp et PDF A4 imprimé sur le téléphone (hors ligne).
 */
import { formatAmount, formatPhone } from "@/lib/format";

export type InvoiceKind = "quote" | "invoice";
export type InvoiceStatus = "open" | "done" | "cancelled";

/** productId vide : ligne libre (service, transport, pose…). */
export type InvoiceLine = { productId: string | null; label: string; qty: number; unitPrice: number };

export const MAX_LINES = 40;
/** Échéance proposée (jours après la date du document) ; null : aucune. */
export const DUE_CHOICES = [null, 7, 15, 30] as const;
export type DueChoice = (typeof DUE_CHOICES)[number];

export function parseItems(json: string | null | undefined): InvoiceLine[] {
  try {
    const raw: unknown = JSON.parse(json ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((l): l is Record<string, unknown> => typeof l === "object" && l !== null)
      .map((l) => ({
        productId: typeof l.productId === "string" && l.productId ? l.productId : null,
        label: String(l.label ?? "").slice(0, 120),
        qty: Math.max(0, Math.floor(Number(l.qty) || 0)),
        unitPrice: Math.max(0, Math.floor(Number(l.unitPrice) || 0)),
      }));
  } catch {
    return [];
  }
}

export const serializeItems = (lines: InvoiceLine[]): string =>
  JSON.stringify(lines.map((l) => ({ productId: l.productId, label: l.label.trim(), qty: l.qty, unitPrice: l.unitPrice })));

export const lineTotal = (l: InvoiceLine) => l.qty * l.unitPrice;
export const invoiceSubtotal = (lines: InvoiceLine[]) => lines.reduce((s, l) => s + lineTotal(l), 0);

export type InvoiceError = "customer_required" | "lines_required" | "line_invalid" | "discount_invalid" | "total_invalid";

/** Vérifie un document avant de l'enregistrer ; null s'il est bon. */
export function invoiceError(input: { customerName: string; lines: InvoiceLine[]; discount: number }): InvoiceError | null {
  if (!input.customerName.trim()) return "customer_required";
  if (input.lines.length === 0) return "lines_required";
  if (input.lines.length > MAX_LINES || input.lines.some((l) => !l.label.trim() || l.qty <= 0 || l.unitPrice < 0)) return "line_invalid";
  const subtotal = invoiceSubtotal(input.lines);
  if (subtotal <= 0) return "total_invalid";
  if (!Number.isInteger(input.discount) || input.discount < 0 || input.discount >= subtotal) return "discount_invalid";
  return null;
}

const PREFIX: Record<InvoiceKind, string> = { quote: "D", invoice: "F" };

/** Numéro suivant : D-2026-0001, D-2026-0002… (repart à 1 chaque année). */
export function nextNumber(kind: InvoiceKind, year: number, existing: string[]): string {
  const start = `${PREFIX[kind]}-${year}-`;
  const last = existing
    .filter((n) => n.startsWith(start))
    .map((n) => Number(n.slice(start.length)) || 0)
    .reduce((a, b) => Math.max(a, b), 0);
  return `${start}${String(last + 1).padStart(4, "0")}`;
}

export type InvoiceState = "open" | "expired" | "late" | "done" | "cancelled";

/** État affiché : un devis dépassé a expiré, une facture dépassée est en retard. */
export function invoiceState(inv: { kind: InvoiceKind; status: InvoiceStatus; dueOn: string | null }, today: string): InvoiceState {
  if (inv.status !== "open") return inv.status;
  if (inv.dueOn && inv.dueOn < today) return inv.kind === "quote" ? "expired" : "late";
  return "open";
}

// ---------------------------------------------------------------- Montant en lettres

const UNITS = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
const TENS = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante"];

function under100(n: number): string {
  if (n <= 16) return UNITS[n]!;
  if (n < 20) return `dix-${UNITS[n - 10]}`;
  if (n < 70) {
    const t = Math.floor(n / 10);
    const u = n % 10;
    return u === 0 ? TENS[t]! : u === 1 ? `${TENS[t]} et un` : `${TENS[t]}-${UNITS[u]}`;
  }
  if (n < 80) return n === 71 ? "soixante et onze" : `soixante-${under100(n - 60)}`;
  return n === 80 ? "quatre-vingts" : `quatre-vingt-${under100(n - 80)}`;
}

function under1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (h === 0) return under100(r);
  const head = h === 1 ? "cent" : `${UNITS[h]} cent${r === 0 ? "s" : ""}`;
  return r === 0 ? head : `${head} ${under100(r)}`;
}

/** 125 500 → « cent vingt-cinq mille cinq cents » (orthographe traditionnelle). */
export function amountInWords(amount: number): string {
  const n = Math.floor(Math.abs(amount));
  if (n === 0) return "zéro";
  const parts: string[] = [];
  const billions = Math.floor(n / 1_000_000_000);
  const millions = Math.floor((n % 1_000_000_000) / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1000);
  const rest = n % 1000;
  if (billions) parts.push(`${under1000(billions)} milliard${billions > 1 ? "s" : ""}`);
  if (millions) parts.push(`${under1000(millions)} million${millions > 1 ? "s" : ""}`);
  // « mille » est invariable, et « cents / quatre-vingts » perdent leur s devant lui.
  if (thousands) parts.push(thousands === 1 ? "mille" : `${under1000(thousands).replace(/(cent|vingt)s$/, "$1")} mille`);
  if (rest) parts.push(under1000(rest));
  return parts.join(" ");
}

// ---------------------------------------------------------------- Document

export type InvoiceDoc = {
  kind: InvoiceKind;
  number: string;
  issuedOn: string;
  dueOn: string | null;
  customerName: string;
  customerPhone: string | null;
  lines: InvoiceLine[];
  discount: number;
  total: number;
  note: string | null;
  state: InvoiceState;
  shopName: string;
  shopPlace: string | null;
  shopPhone: string | null;
  shopAddress?: string | null;
  shopEmail?: string | null;
  /** « NINEA … · RCCM … » */
  shopIds?: string | null;
  shopLogo?: string | null;
};

const TITLE: Record<InvoiceKind, string> = { quote: "Devis", invoice: "Facture" };

/** AAAA-MM-JJ → JJ/MM/AAAA */
export const dayLabel = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const dueLine = (d: InvoiceDoc) => (d.dueOn ? `${d.kind === "quote" ? "Valable jusqu'au" : "À payer avant le"} ${dayLabel(d.dueOn)}` : null);

/** Message prêt pour WhatsApp / SMS (le PDF peut être joint à côté). */
export function invoiceText(d: InvoiceDoc): string {
  const rows = d.lines.map((l) => `- ${l.qty} × ${l.label} : ${formatAmount(lineTotal(l))}`);
  return [
    `${d.shopName}`,
    `${TITLE[d.kind]} n° ${d.number} du ${dayLabel(d.issuedOn)}`,
    `Client : ${d.customerName}`,
    ...rows,
    ...(d.discount > 0 ? [`Remise : −${formatAmount(d.discount)}`] : []),
    `Total : ${formatAmount(d.total)}`,
    ...(dueLine(d) ? [dueLine(d)!] : []),
    ...(d.note ? [d.note] : []),
    "Merci pour votre confiance !",
  ].join("\n");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STAMP: Partial<Record<InvoiceState, [string, string]>> = {
  done: ["Accepté", "#1B7F4C"],
  cancelled: ["Annulé", "#C8372D"],
  expired: ["Expiré", "#6B746F"],
  late: ["En retard", "#C8372D"],
};

/** HTML imprimé en PDF (A4) : en-tête de la boutique, client, tableau, total en lettres. */
export function invoiceHtml(d: InvoiceDoc): string {
  const logo =
    d.shopLogo && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(d.shopLogo) ? `<img class="logo" src="${d.shopLogo}" alt="">` : "";
  const contact = [d.shopAddress, d.shopPlace].filter(Boolean).join(" · ");
  const reach = [d.shopPhone ? formatPhone(d.shopPhone) : null, d.shopEmail].filter(Boolean).join(" · ");
  const rows = d.lines
    .map(
      (l) =>
        `<tr><td>${esc(l.label)}</td><td class="c">${l.qty}</td><td class="r">${esc(formatAmount(l.unitPrice))}</td><td class="r">${esc(formatAmount(lineTotal(l)))}</td></tr>`,
    )
    .join("");
  const subtotal = invoiceSubtotal(d.lines);
  const stamp = d.kind === "invoice" && d.state === "done" ? (["Payée", "#1B7F4C"] as [string, string]) : STAMP[d.state];
  const words = `${amountInWords(d.total)} francs CFA`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 16mm 14mm; }
  body { font-family: -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #0F1613; font-size: 12px; margin: 0; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
  .shop { display: flex; gap: 12px; align-items: flex-start; }
  .logo { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; }
  h1 { font-size: 18px; margin: 0 0 4px; } .muted { color: #6B746F; line-height: 1.5; }
  .doc { text-align: right; }
  .doc h2 { font-size: 26px; margin: 0; letter-spacing: 1px; text-transform: uppercase; color: #1B7F4C; }
  .doc b { font-size: 14px; }
  .stamp { display: inline-block; margin-top: 8px; padding: 4px 12px; border: 2px solid ${stamp?.[1] ?? "transparent"}; color: ${stamp?.[1] ?? "transparent"}; border-radius: 6px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; }
  .boxes { display: flex; gap: 16px; margin: 24px 0 16px; }
  .box { flex: 1; background: #F2F4F3; border-radius: 10px; padding: 10px 12px; }
  .label { font-size: 9px; text-transform: uppercase; letter-spacing: .8px; color: #6B746F; margin-bottom: 4px; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: .6px; color: #6B746F; border-bottom: 2px solid #0F1613; padding: 8px 6px; }
  td { padding: 9px 6px; border-bottom: 1px solid #E3E8E5; vertical-align: top; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  .totals { width: 46%; margin-left: auto; margin-top: 10px; }
  .totals td { border: none; padding: 5px 6px; }
  .grand td { font-size: 16px; font-weight: bold; border-top: 2px solid #0F1613; padding-top: 9px; }
  .promo { color: #C8372D; }
  .words { margin-top: 18px; padding: 10px 12px; border-left: 3px solid #1B7F4C; background: #F2F4F3; border-radius: 0 10px 10px 0; }
  .note { margin-top: 14px; white-space: pre-wrap; }
  .sign { margin-top: 40px; display: flex; justify-content: flex-end; }
  .sign div { width: 220px; height: 80px; border: 1px dashed #B9C2BD; border-radius: 10px; padding: 8px; color: #6B746F; font-size: 10px; }
  .foot { margin-top: 28px; text-align: center; color: #6B746F; font-size: 10px; }
</style></head><body>
  <div class="top">
    <div class="shop">${logo}<div>
      <h1>${esc(d.shopName)}</h1>
      ${contact ? `<div class="muted">${esc(contact)}</div>` : ""}
      ${reach ? `<div class="muted">${esc(reach)}</div>` : ""}
      ${d.shopIds ? `<div class="muted">${esc(d.shopIds)}</div>` : ""}
    </div></div>
    <div class="doc">
      <h2>${TITLE[d.kind]}</h2>
      <div>N° <b>${esc(d.number)}</b></div>
      ${stamp ? `<div class="stamp">${esc(stamp[0])}</div>` : ""}
    </div>
  </div>
  <div class="boxes">
    <div class="box"><div class="label">Client</div><b>${esc(d.customerName)}</b>${d.customerPhone ? `<div class="muted">${esc(formatPhone(d.customerPhone))}</div>` : ""}</div>
    <div class="box"><div class="label">Date</div><b>${dayLabel(d.issuedOn)}</b>${dueLine(d) ? `<div class="muted">${esc(dueLine(d)!)}</div>` : ""}</div>
  </div>
  <table>
    <thead><tr><th>Désignation</th><th class="c">Qté</th><th class="r">Prix unitaire</th><th class="r">Montant</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <table class="totals">
    ${d.discount > 0 ? `<tr><td class="muted">Sous-total</td><td class="r">${esc(formatAmount(subtotal))}</td></tr><tr><td class="promo">Remise</td><td class="r promo">−${esc(formatAmount(d.discount))}</td></tr>` : ""}
    <tr class="grand"><td>Total</td><td class="r">${esc(formatAmount(d.total))}</td></tr>
  </table>
  <div class="words">Arrêté${d.kind === "invoice" ? "e" : ""} le présent${d.kind === "invoice" ? "e" : ""} ${d.kind === "quote" ? "devis" : "facture"} à la somme de <b>${esc(words)}</b>.</div>
  ${d.note ? `<div class="note"><div class="label">Conditions</div>${esc(d.note)}</div>` : ""}
  <div class="sign"><div>Signature et cachet</div></div>
  <div class="foot">Merci pour votre confiance !</div>
</body></html>`;
}
