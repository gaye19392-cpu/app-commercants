import { Target, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { AppText, Button, Card, ChipGroup, GoalBar, GoalStatus, Screen, TextField, useGoalLine } from "@/components";
import { removeGoal, setGoal } from "@/data/badges";
import { useSalesGoal } from "@/data/salesGoal";
import { monthLabel } from "@/domain/monthly";
import { goalSuggestions, targetFor } from "@/domain/salesGoal";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Objectif du mois : le montant à vendre, le rythme à tenir et les mois passés. */
export default function GoalScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const tt = (key: string, vars?: Record<string, string | number>) => t(key, vars ?? {});
  const shop = useSession((s) => s.shop!);
  const data = useSalesGoal(shop.id);
  const { pace, goal, month, months } = data;
  const lastMonth = months[1]?.sold ?? 0;
  const suggestions = goalSuggestions(lastMonth, data.sold, month);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(() => String(data.target ?? suggestions[0] ?? ""));
  const [error, setError] = useState<string | null>(null);
  const line = useGoalLine();
  const showForm = editing || !pace;

  const save = () => {
    const target = Number(value);
    if (!Number.isInteger(target) || target < 1000) {
      setError(t("goal.invalid"));
      return;
    }
    setGoal(shop.id, "sales_amount", target);
    haptic.success();
    setError(null);
    setEditing(false);
  };

  const remove = () => {
    if (!goal) return;
    Alert.alert(t("goal.remove"), t("goal.remove_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("goal.remove"),
        style: "destructive",
        onPress: () => {
          removeGoal(goal.id);
          setEditing(false);
        },
      },
    ]);
  };

  // Mois passés : jugés avec l'objectif fixé à l'époque.
  const history = months.slice(1).filter((m) => m.sold > 0 || targetFor(goal, m.month));

  return (
    <Screen title={t("goal.title")} back speech={t("goal.speech")}>
      {pace ? (
        <Card tone="primary" testID="goal-hero" style={{ gap: 8 }}>
          <AppText variant="bodyMd" color="onPrimary">{t("goal.hero_title", { month: monthLabel(month, tt) })}</AppText>
          <View style={styles.row}>
            <AppText variant="amountXl" color="onPrimary" style={{ flex: 1 }} numberOfLines={1} adjustsFontSizeToFit>
              {formatAmount(pace.sold)}
            </AppText>
            <AppText variant="h1" color="onPrimary">{`${pace.percent} %`}</AppText>
          </View>
          <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.9 }}>{t("goal.of_target", { target: formatAmount(pace.target) })}</AppText>
          <View style={[styles.barWrap, { backgroundColor: theme.colors.surface }]}>
            <GoalBar pace={pace} />
          </View>
          <AppText testID="goal-line" variant="bodyMd" color="onPrimary" style={{ fontFamily: "Inter_600SemiBold" }}>
            {line(pace, formatAmount)}
          </AppText>
        </Card>
      ) : null}

      {pace && !pace.done && pace.daysLeft > 0 ? (
        <Card testID="goal-plan" style={{ gap: 12 }}>
          <View style={[styles.row, { justifyContent: "space-between" }]}>
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{t("goal.plan_title")}</AppText>
            <GoalStatus pace={pace} money={formatAmount} />
          </View>
          <View style={styles.row}>
            <Stat label={t("goal.per_day")} value={formatAmount(pace.perDay)} strong />
            <Stat label={t("goal.days_left")} value={String(pace.daysLeft)} />
          </View>
          <AppText variant="bodySm" color="textSecondary">{t("goal.expected", { amount: formatAmount(pace.expected) })}</AppText>
        </Card>
      ) : null}

      {showForm ? (
        <Card testID="goal-form" style={{ gap: 12 }}>
          {!pace ? (
            <View style={[styles.row, { gap: 12 }]}>
              <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
                <Target size={22} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{t("goal.prompt_title")}</AppText>
                <AppText variant="bodySm" color="textSecondary">{t("goal.why")}</AppText>
              </View>
            </View>
          ) : null}
          <TextField
            testID="goal-input"
            label={t("goal.amount_label")}
            value={value}
            onChangeText={(v) => {
              setValue(v.replace(/\D/g, ""));
              setError(null);
            }}
            keyboardType="number-pad"
            error={error ?? undefined}
          />
          {suggestions.length ? (
            <View style={{ gap: 6 }}>
              <AppText variant="caption" color="textSecondary">
                {lastMonth > 0 ? t("goal.suggest_hint", { amount: formatAmount(lastMonth) }) : t("goal.suggest_hint_pace")}
              </AppText>
              <ChipGroup<string> wrap value={value} onChange={setValue} options={suggestions.map((n) => ({ value: String(n), label: formatAmount(n) }))} />
            </View>
          ) : null}
          <Button testID="goal-save" label={t("goal.save")} onPress={save} />
          {editing ? <Button variant="ghost" size="md" label={t("common.cancel")} onPress={() => setEditing(false)} /> : null}
        </Card>
      ) : (
        <View style={{ gap: 4 }}>
          <Button testID="goal-edit" variant="soft" label={t("goal.change")} onPress={() => { setValue(String(pace?.target ?? "")); setEditing(true); }} />
          <Button testID="goal-remove" variant="ghost" size="md" icon={Trash2} label={t("goal.remove")} onPress={remove} />
        </View>
      )}

      {history.length ? (
        <View style={{ gap: 8 }}>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold", marginTop: 4 }}>{t("goal.history_title")}</AppText>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {history.map((m, i) => {
              const target = targetFor(goal, m.month);
              const percent = target ? Math.round((m.sold / target) * 100) : null;
              const reached = percent !== null && percent >= 100;
              return (
                <View key={m.month} testID={`goal-month-${m.month}`} style={[styles.histRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}>
                  <View style={{ flex: 1 }}>
                    <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{monthLabel(m.month, tt)}</AppText>
                    <AppText variant="caption" color="textSecondary">
                      {target ? t("goal.history_of", { sold: formatAmount(m.sold), target: formatAmount(target) }) : formatAmount(m.sold)}
                    </AppText>
                  </View>
                  {percent === null ? (
                    <AppText variant="caption" color="textSecondary">{t("goal.history_none")}</AppText>
                  ) : (
                    <View style={[styles.pill, { backgroundColor: reached ? theme.colors.primarySoft : theme.colors.dangerSoft }]}>
                      <AppText variant="caption" color={reached ? "primary" : "danger"} style={{ fontFamily: "Inter_700Bold" }}>
                        {reached ? t("goal.history_reached") : `${percent} %`}
                      </AppText>
                    </View>
                  )}
                </View>
              );
            })}
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: strong ? theme.colors.primarySoft : theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
      <AppText variant="caption" color={strong ? "primary" : "textSecondary"}>{label}</AppText>
      <AppText variant="h2" color={strong ? "primary" : "text"} numberOfLines={1} adjustsFontSizeToFit>{value}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  barWrap: { borderRadius: 999, paddingHorizontal: 6 },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  stat: { flex: 1, padding: 12, gap: 2 },
  histRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
});
