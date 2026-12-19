import { useFocusEffect } from "expo-router";
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  HandCoins,
  Package,
  Printer,
  Receipt,
  Share2,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, View } from "react-native";

import { AppText, Button, Card, Screen, Segmented, Tap, TextField } from "@/components";
import { loadReport, type ReportData } from "@/data/accounting";
import { customRange, maskDate, parseFrDate, rangeLabel, reportRange, type ReportKind } from "@/domain/accounting";
import { REPORT_TYPES, type ReportType } from "@/domain/reportDocs";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { printReport, shareExcel, shareReportPdf } from "@/lib/reportExport";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const KINDS: ReportKind[] = ["day", "week", "month", "year", "custom"];
const ICONS: Record<ReportType, LucideIcon> = {
  summary: BookOpenCheck,
  sales: TrendingUp,
  expenses: Receipt,
  debts: HandCoins,
  cash: Wallet,
  stock: Package,
};

const todayFr = () => {
  const d = new Date();
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
};
const firstOfMonthFr = () => `01${todayFr().slice(2)}`;

/** Une ligne de document : titre, chiffre clé, boutons Imprimer et Partager. */
function DocRow({ type, title, detail, busy, last, onPrint, onShare }: {
  type: ReportType;
  last: boolean;
  title: string;
  detail: string;
  busy: boolean;
  onPrint: () => void;
  onShare: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const Icon = ICONS[type];
  const action = (A: LucideIcon, label: string, onPress: () => void, id: string) => (
    <Tap
      testID={`report-${type}-${id}`}
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${title}`}
      disabled={busy}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radius.md, opacity: pressed ? 0.7 : 1 }]}
    >
      <A size={20} color={theme.colors.primary} />
    </Tap>
  );
  return (
    <View style={[styles.doc, { borderBottomColor: theme.colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <View style={[styles.docIcon, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
        <Icon size={20} color={theme.colors.text} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{title}</AppText>
        <AppText variant="bodySm" color="textSecondary" numberOfLines={1}>{detail}</AppText>
      </View>
      {busy ? (
        <ActivityIndicator color={theme.colors.primary} style={{ width: 92 }} />
      ) : (
        <View style={{ flexDirection: "row", gap: 8 }}>
          {action(Printer, t("reports.print"), onPrint, "print")}
          {action(Share2, t("reports.share"), onShare, "share")}
        </View>
      )}
    </View>
  );
}

/** Rapports : bilan, ventes, dépenses, dettes, caisse et stock, par jour, semaine, mois, année ou dates choisies. */
export default function ReportsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [kind, setKind] = useState<ReportKind>("month");
  const [offset, setOffset] = useState(0);
  const [from, setFrom] = useState(firstOfMonthFr);
  const [to, setTo] = useState(todayFr);
  const [busy, setBusy] = useState<string | null>(null);
  // Données relues à chaque retour sur l'écran (une vente a pu être ajoutée entre-temps).
  const [tick, setTick] = useState(0);
  useFocusEffect(useCallback(() => setTick((n) => n + 1), []));

  const fromIso = parseFrDate(from);
  const toIso = parseFrDate(to);
  const range = useMemo(
    () => (kind === "custom" ? (fromIso && toIso ? customRange(fromIso, toIso) : null) : reportRange(kind, offset)),
    [kind, offset, fromIso, toIso],
  );
  const label = range ? rangeLabel(kind, range) : "";
  const data: ReportData | null = useMemo(() => (range ? loadReport(shopId, range) : null), [shopId, range, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    try {
      await job();
    } catch {
      Alert.alert(t("reports.title"), t("reports.error"));
    } finally {
      setBusy(null);
    }
  };

  const detail = (type: ReportType, d: ReportData) => {
    const A = formatAmount;
    switch (type) {
      case "summary": return t("reports.d_summary", { amount: A(d.income.result) });
      case "sales": return t("reports.d_sales", { count: d.income.salesCount, amount: A(d.income.revenue) });
      case "expenses": return t("reports.d_expenses", { amount: A(d.income.totalExpenses) });
      case "debts": return t("reports.d_debts", { amount: A(d.debts.totalOutstanding) });
      case "cash": {
        const tt = d.journal.totals;
        return t("reports.d_cash", { amount: A(tt.cash.net + tt.wave.net + tt.orange_money.net) });
      }
      default:
        return d.losses.value
          ? t("reports.d_stock_losses", { amount: A(d.stock.costValue), losses: A(d.losses.value) })
          : t("reports.d_stock", { amount: A(d.stock.costValue) });
    }
  };

  const good = (data?.income.result ?? 0) >= 0;
  const figure = (title: string, value: number, color: "text" | "primary" | "danger" = "text") => (
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="caption" color="textSecondary">{title}</AppText>
      <AppText variant="bodyLg" color={color} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter_700Bold" }}>
        {formatAmount(value)}
      </AppText>
    </View>
  );

  return (
    <Screen
      title={t("reports.title")}
      back
      speech={t("reports.speech")}
      footer={
        <Button
          testID="report-excel"
          variant="secondary"
          icon={FileSpreadsheet}
          label={t("reports.excel")}
          loading={busy === "excel"}
          disabled={!data || busy !== null}
          onPress={() => data && void run("excel", () => shareExcel(data, label))}
        />
      }
    >
      <Segmented<ReportKind>
        value={kind}
        onChange={(k) => {
          setKind(k);
          setOffset(0);
        }}
        options={KINDS.map((k) => ({ value: k, label: t(`reports.k_${k}`) }))}
      />

      {kind === "custom" ? (
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            <TextField
              testID="report-from"
              label={t("reports.from")}
              value={from}
              onChangeText={(v) => setFrom(maskDate(v))}
              keyboardType="number-pad"
              placeholder={t("reports.date_placeholder")}
              error={from.length === 10 && !fromIso ? t("reports.date_invalid") : undefined}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              testID="report-to"
              label={t("reports.to")}
              value={to}
              onChangeText={(v) => setTo(maskDate(v))}
              keyboardType="number-pad"
              placeholder={t("reports.date_placeholder")}
              error={to.length === 10 && !toIso ? t("reports.date_invalid") : undefined}
            />
          </View>
        </View>
      ) : (
        <View style={styles.nav}>
          <Tap testID="report-prev" accessibilityRole="button" accessibilityLabel={t("reports.previous")} hitSlop={8} onPress={() => setOffset((o) => o - 1)} style={styles.navBtn}>
            <ChevronLeft size={24} color={theme.colors.primary} />
          </Tap>
          <AppText testID="report-period" variant="bodyLg" align="center" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
            {label}
          </AppText>
          <Tap
            testID="report-next"
            accessibilityRole="button"
            accessibilityLabel={t("reports.next")}
            accessibilityState={{ disabled: offset >= 0 }}
            disabled={offset >= 0}
            hitSlop={8}
            onPress={() => setOffset((o) => Math.min(0, o + 1))}
            style={[styles.navBtn, { opacity: offset >= 0 ? 0.25 : 1 }]}
          >
            <ChevronRight size={24} color={theme.colors.primary} />
          </Tap>
        </View>
      )}

      {data ? (
        <>
          <Card testID="report-figures" style={{ flexDirection: "row", gap: 12 }}>
            {figure(t("reports.sales"), data.income.revenue)}
            {figure(t("reports.expenses"), data.income.totalExpenses)}
            {figure(good ? t("reports.profit") : t("reports.loss"), data.income.result, good ? "primary" : "danger")}
          </Card>
          {data.income.discounts.total > 0 ? (
            <Card testID="report-discounts" style={{ gap: 2 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("reports.discounts")}</AppText>
                <AppText variant="bodyLg" color="danger" style={{ fontFamily: "Inter_700Bold" }}>−{formatAmount(data.income.discounts.total)}</AppText>
              </View>
              <AppText variant="caption" color="textSecondary">
                {t("reports.discounts_detail", { promos: formatAmount(data.income.discounts.promos), discounts: formatAmount(data.income.discounts.discounts) })}
              </AppText>
            </Card>
          ) : null}

          <Card style={{ paddingVertical: 4 }}>
            <AppText variant="caption" color="textSecondary" style={{ paddingTop: 12, textTransform: "uppercase", letterSpacing: 0.6 }}>
              {t("reports.documents")}
            </AppText>
            {REPORT_TYPES.map((type, i) => (
              <DocRow
                key={type}
                last={i === REPORT_TYPES.length - 1}
                type={type}
                title={t(`reports.t_${type}`)}
                detail={detail(type, data)}
                busy={busy === type}
                onPrint={() => void run(type, () => printReport(type, data, label))}
                onShare={() => void run(type, () => shareReportPdf(type, data, label))}
              />
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", alignItems: "center", gap: 8 },
  navBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  doc: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12 },
  docIcon: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  action: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
});
