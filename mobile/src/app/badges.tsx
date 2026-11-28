import { Target } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, BadgeTile, Button, Card, ChipGroup, ProgressBar, Screen, TextField } from "@/components";
import { removeGoal, setGoal, useBadgeStats, useGoals } from "@/data/badges";
import { currentStreak, evaluateBadges, goalProgress, suggestedSalesTarget, type BadgeStats, type GoalType } from "@/domain/badges";
import { todayIso } from "@/domain/debts";
import { periodRange } from "@/domain/periods";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const GOAL_TYPES: GoalType[] = ["sales_amount", "record_days", "debt_collected"];

function GoalCard({ type, goal, stats, shopId }: { type: GoalType; goal: { id: string; target: number } | undefined; stats: BadgeStats; shopId: string }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const isDays = type === "record_days";
  const suggestion = isDays ? 5 : type === "sales_amount" ? suggestedSalesTarget(stats.monthSales) : 50_000;
  const [value, setValue] = useState(String(goal?.target ?? suggestion));
  const fmt = (n: number) => (isDays ? String(n) : formatAmount(n));
  const p = goal ? goalProgress(type, goal.target, stats, periodRange("week").start.slice(0, 10)) : null;

  const save = () => {
    const target = isDays ? Math.min(7, Math.max(1, Number(value))) : Number(value);
    if (!target) return;
    setGoal(shopId, type, target);
    haptic.success();
    setEditing(false);
  };

  return (
    <Card testID={`goal-${type}`}>
      <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{t(`goals.${type}.title`)}</AppText>
      {p ? (
        <>
          <AppText variant="bodySm" color="textSecondary">{t(`goals.${type}.status`, { current: fmt(p.current), target: fmt(p.target) })}</AppText>
          <View style={{ marginVertical: 8 }}>
            <ProgressBar value={p.ratio} />
          </View>
          <AppText variant="bodySm" color={p.done ? "primary" : "text"} style={p.done ? { fontFamily: "Inter_600SemiBold" } : undefined}>
            {p.done ? t("goals.done") : t(isDays ? "goals.left_days" : "goals.left", { left: fmt(p.left), count: p.left })}
          </AppText>
        </>
      ) : (
        <AppText variant="bodySm" color="textSecondary">{t(`goals.${type}.why`)}</AppText>
      )}
      {editing ? (
        <View style={{ gap: 8, marginTop: 8 }}>
          {isDays ? (
            <ChipGroup<string> value={value} onChange={setValue} options={["3", "4", "5", "6", "7"].map((d) => ({ value: d, label: d }))} />
          ) : (
            <TextField testID={`goal-input-${type}`} label={t("goals.target_label")} value={value} onChangeText={(v) => setValue(v.replace(/\D/g, ""))} keyboardType="number-pad" />
          )}
          <Button testID={`goal-save-${type}`} size="md" label={t("common.save")} onPress={save} />
          {goal ? <Button variant="ghost" size="md" label={t("goals.remove")} onPress={() => { removeGoal(goal.id); setEditing(false); }} /> : null}
        </View>
      ) : (
        <View style={{ marginTop: 8 }}>
          <Button testID={`goal-edit-${type}`} variant="soft" size="md" icon={goal ? undefined : Target} label={t(goal ? "goals.change" : "goals.set")} onPress={() => setEditing(true)} />
        </View>
      )}
    </Card>
  );
}

/** Module 11 · Badges et objectifs : on gagne, on ne perd jamais. */
export default function BadgesScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const stats = useBadgeStats(shopId);
  const goals = useGoals(shopId);
  const badges = evaluateBadges(stats);
  const earned = badges.filter((b) => b.earned).length;
  const streak = currentStreak(stats.recordDays, todayIso());

  return (
    <Screen title={t("badges.title")} back subtitle={null} speech={t("badges.speech", { earned, total: badges.length })}>
      <Card style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <AppText variant="h1" color="primary">{earned}/{badges.length}</AppText>
          <AppText variant="caption" color="textSecondary">{t("badges.earned_count")}</AppText>
        </View>
        <View style={{ width: 1, backgroundColor: theme.colors.border }} />
        <View style={{ flex: 1 }}>
          <AppText variant="h1" color="accentText">{streak}</AppText>
          <AppText variant="caption" color="textSecondary">{t("badges.streak", { count: streak })}</AppText>
        </View>
      </Card>

      <AppText variant="h2">{t("goals.title")}</AppText>
      {GOAL_TYPES.map((type) => (
        <GoalCard key={type} type={type} shopId={shopId} stats={stats} goal={goals.find((g) => g.type === type)} />
      ))}

      <AppText variant="h2">{t("badges.list")}</AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {[...badges].sort((a, b) => Number(b.earned) - Number(a.earned)).map((b) => (
          <BadgeTile key={b.code} badge={b} />
        ))}
      </View>
    </Screen>
  );
}
