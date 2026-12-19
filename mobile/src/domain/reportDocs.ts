/**
 * Rapports imprimables (HTML → PDF avec expo-print) et classeur Excel, à partir des données
 * d'une période. Six rapports : bilan, ventes, dépenses, dettes, caisse, stock.
 */
import type { ReportData } from "@/data/accounting";
import { CATEGORY_LABELS, METHOD_LABELS, saleMethodLabel } from "@/data/accounting";
import { formatAmount, formatPhone } from "@/lib/format";
import type { Sheet } from "@/lib/xlsx";

import { dateTime, shortDate } from "./accounting";
import { KIND_LABELS, movementValue, REASON_LABELS } from "./stockMovements";

export type ReportType = "summary" | "sales" | "expenses" | "debts" | "cash" | "stock";
export const REPORT_TYPES: ReportType[] = ["summary", "sales", "expenses", "debts", "cash", "stock"];

export const REPORT_TITLES: Record<ReportType, string> = {
  summary: "Bilan",
  sales: "Rapport des ventes",
  expenses: "Rapport des dépenses",
  debts: "Rapport des dettes clients",
  cash: "Journal de caisse",
  stock: "État du stock",
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const F = (n: number) => esc(formatAmount(n));
const STATUS = { open: "En cours", partial: "Partiel", paid: "Payé", late: "En retard" } as const;

type Col = { label: string; right?: boolean };
function table(cols: Col[], rows: string[][], total?: string[], empty = "Rien sur cette période."): string {
  if (rows.length === 0) return `<p class="empty">${esc(empty)}</p>`;
  const th = cols.map((c) => `<th${c.right ? ' class="r"' : ""}>${esc(c.label)}</th>`).join("");
  const td = (r: string[]) => r.map((v, i) => `<td${cols[i]?.right ? ' class="r"' : ""}>${v}</td>`).join("");
  return `<table><thead><tr>${th}</tr></thead><tbody>${rows.map((r) => `<tr>${td(r)}</tr>`).join("")}</tbody>${
    total ? `<tfoot><tr>${td(total)}</tr></tfoot>` : ""
  }</table>`;
}

function kpis(items: { label: string; value: string; tone?: "good" | "bad" }[]): string {
  return `<div class="kpis">${items
    .map((k) => `<div class="kpi"><div class="kl">${esc(k.label)}</div><div class="kv ${k.tone ?? ""}">${k.value}</div></div>`)
    .join("")}</div>`;
}

const h2 = (s: string) => `<h2>${esc(s)}</h2>`;
const note = (s: string) => `<p class="note">${esc(s)}</p>`;

function summaryBody(d: ReportData): string {
  const i = d.income;
  const good = i.result >= 0;
  const methodRows = (["cash", "wave", "orange_money", "credit"] as const)
    .filter((m) => i.byMethod[m] > 0)
    .map((m) => [esc(METHOD_LABELS[m]), F(i.byMethod[m])]);
  const statement = [
    ["<b>Ventes (chiffre d'affaires)</b>", `<b>${F(i.revenue)}</b>`],
    ...i.expenses.map((e) => [`<span class="ind">${esc(CATEGORY_LABELS[e.category] ?? e.category)}</span>`, F(-e.amount)]),
    ["<b>Total des dépenses du commerce</b>", `<b>${F(-i.totalExpenses)}</b>`],
  ];
  const cash = (["cash", "wave", "orange_money"] as const).map((m) => {
    const t = d.journal.totals[m];
    return [esc(METHOD_LABELS[m]), F(t.in), F(t.out), `<b>${F(t.net)}</b>`];
  });
  return [
    kpis([
      { label: "Ventes", value: F(i.revenue) },
      { label: "Dépenses du commerce", value: F(i.totalExpenses) },
      { label: good ? "Bénéfice" : "Perte", value: F(i.result), tone: good ? "good" : "bad" },
    ]),
    h2("Compte de résultat"),
    table([{ label: "Poste" }, { label: "Montant", right: true }], statement, [`<b>${good ? "Bénéfice" : "Perte"} de la période</b>`, `<b>${F(i.result)}</b>`]),
    i.margin.cost > 0
      ? note(`Marge sur les produits vendus (prix de vente − prix d'achat) : ${formatAmount(i.margin.margin)} sur ${formatAmount(i.margin.revenue)} de ventes par produit.`)
      : "",
    i.discounts.total > 0
      ? note(
          `Remises accordées aux clients : ${formatAmount(i.discounts.total)} (promotions ${formatAmount(i.discounts.promos)}, remises sur les ventes ${formatAmount(i.discounts.discounts)}). Les ventes sont comptées au prix payé.`,
        )
      : "",
    i.personal > 0 ? note(`Argent pris pour la maison (non compté dans le bénéfice) : ${formatAmount(i.personal)}.`) : "",
    h2("Ventes par moyen de paiement"),
    table([{ label: "Moyen" }, { label: "Montant", right: true }], methodRows, ["<b>Total</b>", `<b>${F(i.revenue)}</b>`]),
    h2("Mouvements d'argent"),
    table(
      [{ label: "Caisse" }, { label: "Entrées", right: true }, { label: "Sorties", right: true }, { label: "Solde", right: true }],
      cash,
    ),
    h2("Situation à ce jour"),
    table(
      [{ label: "" }, { label: "Montant", right: true }],
      [
        ["Dettes clients à encaisser", F(d.debts.totalOutstanding)],
        ["dont en retard", F(d.debts.lateTotal)],
        ["Stock au prix d'achat", F(d.stock.costValue)],
        ["Stock au prix de vente", F(d.stock.sellValue)],
        ["Pertes de marchandise sur la période (prix d'achat)", F(d.losses.value)],
      ],
    ),
  ].join("");
}

function salesBody(d: ReportData): string {
  const i = d.income;
  const rows = d.sales.map((s) => [esc(dateTime(s.at)), esc(s.items ?? "Vente"), esc(s.customer ?? ""), esc(saleMethodLabel(s)), F(s.total)]);
  return [
    kpis([
      { label: "Total des ventes", value: F(i.revenue) },
      { label: "Nombre de ventes", value: String(i.salesCount) },
      { label: "Panier moyen", value: F(i.salesCount ? Math.round(i.revenue / i.salesCount) : 0) },
    ]),
    h2("Par moyen de paiement"),
    table(
      [{ label: "Moyen" }, { label: "Montant", right: true }],
      (["cash", "wave", "orange_money", "credit"] as const).filter((m) => i.byMethod[m] > 0).map((m) => [esc(METHOD_LABELS[m]), F(i.byMethod[m])]),
    ),
    d.topProducts.length
      ? h2("Produits les plus vendus") +
        table([{ label: "Produit" }, { label: "Quantité", right: true }, { label: "Montant", right: true }], d.topProducts.map((p) => [esc(p.label), String(p.qty), F(p.amount)]))
      : "",
    h2("Détail des ventes"),
    table(
      [{ label: "Date" }, { label: "Articles" }, { label: "Client" }, { label: "Paiement" }, { label: "Montant", right: true }],
      rows,
      ["<b>Total</b>", "", "", "", `<b>${F(i.revenue)}</b>`],
    ),
  ].join("");
}

function expensesBody(d: ReportData): string {
  const i = d.income;
  const rows = d.expenses.map((e) => [
    esc(dateTime(e.at)),
    esc(e.wallet === "personal" ? "Maison" : CATEGORY_LABELS[e.category] ?? e.category),
    esc(e.note ?? ""),
    esc(METHOD_LABELS[e.method ?? "cash"]),
    F(e.amount),
  ]);
  const all = d.expenses.reduce((a, e) => a + e.amount, 0);
  return [
    kpis([
      { label: "Dépenses du commerce", value: F(i.totalExpenses) },
      { label: "Argent de la maison", value: F(i.personal) },
      { label: "Total", value: F(all) },
    ]),
    h2("Par catégorie (commerce)"),
    table(
      [{ label: "Catégorie" }, { label: "Montant", right: true }, { label: "Part", right: true }],
      i.expenses.map((e) => [esc(CATEGORY_LABELS[e.category] ?? e.category), F(e.amount), `${Math.round((e.amount / Math.max(1, i.totalExpenses)) * 100)} %`]),
      ["<b>Total</b>", `<b>${F(i.totalExpenses)}</b>`, ""],
    ),
    h2("Détail des dépenses"),
    table(
      [{ label: "Date" }, { label: "Catégorie" }, { label: "Note" }, { label: "Payé avec" }, { label: "Montant", right: true }],
      rows,
      ["<b>Total</b>", "", "", "", `<b>${F(all)}</b>`],
    ),
  ].join("");
}

function debtsBody(d: ReportData): string {
  const s = d.debts;
  const rows = s.outstanding.map((x) => [
    esc(x.customer),
    esc(x.phone ? formatPhone(x.phone) : ""),
    esc(shortDate(x.createdAt)),
    esc(x.dueDate ? shortDate(`${x.dueDate}T00:00:00.000Z`) : "—"),
    `<span class="${x.status === "late" ? "bad" : ""}">${esc(STATUS[x.status])}</span>`,
    F(x.initial),
    `<b>${F(x.remaining)}</b>`,
  ]);
  const payments = d.payments.map((p) => [esc(dateTime(p.at)), esc(p.customer), esc(METHOD_LABELS[p.method]), F(p.amount)]);
  return [
    kpis([
      { label: "Reste à encaisser", value: F(s.totalOutstanding) },
      { label: "En retard", value: F(s.lateTotal), tone: s.lateTotal > 0 ? "bad" : undefined },
      { label: "Encaissé sur la période", value: F(s.collected), tone: "good" },
    ]),
    note(`Crédits accordés sur la période : ${s.grantedCount} pour ${formatAmount(s.grantedTotal)}.`),
    h2("Dettes en cours (à ce jour)"),
    table(
      [{ label: "Client" }, { label: "Téléphone" }, { label: "Date" }, { label: "Échéance" }, { label: "Statut" }, { label: "Montant", right: true }, { label: "Reste", right: true }],
      rows,
      ["<b>Total</b>", "", "", "", "", "", `<b>${F(s.totalOutstanding)}</b>`],
      "Aucune dette en cours.",
    ),
    h2("Remboursements reçus sur la période"),
    table([{ label: "Date" }, { label: "Client" }, { label: "Moyen" }, { label: "Montant", right: true }], payments, ["<b>Total</b>", "", "", `<b>${F(s.collected)}</b>`]),
  ].join("");
}

function cashBody(d: ReportData): string {
  const t = d.journal.totals;
  const tin = t.cash.in + t.wave.in + t.orange_money.in;
  const tout = t.cash.out + t.wave.out + t.orange_money.out;
  const rows = d.journal.entries.map((e) => [
    esc(dateTime(e.at)),
    esc(e.label),
    esc(METHOD_LABELS[e.method]),
    e.amountIn ? F(e.amountIn) : "",
    e.amountOut ? F(e.amountOut) : "",
  ]);
  return [
    kpis([
      { label: "Entrées", value: F(tin), tone: "good" },
      { label: "Sorties", value: F(tout), tone: "bad" },
      { label: "Solde de la période", value: F(tin - tout) },
    ]),
    h2("Par caisse"),
    table(
      [{ label: "Caisse" }, { label: "Entrées", right: true }, { label: "Sorties", right: true }, { label: "Solde", right: true }],
      (["cash", "wave", "orange_money"] as const).map((m) => [esc(METHOD_LABELS[m]), F(t[m].in), F(t[m].out), `<b>${F(t[m].net)}</b>`]),
    ),
    note("Les ventes à crédit entrent en caisse le jour où le client rembourse."),
    h2("Toutes les opérations"),
    table(
      [{ label: "Date" }, { label: "Opération" }, { label: "Caisse" }, { label: "Entrée", right: true }, { label: "Sortie", right: true }],
      rows,
      ["<b>Total</b>", "", "", `<b>${F(tin)}</b>`, `<b>${F(tout)}</b>`],
    ),
  ].join("");
}

function stockBody(d: ReportData): string {
  const s = d.stock;
  return [
    kpis([
      { label: "Valeur au prix d'achat", value: F(s.costValue) },
      { label: "Valeur au prix de vente", value: F(s.sellValue) },
      { label: "Bénéfice possible", value: F(s.potentialMargin), tone: "good" },
    ]),
    s.missingCost ? note(`${s.missingCost} produit(s) sans prix d'achat : leur valeur d'achat compte pour 0.`) : "",
    h2("Marchandise en boutique (à ce jour)"),
    table(
      [{ label: "Produit" }, { label: "Quantité", right: true }, { label: "Prix d'achat", right: true }, { label: "Prix de vente", right: true }, { label: "Valeur (achat)", right: true }],
      s.items.map((i) => [esc(i.name), `${i.qty}${i.unit ? ` ${esc(i.unit)}` : ""}`, F(i.buyPrice), F(i.sellPrice), F(i.costValue)]),
      ["<b>Total</b>", "", "", "", `<b>${F(s.costValue)}</b>`],
      "Aucun produit en stock.",
    ),
    h2("Pertes de la période"),
    table(
      [{ label: "Motif" }, { label: "Quantité", right: true }, { label: "Valeur (achat)", right: true }],
      d.losses.byReason.map((r) => [esc(REASON_LABELS[r.reason]), String(r.qty), F(r.value)]),
      ["<b>Total</b>", `<b>${d.losses.qty}</b>`, `<b>${F(d.losses.value)}</b>`],
      "Aucune perte sur la période.",
    ),
    d.losses.qty ? note("Les pertes sont déjà comptées dans les achats de marchandise : elles ne sont pas retirées une deuxième fois du bénéfice.") : "",
    h2("Mouvements de stock de la période"),
    table(
      [{ label: "Date" }, { label: "Produit" }, { label: "Type" }, { label: "Quantité", right: true }, { label: "Valeur (achat)", right: true }],
      d.movements.map((m) => [
        esc(dateTime(m.movedAt)),
        esc(m.product ?? "—"),
        esc([m.kind === "loss" && m.reason ? REASON_LABELS[m.reason] : KIND_LABELS[m.kind], m.note].filter(Boolean).join(" · ")),
        m.qtyDelta > 0 ? `+${m.qtyDelta}` : String(m.qtyDelta),
        m.unitCost ? F(movementValue(m)) : "",
      ]),
      undefined,
      "Aucun mouvement sur la période.",
    ),
  ].join("");
}

const BODIES: Record<ReportType, (d: ReportData) => string> = {
  summary: summaryBody,
  sales: salesBody,
  expenses: expensesBody,
  debts: debtsBody,
  cash: cashBody,
  stock: stockBody,
};

/** Document A4 complet, prêt pour l'impression ou le PDF. */
export function reportHtml(type: ReportType, d: ReportData, periodLabel: string, now = new Date()): string {
  const h = d.header;
  const contact = [h.address, h.place, h.phone ? formatPhone(h.phone) : null, h.email]
    .filter(Boolean)
    .map((x) => esc(x!))
    .join(" · ");
  const ids = [h.ninea ? `NINEA ${h.ninea}` : null, h.rccm ? `RCCM ${h.rccm}` : null].filter(Boolean).map((x) => esc(x!)).join(" · ");
  const logo = h.logo && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(h.logo) ? `<img class="logo" src="${h.logo}" alt="">` : "";
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: #17201B; font-size: 11px; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #1B7F4C; padding-bottom: 10px; }
  .who { display: flex; align-items: center; gap: 10px; }
  .logo { width: 46px; height: 46px; border-radius: 8px; object-fit: cover; }
  .shop { font-size: 18px; font-weight: 800; letter-spacing: .3px; }
  .muted { color: #66706A; }
  .title { text-align: right; }
  .title b { display: block; font-size: 16px; color: #1B7F4C; }
  .kpis { display: flex; gap: 8px; margin: 14px 0 4px; }
  .kpi { flex: 1; background: #F3F6F4; border-radius: 8px; padding: 10px 12px; }
  .kl { color: #66706A; font-size: 10px; text-transform: uppercase; letter-spacing: .4px; }
  .kv { font-size: 17px; font-weight: 800; margin-top: 3px; white-space: nowrap; }
  .good { color: #1B7F4C; } .bad { color: #C8372D; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .6px; color: #1B7F4C; margin: 18px 0 6px; }
  table { width: 100%; border-collapse: collapse; page-break-inside: auto; }
  tr { page-break-inside: avoid; }
  th { text-align: left; font-size: 10px; color: #66706A; text-transform: uppercase; letter-spacing: .3px; border-bottom: 1.5px solid #17201B; padding: 5px 6px; }
  td { padding: 5px 6px; border-bottom: 1px solid #E5EAE7; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #FAFBFA; }
  tfoot td { border-top: 1.5px solid #17201B; border-bottom: 0; padding-top: 7px; }
  .r { text-align: right; white-space: nowrap; }
  .note { color: #66706A; margin: 6px 0 0; }
  .ind { padding-left: 14px; display: inline-block; }
  .empty { color: #66706A; font-style: italic; }
  footer { margin-top: 22px; padding-top: 8px; border-top: 1px solid #E5EAE7; color: #66706A; font-size: 9px; display: flex; justify-content: space-between; }
</style></head><body>
  <header>
    <div class="who">${logo}<div><div class="shop">${esc(h.name)}</div>${contact ? `<div class="muted">${contact}</div>` : ""}${ids ? `<div class="muted">${ids}</div>` : ""}</div></div>
    <div class="title"><b>${esc(REPORT_TITLES[type])}</b><span class="muted">${esc(periodLabel)}</span></div>
  </header>
  ${BODIES[type](d)}
  <footer><span>Édité le ${esc(dateTime(now.toISOString()))} avec Mon Commerce</span><span>Montants en francs CFA</span></footer>
</body></html>`;
}

// ---------------------------------------------------------------- Excel

/** Classeur complet de la période : une feuille par rapport. */
export function reportSheets(d: ReportData, periodLabel: string): Sheet[] {
  const title = (name: string) => [`${d.header.name} — ${name}`, periodLabel];
  const i = d.income;
  const t = d.journal.totals;
  const sumAll = d.expenses.reduce((a, e) => a + e.amount, 0);
  const tin = t.cash.in + t.wave.in + t.orange_money.in;
  const tout = t.cash.out + t.wave.out + t.orange_money.out;
  return [
    {
      name: "Bilan",
      title: title("Bilan"),
      columns: [{ header: "Poste", width: 40 }, { header: "Montant (F CFA)", width: 18, amount: true }],
      rows: [
        ["Ventes (chiffre d'affaires)", i.revenue],
        ...(["cash", "wave", "orange_money", "credit"] as const).map((m): [string, number] => [`   dont ${METHOD_LABELS[m]}`, i.byMethod[m]]),
        ...i.expenses.map((e): [string, number] => [`Dépense : ${CATEGORY_LABELS[e.category] ?? e.category}`, -e.amount]),
        ["Total des dépenses du commerce", -i.totalExpenses],
        [i.result >= 0 ? "Bénéfice" : "Perte", i.result],
        [null, null],
        ["Argent pris pour la maison", i.personal],
        ["Marge sur produits vendus", i.margin.margin],
        ["Remises accordées (promotions et remises, déjà déduites des ventes)", i.discounts.total],
        ["Dettes clients à encaisser (à ce jour)", d.debts.totalOutstanding],
        ["Stock au prix d'achat (à ce jour)", d.stock.costValue],
        ["Stock au prix de vente (à ce jour)", d.stock.sellValue],
        ["Pertes de marchandise (prix d'achat, déjà dans les achats)", d.losses.value],
      ],
    },
    {
      name: "Ventes",
      title: title("Ventes"),
      columns: [
        { header: "Date", width: 17 },
        { header: "Articles", width: 36 },
        { header: "Client", width: 20 },
        { header: "Paiement", width: 14 },
        { header: "Montant", width: 14, amount: true },
      ],
      rows: d.sales.map((s) => [dateTime(s.at), s.items ?? "Vente", s.customer, saleMethodLabel(s), s.total]),
      total: ["Total", null, null, null, i.revenue],
    },
    {
      name: "Dépenses",
      title: title("Dépenses"),
      columns: [
        { header: "Date", width: 17 },
        { header: "Catégorie", width: 24 },
        { header: "Pour", width: 12 },
        { header: "Note", width: 30 },
        { header: "Payé avec", width: 14 },
        { header: "Montant", width: 14, amount: true },
      ],
      rows: d.expenses.map((e) => [
        dateTime(e.at),
        CATEGORY_LABELS[e.category] ?? e.category,
        e.wallet === "personal" ? "Maison" : "Commerce",
        e.note,
        METHOD_LABELS[e.method ?? "cash"],
        e.amount,
      ]),
      total: ["Total", null, null, null, null, sumAll],
    },
    {
      name: "Dettes",
      title: title("Dettes clients en cours"),
      columns: [
        { header: "Client", width: 22 },
        { header: "Téléphone", width: 16 },
        { header: "Date", width: 12 },
        { header: "Échéance", width: 12 },
        { header: "Statut", width: 12 },
        { header: "Montant", width: 14, amount: true },
        { header: "Reste", width: 14, amount: true },
      ],
      rows: d.debts.outstanding.map((x) => [
        x.customer,
        x.phone,
        shortDate(x.createdAt),
        x.dueDate ? shortDate(`${x.dueDate}T00:00:00.000Z`) : null,
        STATUS[x.status],
        x.initial,
        x.remaining,
      ]),
      total: ["Total", null, null, null, null, null, d.debts.totalOutstanding],
    },
    {
      name: "Caisse",
      title: title("Journal de caisse"),
      columns: [
        { header: "Date", width: 17 },
        { header: "Opération", width: 38 },
        { header: "Caisse", width: 14 },
        { header: "Entrée", width: 14, amount: true },
        { header: "Sortie", width: 14, amount: true },
      ],
      rows: d.journal.entries.map((e) => [dateTime(e.at), e.label, METHOD_LABELS[e.method], e.amountIn || null, e.amountOut || null]),
      total: ["Total", null, null, tin, tout],
    },
    {
      name: "Stock",
      title: title("État du stock (à ce jour)"),
      columns: [
        { header: "Produit", width: 30 },
        { header: "Quantité", width: 10, amount: true },
        { header: "Unité", width: 10 },
        { header: "Prix d'achat", width: 14, amount: true },
        { header: "Prix de vente", width: 14, amount: true },
        { header: "Valeur (achat)", width: 15, amount: true },
        { header: "Valeur (vente)", width: 15, amount: true },
      ],
      rows: d.stock.items.map((s) => [s.name, s.qty, s.unit, s.buyPrice, s.sellPrice, s.costValue, s.sellValue]),
      total: ["Total", null, null, null, null, d.stock.costValue, d.stock.sellValue],
    },
    {
      name: "Mouvements de stock",
      title: title("Pertes, inventaires et réassorts"),
      columns: [
        { header: "Date", width: 17 },
        { header: "Produit", width: 30 },
        { header: "Type", width: 14 },
        { header: "Motif", width: 20 },
        { header: "Quantité", width: 10, amount: true },
        { header: "Stock avant", width: 12, amount: true },
        { header: "Prix d'achat", width: 13, amount: true },
        { header: "Valeur (achat)", width: 15, amount: true },
        { header: "Détail", width: 30 },
      ],
      rows: d.movements.map((m) => [
        dateTime(m.movedAt),
        m.product,
        KIND_LABELS[m.kind],
        m.reason ? REASON_LABELS[m.reason] : null,
        m.qtyDelta,
        m.qtyBefore,
        m.unitCost,
        movementValue(m),
        m.note,
      ]),
      total: ["Pertes de la période", null, null, null, -d.losses.qty, null, null, -d.losses.value, null],
    },
  ];
}
