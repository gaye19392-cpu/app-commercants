/** Documents des rapports : HTML imprimable et classeur Excel. */
import { strFromU8, unzipSync } from "fflate";

import type { ReportData } from "@/data/accounting";
import { cashJournal, debtSummary, incomeStatement, stockValuation, type ExpenseRow, type SaleRow } from "@/domain/accounting";
import { REPORT_TYPES, reportHtml, reportSheets } from "@/domain/reportDocs";
import { lossSummary } from "@/domain/stockMovements";
import { fileSlug } from "@/lib/reportExport";
import { buildXlsx, columnName, sheetName } from "@/lib/xlsx";

jest.mock("@/db/client", () => ({ db: {} }));
jest.mock("expo-print", () => ({}));
jest.mock("expo-sharing", () => ({}));
jest.mock("expo-file-system", () => ({}));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const range = { start: "2026-12-01T00:00:00.000Z", end: "2027-01-01T00:00:00.000Z" };
const sales: SaleRow[] = [
  { id: "s1", at: "2026-12-02T09:15:00.000Z", total: 5000, method: "cash", customer: null, items: "2 × Riz" },
  { id: "s2", at: "2026-12-03T10:00:00.000Z", total: 4000, method: "credit", customer: "Awa <Diop>", items: null },
];
const expenses: ExpenseRow[] = [{ id: "e1", at: "2026-12-02T08:00:00.000Z", amount: 1000, category: "transport", wallet: "business", note: "Taxi" }];
const payments = [{ id: "p1", at: "2026-12-04T08:00:00.000Z", amount: 1500, method: "wave" as const, customer: "Awa <Diop>" }];

const movements: ReportData["movements"] = [
  { id: "m1", productId: "r", product: "Riz", unit: "sac", kind: "loss", reason: "expired", qtyDelta: -1, qtyBefore: 9, unitCost: 2000, movedAt: "2026-12-05T09:00:00.000Z", note: "Charançons" },
  { id: "m2", productId: "r", product: "Riz", unit: "sac", kind: "count", reason: null, qtyDelta: 0, qtyBefore: 8, unitCost: 2000, movedAt: "2026-12-06T09:00:00.000Z", note: null },
];

const data: ReportData = {
  header: { name: "Boutique Awa", place: "Médina, Dakar", phone: "+221770000000" },
  range,
  sales,
  expenses,
  payments,
  income: incomeStatement(sales, expenses, [{ label: "Riz", qty: 2, unitPrice: 2500, unitCost: 2000 }]),
  journal: cashJournal(sales, payments, expenses, { sale: "Vente", payment: (c) => `Remboursement · ${c}`, expense: () => "Transport" }),
  debts: debtSummary(
    [{ id: "d", customer: "Awa <Diop>", phone: null, createdAt: "2026-12-03T10:00:00.000Z", initial: 4000, remaining: 2500, dueDate: "2026-12-20", status: "partial" }],
    payments,
    range,
  ),
  stock: stockValuation([{ name: "Riz", qty: 8, buyPrice: 2000, sellPrice: 2500, unit: "sac" }]),
  movements,
  losses: lossSummary(movements),
  topProducts: [{ label: "Riz", qty: 2, amount: 5000 }],
};

describe("pertes de marchandise", () => {
  it("apparaissent dans le rapport de stock et dans une feuille Excel", () => {
    const html = reportHtml("stock", data, "Décembre 2026");
    expect(html).toContain("Pertes de la période");
    expect(html).toContain("Périmé, pourri");
    expect(html).toContain("Charançons");
    const sheet = reportSheets(data, "Décembre 2026").find((x) => x.name === "Mouvements de stock")!;
    expect(sheet.rows.map((r) => [r[1], r[2], r[3], r[4], r[7]])).toEqual([
      ["Riz", "Perte", "Périmé, pourri", -1, -2000],
      ["Riz", "Inventaire", null, 0, 0],
    ]);
    expect(sheet.total).toEqual(["Pertes de la période", null, null, null, -1, null, null, -2000, null]);
  });
});

describe("rapports HTML", () => {
  it.each(REPORT_TYPES)("%s : en-tête de la boutique, période, montants échappés", (type) => {
    const html = reportHtml(type, data, "Décembre 2026", new Date("2026-12-06T10:00:00.000Z"));
    expect(html).toContain("Boutique Awa");
    expect(html).toContain("Décembre 2026");
    expect(html).toContain("Édité le 06/12/2026 10:00");
    expect(html).not.toContain("<Diop>");
  });

  it("bilan : résultat = ventes − dépenses", () => {
    const html = reportHtml("summary", data, "Décembre 2026");
    expect(html).toContain("Bénéfice de la période");
    expect(html).toContain("8 000 F"); // 9 000 − 1 000
  });

  it("dettes : reste à encaisser et remboursements", () => {
    const html = reportHtml("debts", data, "Décembre 2026");
    expect(html).toContain("Awa &lt;Diop&gt;");
    expect(html).toContain("2 500 F");
    expect(html).toContain("1 500 F");
  });
});

describe("Excel", () => {
  it("noms de colonnes et de feuilles", () => {
    expect([columnName(0), columnName(25), columnName(26), columnName(27)]).toEqual(["A", "Z", "AA", "AB"]);
    expect(sheetName("Ventes: déc/2026 [copie] et un nom vraiment très long")).toHaveLength(31);
  });

  it("classeur : six feuilles, montants en nombres, texte échappé", () => {
    const zip = unzipSync(buildXlsx(reportSheets(data, "Décembre 2026")));
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(["[Content_Types].xml", "xl/workbook.xml", "xl/styles.xml", "xl/worksheets/sheet6.xml"]));
    const workbook = strFromU8(zip["xl/workbook.xml"]!);
    for (const n of ["Bilan", "Ventes", "Dépenses", "Dettes", "Caisse", "Stock"]) expect(workbook).toContain(`name="${n}"`);
    const ventes = strFromU8(zip["xl/worksheets/sheet2.xml"]!);
    expect(ventes).toContain("<v>5000</v>");
    expect(ventes).toContain("<v>9000</v>"); // total
    expect(ventes).toContain("Awa &lt;Diop&gt;");
    expect(ventes).toContain('state="frozen"');
  });

  it("nom de fichier sans accents ni espaces", () => {
    expect(fileSlug("Rapport des dépenses", "Semaine du 30 novembre 2026 au 6 décembre 2026")).toBe(
      "Rapport-des-depenses-Semaine-du-30-novembre-2026-au-6-decembre-2026",
    );
  });
});
