import { useLocalSearchParams } from "expo-router";
import { CalendarDays, ChevronLeft, ChevronRight, FileDown, Target, TrendingDown, TrendingUp, Trophy } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Alert, Linking, Share, StyleSheet, View } from "react-native";

import { AppText, BrandIcon, Button, Card, EmptyState, ListRow, Screen, Tap } from "@/components";
import { loadMonthly } from "@/data/monthly";
import { defaultMonth, monthKey, monthLabel, recapText, shiftMonth, type Change } from "@/domain/monthly";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { refreshMonthlyReminder } from "@/lib/monthlyReminder";
import { shareReportPdf } from "@/lib/reportExport";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

const METHODS = ["cash", "wave", "orange_money", "credit"] as const;

/** Bilan du mois : les chiffres clés, comparés au mois d'avant, et un message WhatsApp prêt. */
export default function MonthlyScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const tt = (key: string, vars?: Record<string, string | number>) => t(key, vars ?? {});
  const shop = useSession((s) => s.shop!);
  const params = useLocalSearchParams<{ month?: string }>();
  const current = monthKey();
  const [month, setMonth] = useState(() => (params.month && /^\d{4}-\d{2}$/.test(params.month) && params.month <= current ? params.month : defaultMonth()));
  const [withProfit, setWithProfit] = useState(true);
  const reminder = useSettings((s) => s.monthlyReminder);
  const { recap, report, goal } = useMemo(() => loadMonthly(shop.id, month), [shop.id, month]);
  const label = monthLabel(month, tt);
  const prevLabel = monthLabel(shiftMonth(month, -1), tt);

  // Bilan d'un mois terminé ouvert : l'accueil n'en parle plus.
  useEffect(() => {
    if (month < current) useSettings.getState().setMonthlySeen(month);
  }, [month, current]);

  const dayLabel = (iso: string) => `${t(`monthly.d${new Date(`${iso}T12:00:00Z`).getUTCDay()}`)} ${formatDay(iso)}`;
  const daysInMonth = month === current ? new Date().getUTCDate() : new Date(Date.parse(`${shiftMonth(month, 1)}-01T00:00:00Z`) - 86_400_000).getUTCDate();

  const whatsapp = async () => {
    haptic.tap();
    const text = recapText(recap, { shop: shop.name, amount: formatAmount, day: dayLabel, withProfit, goal }, tt);
    try {
      await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(text)}`);
    } catch {
      await Share.share({ message: text }).catch(() => undefined);
    }
  };

  const pdf = async () => {
    haptic.tap();
    await shareReportPdf("summary", report, label).catch(() => Alert.alert(t("monthly.pdf"), t("common.error_generic")));
  };

  const toggleReminder = async (on: boolean) => {
    useSettings.getState().setMonthlyReminder(on);
    const result = await refreshMonthlyReminder(on);
    if (on && result === "enabled") haptic.success();
    if (on && result === "denied") {
      useSettings.getState().setMonthlyReminder(false);
      Alert.alert(t("monthly.reminder"), t("staff.reminder_denied"));
    }
  };

  const empty = recap.salesCount === 0;

  return (
    <Screen
      title={t("monthly.title")}
      back
      speech={t("monthly.speech")}
      footer={empty ? undefined : <Button testID="monthly-whatsapp" leading={<BrandIcon brand="whatsapp" size={24} />} label={t("monthly.whatsapp")} onPress={() => void whatsapp()} />}
    >
      <View style={styles.switcher}>
        <Tap testID="monthly-prev" accessibilityRole="button" accessibilityLabel={t("monthly.prev_month")} onPress={() => setMonth(shiftMonth(month, -1))} hitSlop={8} style={[styles.round, { backgroundColor: theme.colors.surface }]}>
          <ChevronLeft size={20} color={theme.colors.text} />
        </Tap>
        <View style={{ flex: 1, alignItems: "center" }}>
          <AppText testID="monthly-label" variant="h2">{label}</AppText>
          {month === current ? <AppText variant="caption" color="textSecondary">{t("monthly.in_progress")}</AppText> : null}
        </View>
        <Tap
          testID="monthly-next"
          accessibilityRole="button"
          accessibilityLabel={t("monthly.next_month")}
          disabled={month >= current}
          onPress={() => setMonth(shiftMonth(month, 1))}
          hitSlop={8}
          style={[styles.round, { backgroundColor: theme.colors.surface, opacity: month >= current ? 0.35 : 1 }]}
        >
          <ChevronRight size={20} color={theme.colors.text} />
        </Tap>
      </View>

      {empty ? (
        <EmptyState icon={CalendarDays} title={t("monthly.empty_title", { month: label })} text={t("monthly.empty_text")} />
      ) : (
        <>
          <Card tone="primary" testID="monthly-sales" style={{ gap: 6 }}>
            <AppText variant="bodyMd" color="onPrimary">{t("monthly.sales")}</AppText>
            <AppText variant="amountXl" color="onPrimary">{formatAmount(recap.revenue)}</AppText>
            <ChangeLine change={recap.revenueChange} month={prevLabel} onPrimary samePeriod={month === current} />
            <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.9 }}>
              {t("monthly.count", { count: recap.salesCount, basket: formatAmount(recap.avgBasket) })}
            </AppText>
            {goal ? (
              <View testID="monthly-goal" style={[styles.goal, { backgroundColor: "rgba(255,255,255,0.16)" }]}>
                <Target size={16} color={theme.colors.onPrimary} />
                <AppText variant="bodySm" color="onPrimary" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
                  {t(goal.done ? "monthly.goal_done" : month === current ? "monthly.goal_progress" : "monthly.goal_missed", { target: formatAmount(goal.target), percent: goal.percent })}
                </AppText>
              </View>
            ) : null}
          </Card>

          <View style={styles.grid}>
            <Stat testID="monthly-profit" label={t("monthly.profit")} value={formatAmount(recap.profit)} tone={recap.profit < 0 ? "danger" : "primary"}>
              <ChangeLine change={recap.profitChange} month={prevLabel} short />
            </Stat>
            <Stat label={t("monthly.expenses")} value={formatAmount(recap.expenses)} />
            {recap.discounts > 0 ? <Stat label={t("monthly.discounts")} value={formatAmount(recap.discounts)} /> : null}
          </View>

          {recap.top.length ? (
            <>
              <AppText variant="h2">{t("monthly.top")}</AppText>
              <Card style={{ paddingVertical: 6 }} testID="monthly-top">
                {recap.top.map((p, i) => (
                  <View key={p.label} style={[styles.rank, { borderBottomColor: theme.colors.border, borderBottomWidth: i === recap.top.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                    <View style={[styles.medal, { backgroundColor: i === 0 ? theme.colors.primary : theme.colors.primarySoft }]}>
                      {i === 0 ? <Trophy size={16} color={theme.colors.onPrimary} /> : <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{i + 1}</AppText>}
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{p.label}</AppText>
                      <AppText variant="caption" color="textSecondary">{t("monthly.sold", { count: p.qty })}</AppText>
                    </View>
                    <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(p.amount)}</AppText>
                  </View>
                ))}
              </Card>
            </>
          ) : null}

          {recap.bestDay ? (
            <Card style={styles.row} testID="monthly-best-day">
              <View style={[styles.medal, { backgroundColor: theme.colors.accentSoft }]}>
                <CalendarDays size={18} color={theme.colors.accentText} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="caption" color="textSecondary">{t("monthly.best_day")}</AppText>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{dayLabel(recap.bestDay.day)}</AppText>
                <AppText variant="caption" color="textSecondary">{t("monthly.days_with_sales", { count: recap.daysWithSales, total: daysInMonth })}</AppText>
              </View>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(recap.bestDay.total)}</AppText>
            </Card>
          ) : null}

          <AppText variant="h2">{t("monthly.by_method")}</AppText>
          <Card style={{ paddingVertical: 6 }}>
            {METHODS.filter((m) => recap.byMethod[m] > 0).map((m, i, list) => (
              <View key={m} style={[styles.rank, { borderBottomColor: theme.colors.border, borderBottomWidth: i === list.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
                <BrandIcon brand={m} size={28} />
                <AppText variant="bodyMd" style={{ flex: 1 }}>{t(`monthly.method_${m}`)}</AppText>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{formatAmount(recap.byMethod[m])}</AppText>
              </View>
            ))}
          </Card>

          {recap.debts.outstanding > 0 || recap.debts.collected > 0 ? (
            <>
              <AppText variant="h2">{t("monthly.debts")}</AppText>
              <Card style={{ paddingVertical: 4 }}>
                <ListRow label={t("monthly.debts_outstanding")} value={formatAmount(recap.debts.outstanding)} />
                {recap.debts.late > 0 ? <ListRow label={t("monthly.debts_late")} value={formatAmount(recap.debts.late)} /> : null}
                {recap.debts.granted > 0 ? <ListRow label={t("monthly.debts_granted")} value={formatAmount(recap.debts.granted)} last={recap.debts.collected === 0} /> : null}
                {recap.debts.collected > 0 ? <ListRow label={t("monthly.debts_collected")} value={formatAmount(recap.debts.collected)} last /> : null}
              </Card>
            </>
          ) : null}

          <Card style={{ paddingVertical: 4 }}>
            <ListRow testID="monthly-with-profit" label={t("monthly.with_profit")} toggle={{ value: withProfit, onChange: setWithProfit }} last />
          </Card>
          <AppText variant="caption" color="textSecondary">{t("monthly.with_profit_hint")}</AppText>
          <Button testID="monthly-pdf" variant="soft" size="md" icon={FileDown} label={t("monthly.pdf")} onPress={() => void pdf()} />
        </>
      )}

      <Card style={{ paddingVertical: 4 }}>
        <ListRow testID="monthly-reminder" label={t("monthly.reminder")} toggle={{ value: reminder, onChange: (v) => void toggleReminder(v) }} last />
      </Card>
      <AppText variant="caption" color="textSecondary">{t("monthly.reminder_hint")}</AppText>
    </Screen>
  );
}

function ChangeLine({ change, month, onPrimary, short, samePeriod }: { change: Change; month: string; onPrimary?: boolean; short?: boolean; samePeriod?: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (!change) return null;
  const color = onPrimary ? "onPrimary" : change.up ? "primary" : "danger";
  const Icon = change.up ? TrendingUp : TrendingDown;
  const text = short ? `${change.up ? "+" : "−"}${change.percent} %` : t(samePeriod ? "monthly.vs_same" : "monthly.vs", { sign: change.up ? "+" : "−", percent: String(change.percent), month });
  return (
    <View style={[styles.row, { gap: 6 }]}>
      <Icon size={16} color={theme.colors[color]} />
      <AppText variant="bodySm" color={color} style={{ fontFamily: "Inter_600SemiBold" }}>{text}</AppText>
    </View>
  );
}

function Stat({ label, value, tone, children, testID }: { label: string; value: string; tone?: "primary" | "danger"; children?: React.ReactNode; testID?: string }) {
  return (
    <Card style={styles.stat} testID={testID}>
      <AppText variant="caption" color="textSecondary">{label}</AppText>
      <AppText variant="bodyLg" color={tone ?? "text"} style={{ fontFamily: "Inter_700Bold" }}>{value}</AppText>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  goal: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12, marginTop: 4 },
  switcher: { flexDirection: "row", alignItems: "center", gap: 12 },
  round: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  stat: { flexBasis: "47%", flexGrow: 1, gap: 4 },
  rank: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  medal: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
});
