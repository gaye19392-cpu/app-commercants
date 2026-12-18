import { Vault } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { AppText, Card, closingStatusColors, closingStatusLabel, EmptyState, Screen } from "@/components";
import { useClosings } from "@/data/cashClosing";
import { dateTime } from "@/domain/accounting";
import { closingResult, closingsSummary, effectiveClosings } from "@/domain/cashClosing";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Historique des clôtures de caisse : une ligne par comptage (les recomptages remplacent). */
export default function CashClosingHistoryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const rows = useClosings(shopId);
  const list = effectiveClosings(rows);
  const summary = closingsSummary(rows);

  return (
    <Screen title={t("closing.history_title")} back speech={t("closing.history_speech")}>
      {list.length === 0 ? (
        <EmptyState icon={Vault} title={t("closing.history_title")} text={t("closing.history_empty")} />
      ) : (
        <>
          <Card style={{ gap: 6 }} testID="closing-history-summary">
            <AppText variant="bodyMd" style={styles.semi}>
              {t("closing.history_summary", { count: summary.count, exact: summary.exact })}
            </AppText>
            <View style={styles.line}>
              <AppText variant="bodyMd" color="textSecondary" style={{ flex: 1 }}>{t("closing.history_short")}</AppText>
              <AppText variant="bodyMd" color={summary.short ? "danger" : "text"} style={styles.bold}>{formatAmount(summary.short)}</AppText>
            </View>
            <View style={styles.line}>
              <AppText variant="bodyMd" color="textSecondary" style={{ flex: 1 }}>{t("closing.history_over")}</AppText>
              <AppText variant="bodyMd" style={styles.bold}>{formatAmount(summary.over)}</AppText>
            </View>
          </Card>
          <View style={{ gap: 8 }}>
            {list.map((c) => {
              const r = closingResult({ opening: c.openingCash, cashIn: c.cashIn, cashOut: c.cashOut, counted: c.countedCash });
              const { tone, color } = closingStatusColors(r.status);
              return (
                <View key={c.id} testID="closing-history-row" style={[styles.row, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText variant="bodyMd" style={styles.semi}>{dateTime(c.closedAt)}</AppText>
                    <AppText variant="bodySm" color="textSecondary">
                      {t("closing.counted_vs_expected", { counted: formatAmount(c.countedCash), expected: formatAmount(c.expectedCash) })}
                    </AppText>
                    {c.note ? <AppText variant="caption" color="textSecondary">« {c.note} »</AppText> : null}
                  </View>
                  <View style={[styles.pill, { backgroundColor: theme.colors[tone] }]}>
                    <AppText variant="caption" color={color} style={styles.semi}>
                      {closingStatusLabel(t, r.status, r.difference)}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16 },
  pill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, maxWidth: 150 },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
