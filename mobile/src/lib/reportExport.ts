/** Impression et partage des rapports : PDF (expo-print) et classeur Excel. */
import { File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

import type { ReportData } from "@/data/accounting";
import { REPORT_TITLES, reportHtml, reportSheets, type ReportType } from "@/domain/reportDocs";

import { buildXlsx } from "./xlsx";

/** Nom de fichier lisible et sans caractères gênants : « Rapport-des-ventes-Decembre-2026 ». */
export function fileSlug(...parts: string[]): string {
  return parts
    .join(" ")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

/** Ouvre la fenêtre d'impression du téléphone (imprimante Wi-Fi, ou « Enregistrer en PDF »). */
export async function printReport(type: ReportType, data: ReportData, periodLabel: string): Promise<void> {
  await Print.printAsync({ html: reportHtml(type, data, periodLabel) });
}

/** Crée le PDF et ouvre le partage (WhatsApp, e-mail, Drive…). */
export async function shareReportPdf(type: ReportType, data: ReportData, periodLabel: string): Promise<void> {
  const { uri } = await Print.printToFileAsync({ html: reportHtml(type, data, periodLabel) });
  const target = new File(Paths.cache, `${fileSlug(REPORT_TITLES[type], periodLabel)}.pdf`);
  if (target.exists) target.delete();
  new File(uri).move(target);
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(target.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: REPORT_TITLES[type] });
  }
}

/** Classeur Excel de la période (bilan, ventes, dépenses, dettes, caisse, stock). */
export async function shareExcel(data: ReportData, periodLabel: string): Promise<void> {
  const file = new File(Paths.cache, `${fileSlug("Mon-Commerce", periodLabel)}.xlsx`);
  if (file.exists) file.delete();
  file.create();
  file.write(buildXlsx(reportSheets(data, periodLabel)));
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      UTI: "org.openxmlformats.spreadsheetml.sheet",
      dialogTitle: "Excel",
    });
  }
}
