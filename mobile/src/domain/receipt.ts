/**
 * Reçu de vente : modèle, texte (WhatsApp / SMS) et HTML (PDF imprimé sur le téléphone,
 * hors ligne). Le serveur produit le même reçu en PDF (backend/app/services/receipts.py).
 */
import { formatAmount, formatPhone } from "@/lib/format";

/** originalPrice : prix normal barré quand une promotion a baissé le prix. */
export type ReceiptLine = { label: string; qty: number; unitPrice: number; originalPrice?: number | null };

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
  /** Remise accordée sur la vente (F) : total = sous-total − remise. */
  discount?: number;
  /** La remise vient (au moins en partie) de la récompense de la carte de fidélité. */
  loyaltyReward?: boolean;
  /** Carte de fidélité du client, aujourd'hui : tampons sur N et récompenses à utiliser. */
  loyalty?: { stamps: number; every: number; rewards: number; reward: number } | null;
  paid: number;
  remaining: number;
  method: "cash" | "wave" | "orange_money" | "credit" | "mixed";
  /** Vente en plusieurs moyens : chaque part (la part à crédit comprise). */
  parts?: { method: "cash" | "wave" | "orange_money" | "credit"; amount: number }[];
  customerName: string | null;
  cancelled: boolean;
};

const METHOD_NAME = { cash: "Espèces", wave: "Wave", orange_money: "OM", credit: "À crédit" } as const;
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

const hasPromo = (l: ReceiptLine): l is ReceiptLine & { originalPrice: number } => l.originalPrice != null && l.originalPrice > l.unitPrice;

/** Sous-total avant remise (articles aux prix payés). */
export const receiptSubtotal = (m: Pick<ReceiptModel, "total" | "discount">): number => m.total + (m.discount ?? 0);

/** Économies du client : promotions + remise. */
export function receiptSavings(m: Pick<ReceiptModel, "lines" | "discount">): number {
  return m.lines.reduce((sum, l) => sum + (hasPromo(l) ? (l.originalPrice - l.unitPrice) * l.qty : 0), 0) + (m.discount ?? 0);
}

export const discountLabel = (m: Pick<ReceiptModel, "loyaltyReward">) => (m.loyaltyReward ? "Remise fidélité" : "Remise");

/** « Carte fidélité : 7/10 achats » (et la récompense quand elle est gagnée). */
export function loyaltyLine(m: Pick<ReceiptModel, "loyalty">): string | null {
  const l = m.loyalty;
  if (!l) return null;
  const card = `Carte fidélité : ${l.stamps}/${l.every} achats`;
  return l.rewards > 0 ? `${card} · ${formatAmount(l.reward)} offerts au prochain achat` : card;
}

export function paymentLine(model: ReceiptModel): string {
  if (model.cancelled) return "VENTE ANNULÉE";
  if (model.remaining === 0 && model.method === "mixed") return "Payé en plusieurs moyens";
  if (model.remaining === 0) return `Payé ${METHOD_LABEL[model.method === "credit" || model.method === "mixed" ? "cash" : model.method]}`;
  return `Vente ${METHOD_LABEL.credit}`;
}

