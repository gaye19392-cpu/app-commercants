/** Objectif du mois : barre avec le rythme, carte de l'accueil, félicitations. */
import { router } from "expo-router";
import { ChevronRight, Target, TrendingDown, TrendingUp } from "lucide-react-native";
import { useEffect } from "react";
import { Modal, StyleSheet, View } from "react-native";

import type { GoalPace } from "@/domain/salesGoal";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Confetti } from "./Badges";
import { Button } from "./Button";
import { Tap } from "./Tap";

/** Barre de progression avec un trait « où je devrais en être aujourd'hui ». */
export function GoalBar({ pace, height = 12 }: { pace: GoalPace; height?: number }) {
  const theme = useTheme();
  const ahead = pace.gap >= 0 || pace.done;
  return (
    <View testID="goal-bar" style={{ height: height + 8, justifyContent: "center" }}>
      <View style={{ height, borderRadius: height, backgroundColor: theme.colors.surfaceMuted, overflow: "hidden" }}>
        <View style={{ width: `${Math.round(pace.ratio * 100)}%`, height, borderRadius: height, backgroundColor: ahead ? theme.colors.primary : theme.colors.danger }} />
      </View>
      {pace.expectedRatio > 0 && pace.expectedRatio < 1 && !pace.done ? (
        <View style={[styles.tick, { left: `${Math.round(pace.expectedRatio * 100)}%`, height: height + 8, backgroundColor: theme.colors.text }]} />
      ) : null}
    </View>
  );
}

/** Ligne « Encore … par jour » ou « Objectif atteint ». */
export function useGoalLine() {
  const { t } = useTranslation();
  return (pace: GoalPace, money: (n: number) => string) =>
    pace.done
      ? pace.sold > pace.target
        ? t("goal.done_line", { extra: money(pace.sold - pace.target) })
        : t("goal.done_exact")
      : pace.daysLeft === 0
        ? t("goal.missed_line", { left: money(pace.left) })
        : pace.daysLeft === 1
          ? t("goal.last_day", { left: money(pace.left) })
          : t("goal.left_line", { left: money(pace.left), perDay: money(pace.perDay), count: pace.daysLeft });
}

export function GoalStatus({ pace, money }: { pace: GoalPace; money: (n: number) => string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (pace.done || pace.daysLeft === 0) return null;
  const ahead = pace.gap >= 0;
  const Icon = ahead ? TrendingUp : TrendingDown;
  return (
    <View testID="goal-status" style={[styles.pill, { backgroundColor: ahead ? theme.colors.primarySoft : theme.colors.dangerSoft }]}>
      <Icon size={13} color={ahead ? theme.colors.primary : theme.colors.danger} />
      <AppText variant="caption" color={ahead ? "primary" : "danger"} style={{ fontFamily: "Inter_700Bold" }}>
        {Math.abs(pace.gap) < 100 ? t("goal.on_track") : t(ahead ? "goal.ahead" : "goal.behind", { amount: money(Math.abs(pace.gap)) })}
      </AppText>
    </View>
  );
}

/** Accueil : où en est l'objectif du mois, ou l'invitation à en fixer un. */
export function GoalHomeCard({ pace, money }: { pace: GoalPace | null; money: (n: number) => string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const line = useGoalLine();
  if (!pace) {
    return (
      <Tap
        testID="home-goal-prompt"
        accessibilityRole="button"
        onPress={() => router.push("/goal")}
        style={({ pressed }) => [styles.prompt, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
      >
        <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
          <Target size={20} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("goal.prompt_title")}</AppText>
          <AppText variant="caption" color="textSecondary">{t("goal.prompt_hint")}</AppText>
        </View>
        <ChevronRight size={18} color={theme.colors.textSecondary} />
      </Tap>
    );
  }
  return (
    <Tap
      testID="home-goal"
      accessibilityRole="button"
      onPress={() => router.push("/goal")}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.9 : 1, ...theme.shadow("sm") }]}
    >
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
          <Target size={20} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{t("goal.home_title")}</AppText>
          <AppText variant="caption" color="textSecondary">{t("goal.of", { sold: money(pace.sold), target: money(pace.target) })}</AppText>
        </View>
        <AppText variant="h2" color={pace.done ? "primary" : "text"}>{`${pace.percent} %`}</AppText>
      </View>
      <GoalBar pace={pace} />
      <View style={[styles.row, { gap: 8, flexWrap: "wrap" }]}>
        <AppText variant="bodySm" color={pace.done ? "primary" : "textSecondary"} style={{ flex: 1, minWidth: 180, fontFamily: pace.done ? "Inter_600SemiBold" : undefined }}>
          {line(pace, money)}
        </AppText>
        <GoalStatus pace={pace} money={money} />
      </View>
    </Tap>
  );
}

export function GoalCelebration({ visible, text, onClose }: { visible: boolean; text: string; onClose: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  useEffect(() => {
    if (visible) haptic.success();
  }, [visible]);
  if (!visible) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Confetti />
        <View testID="goal-celebration" style={[styles.sheet, { borderRadius: theme.radius.xl, backgroundColor: theme.colors.surface }]}>
          <View style={[styles.big, { backgroundColor: theme.colors.primarySoft }]}>
            <Target size={40} color={theme.colors.primary} />
          </View>
          <AppText variant="h2" align="center">{t("goal.celebrate_title")}</AppText>
          <AppText align="center" color="textSecondary">{text}</AppText>
          <Button testID="goal-celebration-ok" label={t("goal.celebrate_ok")} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  tick: { position: "absolute", width: 3, borderRadius: 2, marginLeft: -1 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  prompt: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  card: { padding: 16, gap: 10 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 24 },
  sheet: { width: "100%", maxWidth: 360, padding: 24, gap: 12, alignItems: "center" },
  big: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
});
