import { router } from "expo-router";
import { FileText, Plus, TrendingDown, TrendingUp, Vault, Volume2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, Card, Screen, Segmented, useCountUp, WeekBars } from "@/components";
import { useLast7Days, useSummary, useTopProducts } from "@/data/reports";
import type { Period } from "@/domain/periods";
import { useBilingual, useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { voice } from "@/lib/voice";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Écran 13 · Mes chiffres : bénéfice du jour, de la semaine ou du mois. */
export default function StatsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const bi = useBilingual();
  const shopId = useSession((s) => s.shop!.id);
  const [period, setPeriod] = useState<Period>("day");
  const summary = useSummary(shopId, period);
  const shownProfit = useCountUp(summary.profit);
  const week = useLast7Days(shopId);
  const best = useTopProducts(shopId, period);

  const positive = summary.profit >= 0;
  const title = bi(positive ? "stats.earned" : "stats.lost");
  const Trend = positive ? TrendingUp : TrendingDown;
  const speech = t("stats.speech", {
    period: t(`stats.speech_period_${period}`),
    sales: formatAmount(summary.sales),
    expenses: formatAmount(summary.expenses),
    profit: formatAmount(summary.profit),
    personal: formatAmount(summary.personal),
  });

  return (
    <Screen
      title={t("stats.title")}
      back
      speech={speech}
      footer={<Button testID="stats-new-sale" icon={Plus} label={t("home.new_sale")} onPress={() => router.push("/sale/new")} />}
    >
      <Segmented<Period>
        value={period}
        onChange={setPeriod}
        options={(["day", "week", "month"] as const).map((p) => ({ value: p, label: t(`stats.${p}`) }))}
      />
      <Card tone={positive ? "primarySoft" : "accentSoft"} testID="stats-profit">
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Trend size={18} color={positive ? theme.colors.primary : theme.colors.accentText} />
          <AppText variant="bodyLg" color={positive ? "primary" : "accentText"} style={{ fontFamily: "Inter_600SemiBold" }}>
            {title.primary}
          </AppText>
        </View>
        {title.secondary ? <AppText variant="bodySm" color="textSecondary">{title.secondary}</AppText> : null}
        <AppText variant="amountXl" color={positive ? "primary" : "accentText"} testID="stats-profit-amount">
          {formatAmount(shownProfit)}
        </AppText>
        <AppText variant="bodySm" color="textSecondary">
          {t(`stats.period_${period}`, { sales: formatAmount(summary.sales) })}
        </AppText>
      </Card>

      <Card>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold", marginBottom: 8 }}>{t("stats.last7")}</AppText>
        <WeekBars data={week} salesLabel={t("stats.sales")} expensesLabel={t("stats.expenses")} />
      </Card>

      <Card>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold", marginBottom: 4 }}>{t("stats.best")}</AppText>
        {best.length === 0 ? (
          <AppText variant="bodySm" color="textSecondary">{t("stats.no_best")}</AppText>
        ) : (
          best.map((b) => (
            <View key={b.label} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
              <AppText variant="bodyMd">{b.label}</AppText>
              <AppText variant="bodySm" color="textSecondary">{t("stats.sold", { count: b.qty })}</AppText>
            </View>
          ))
        )}
      </Card>

      <Card tone="accentSoft">
        <AppText variant="bodyMd">{t("stats.home_money", { period: t(`stats.home_period_${period}`) })}</AppText>
        <AppText variant="amountLg" color="accentText">{formatAmount(summary.personal)}</AppText>
      </Card>

      <Button testID="stats-closing" variant="secondary" icon={Vault} label={t("closing.open")} onPress={() => router.push("/cash-closing")} />
      <Button testID="stats-reports" variant="secondary" icon={FileText} label={t("reports.open")} onPress={() => router.push("/reports")} />
      <Button testID="stats-listen" variant="soft" icon={Volume2} label={t("stats.listen")} onPress={() => voice.speak(speech)} />
    </Screen>
  );
}