/** Texte court pour WhatsApp ou SMS. */
export function receiptText(m: ReceiptModel): string {
  const lines = receiptLines(m).map((l) => {
    const promo = hasPromo(l) ? ` (au lieu de ${formatAmount(l.originalPrice)})` : "";
    return l.qty === 1
      ? `- ${l.label} : ${formatAmount(l.unitPrice)}${promo}`
      : `- ${l.label} : ${l.qty} × ${formatAmount(l.unitPrice)}${promo} = ${formatAmount(l.qty * l.unitPrice)}`;
  });
  const discount = m.discount ?? 0;
  const savings = receiptSavings(m);
  return [
    `${m.shopName} — Reçu n° ${m.number}`,
    receiptDate(m.date),
    ...lines,
    ...(discount > 0 ? [`Sous-total : ${formatAmount(receiptSubtotal(m))}`, `${discountLabel(m)} : −${formatAmount(discount)}`] : []),
    `Total : ${formatAmount(m.total)}`,
    ...(savings > 0 && !m.cancelled ? [`Vous économisez ${formatAmount(savings)}`] : []),
    ...(m.method === "mixed" ? (m.parts ?? []).map((p) => `${METHOD_NAME[p.method]} : ${formatAmount(p.amount)}`) : []),
    ...(m.remaining > 0 ? [`Déjà payé : ${formatAmount(m.paid)}`, `Reste à payer : ${formatAmount(m.remaining)}`] : []),
    paymentLine(m),
    ...(loyaltyLine(m) && !m.cancelled ? [loyaltyLine(m)!] : []),
    "Merci pour votre confiance !",
  ].join("\n");
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/**
 * HTML imprimé en PDF (format ticket A6), même allure que l'écran : montant en grand,
 * statut en pastille, lignes de découpe pointillées, encadré « Payé avec ».
 */
export function receiptHtml(m: ReceiptModel): string {
  const rows = receiptLines(m)
    .map(
      (l) =>
        `<tr><td>${esc(l.label)}<br><small>${l.qty} × ${hasPromo(l) ? `<s>${esc(formatAmount(l.originalPrice))}</s> <b class="promo">${esc(formatAmount(l.unitPrice))}</b>` : esc(formatAmount(l.unitPrice))}</small></td><td class="r">${esc(formatAmount(l.qty * l.unitPrice))}</td></tr>`,
    )
    .join("");
  const discount = m.discount ?? 0;
  const savings = receiptSavings(m);
  const before =
    discount > 0
      ? `<tr><td class="muted">Sous-total</td><td class="r">${esc(formatAmount(receiptSubtotal(m)))}</td></tr><tr><td class="promo">${discountLabel(m)}</td><td class="r promo">−${esc(formatAmount(discount))}</td></tr>`
      : "";
  const extra =
    m.remaining > 0
      ? `<tr><td class="muted">Déjà payé</td><td class="r">${esc(formatAmount(m.paid))}</td></tr><tr class="strong"><td>Reste à payer</td><td class="r">${esc(formatAmount(m.remaining))}</td></tr>`
      : "";
  const status = m.cancelled ? "cancelled" : m.remaining > 0 ? "credit" : "paid";
  const pill = { paid: "background:#E5F4EB;color:#1B7F4C", credit: "background:#0F1613;color:#FFFFFF", cancelled: "background:#FDECEA;color:#C8372D" }[status];
  const logo = m.shopLogo && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(m.shopLogo)
    ? `<img class="logo" src="${m.shopLogo}" alt="">`
    : "";
  const contact = [m.shopPlace, m.shopPhone ? formatPhone(m.shopPhone) : null].filter(Boolean).join(" · ");
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A6; margin: 8mm; }
  body { font-family: -apple-system, Roboto, Helvetica, Arial, sans-serif; color: #0F1613; font-size: 12px; margin: 0; }
  .ticket { border: 1px solid #E3E8E5; border-radius: 14px; padding: 14px 14px 10px; }
  .head { text-align: center; }
  .logo { width: 44px; height: 44px; border-radius: 22px; object-fit: cover; margin-bottom: 4px; }
  h1 { font-size: 15px; margin: 2px 0; letter-spacing: .5px; } .muted { color: #6B746F; } small { color: #6B746F; }
  .amount { font-size: 26px; font-weight: bold; margin: 8px 0 4px; letter-spacing: -.5px; ${m.cancelled ? "text-decoration: line-through;" : ""} }
  .pill { display: inline-block; padding: 3px 10px; border-radius: 99px; font-weight: bold; font-size: 11px; ${pill} }
  .cut { border-top: 2px dashed #E3E8E5; margin: 12px -14px; }
  .grid { display: flex; justify-content: space-between; } .label { font-size: 9px; text-transform: uppercase; letter-spacing: .6px; color: #6B746F; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; } td { padding: 4px 0; vertical-align: top; }
  .r { text-align: right; white-space: nowrap; } .strong td { font-weight: bold; font-size: 14px; }
  .method { background: #EDF0EE; border-radius: 10px; padding: 8px 10px; margin-top: 8px; }
  .thanks { text-align: center; color: #6B746F; margin: 10px 0 0; }
  .promo { color: #C8372D; } s { color: #6B746F; }
  .loyalty { text-align: center; background: #FDECEA; color: #C8372D; border-radius: 10px; padding: 6px 8px; margin: 8px 0 0; font-weight: bold; }
  .saved { text-align: center; color: #C8372D; font-weight: bold; margin: 8px 0 0; }
</style></head><body><div class="ticket">
  <div class="head">
    ${logo}
    <h1>${esc(m.shopName.toUpperCase())}</h1>
    ${m.shopAddress ? `<div class="muted">${esc(m.shopAddress)}</div>` : ""}
    ${contact ? `<div class="muted">${esc(contact)}</div>` : ""}
    ${m.shopIds ? `<div class="muted">${esc(m.shopIds)}</div>` : ""}
    <div class="amount">${esc(formatAmount(m.total))}</div>
    <span class="pill">${esc(paymentLine(m))}</span>
  </div>
  <div class="cut"></div>
  <div class="grid">
    <div><div class="label">Reçu n°</div><b>${esc(m.number)}</b></div>
    <div style="text-align:right"><div class="label">Date et heure</div><b>${esc(receiptDate(m.date))}</b></div>
  </div>
  ${m.customerName ? `<div style="margin-top:6px"><div class="label">Client</div><b>${esc(m.customerName)}</b></div>` : ""}
  <div class="label" style="margin-top:10px">Articles</div>
  <table>${rows}</table>
  <div class="cut"></div>
  <table>${before}<tr class="strong"><td>Total</td><td class="r">${esc(formatAmount(m.total))}</td></tr>${extra}</table>
  ${savings > 0 && !m.cancelled ? `<p class="saved">Vous économisez ${esc(formatAmount(savings))}</p>` : ""}
  <div class="method"><div class="label">Payé avec</div>${
    m.method === "mixed"
      ? `<table>${(m.parts ?? []).map((p) => `<tr><td>${esc(METHOD_NAME[p.method])}</td><td class="r"><b>${esc(formatAmount(p.amount))}</b></td></tr>`).join("")}</table>`
      : `<b>${esc(METHOD_NAME[m.method])}</b>`
  }</div>
  ${loyaltyLine(m) && !m.cancelled ? `<p class="loyalty">${esc(loyaltyLine(m)!)}</p>` : ""}
  <p class="thanks">Merci pour votre confiance !</p>
</div></body></html>`;
}
