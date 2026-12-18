import { router } from "expo-router";
import { ChevronLeft, ChevronRight, ClipboardCheck, History, PackageMinus } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText, Button, EmptyState, FilterPills, MovementLine, REASON_ICON, Screen } from "@/components";
import { useMovements } from "@/data/stockMovements";
import { rangeLabel, reportRange } from "@/domain/accounting";
import { lossSummary } from "@/domain/stockMovements";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Filter = "all" | "loss" | "count" | "restock";

/**
 * Historique du stock, mois par mois : pertes (total et détail par motif, au prix d'achat),
 * inventaires, réassorts et corrections.
 */
export default function StockHistoryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const range = useMemo(() => reportRange("month", offset), [offset]);
  const rows = useMovements(shopId, range);
  const losses = lossSummary(rows);
  const matches = (f: Filter) => (m: (typeof rows)[number]) =>
    f === "all" || (f === "restock" ? m.kind === "restock" || m.kind === "adjust" : m.kind === f);
  const shown = rows.filter(matches(filter));
  const count = (f: Filter) => rows.filter(matches(f)).length;
  const maxReason = Math.max(1, ...losses.byReason.map((r) => r.value || r.qty));

  return (
    <Screen
      title={t("stock_moves.hist_title")}
      back
      speech={`${t("stock_moves.hist_speech")} ${t("stock_moves.hist_losses")} : ${formatAmount(losses.value)}.`}
      footer={
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Button testID="history-loss" variant="secondary" icon={PackageMinus} label={t("stock_moves.actions_loss")} onPress={() => router.push("/stock-moves/loss")} />
          </View>
          <View style={{ flex: 1 }}>
            <Button testID="history-inventory" icon={ClipboardCheck} label={t("stock_moves.actions_inventory")} onPress={() => router.push("/stock-moves/inventory")} />
          </View>
        </View>
      }
    >
      <View style={styles.month}>
        <MonthButton icon={ChevronLeft} label={t("stock_moves.prev_month")} onPress={() => setOffset((o) => o - 1)} />
        <AppText testID="history-month" variant="bodyLg" style={styles.semi}>{rangeLabel("month", range)}</AppText>
        <MonthButton icon={ChevronRight} label={t("stock_moves.next_month")} disabled={offset >= 0} onPress={() => setOffset((o) => Math.min(0, o + 1))} />
      </View>

      {/* Pertes du mois : total au prix d'achat, puis détail par motif. */}
      <View testID="history-losses" style={[styles.hero, { backgroundColor: theme.colors.primary }]}>
        <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.7 }}>{t("stock_moves.hist_losses")}</AppText>
        <AppText variant="amountLg" color="onPrimary" numberOfLines={1} adjustsFontSizeToFit>{formatAmount(losses.value)}</AppText>
        {losses.byReason.length === 0 ? (
          <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.7 }}>{t("stock_moves.hist_losses_none")}</AppText>
        ) : (
          <View style={{ gap: 10, marginTop: 4 }}>
            {losses.byReason.map((r) => {
              const Icon = REASON_ICON[r.reason];
              return (
                <View key={r.reason} testID={`loss-reason-${r.reason}`} style={{ gap: 4 }}>
                  <View style={styles.reasonRow}>
                    <Icon size={16} color={theme.colors.onPrimary} />
                    <AppText variant="bodySm" color="onPrimary" style={{ flex: 1 }} numberOfLines={1}>{t(`stock_moves.reason_${r.reason}`)}</AppText>
                    <AppText variant="bodySm" color="onPrimary" style={styles.semi}>
                      {t("stock_moves.hist_reason_line", { qty: r.qty, amount: formatAmount(r.value) })}
                    </AppText>
                  </View>
                  <View style={[styles.bar, { backgroundColor: "rgba(255,255,255,0.12)" }]}>
                    <View style={[styles.bar, { width: `${Math.max(4, ((r.value || r.qty) / maxReason) * 100)}%`, backgroundColor: theme.colors.danger }]} />
                  </View>
                </View>
              );
            })}
            <AppText variant="caption" color="onPrimary" style={{ opacity: 0.6 }}>{t("stock_moves.hist_losses_hint")}</AppText>
          </View>
        )}
      </View>

      <FilterPills<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: t("stock_moves.f_all"), count: rows.length },
          { value: "loss", label: t("stock_moves.f_loss"), count: count("loss") },
          { value: "count", label: t("stock_moves.f_count"), count: count("count") },
          { value: "restock", label: t("stock_moves.f_restock"), count: count("restock") },
        ]}
      />

      {shown.length === 0 ? (
        <EmptyState icon={History} title={t("stock_moves.hist_empty")} text={t("stock_moves.hist_speech")} />
      ) : (
        <View testID="history-list" style={[styles.list, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
          {shown.map((m, i) => (
            <MovementLine key={m.id} m={m} first={i === 0} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function MonthButton({ icon: Icon, label, onPress, disabled }: { icon: typeof ChevronLeft; label: string; onPress: () => void; disabled?: boolean }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.monthBtn, { backgroundColor: theme.colors.surface, opacity: disabled ? 0.35 : pressed ? 0.7 : 1, ...theme.shadow("sm") }]}
    >
      <Icon size={22} color={theme.colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  month: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  monthBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  hero: { borderRadius: 20, padding: 18, gap: 6 },
  reasonRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  bar: { height: 6, borderRadius: 3 },
  list: { borderRadius: 20, paddingHorizontal: 14, paddingVertical: 4 },
  semi: { fontFamily: "Inter_600SemiBold" },
});
