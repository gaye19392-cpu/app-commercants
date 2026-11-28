import { router } from "expo-router";
import { Banknote, BookOpen, Calculator, CheckCircle2, HandCoins, Package, ShieldCheck, type LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { AppText, Card, ProgressBar, Screen } from "@/components";
import { completedCount, lessonRatio, LESSONS, type LessonCategory } from "@/domain/trainings";
import { useTranslation } from "@/i18n";
import { useLearning } from "@/store/learning";
import { useTheme } from "@/theme";

export const CATEGORY_ICON: Record<LessonCategory, LucideIcon> = {
  money: Banknote,
  profit: Calculator,
  credit: HandCoins,
  stock: Package,
  safety: ShieldCheck,
};

/** Module 10 · Formations audio : leçons courtes, écoutables sans internet. */
export default function TrainingsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const progress = useLearning((s) => s.lessons);
  const done = completedCount(progress);

  return (
    <Screen title={t("trainings.title")} back subtitle={null} speech={t("trainings.speech")}>
      <AppText color="textSecondary">{t("trainings.intro")}</AppText>
      <Card>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
          {t("trainings.done_count", { done, total: LESSONS.length })}
        </AppText>
        <View style={{ marginTop: 8 }}>
          <ProgressBar value={done / LESSONS.length} />
        </View>
      </Card>
      {LESSONS.map((lesson) => {
        const Icon = CATEGORY_ICON[lesson.category];
        const p = progress[lesson.id];
        const ratio = lessonRatio(lesson, p);
        return (
          <Card
            key={lesson.id}
            testID={`lesson-${lesson.id}`}
            accessibilityLabel={lesson.title}
            onPress={() => router.push({ pathname: "/trainings/[id]", params: { id: lesson.id } })}
            style={{ flexDirection: "row", gap: 12, alignItems: "center" }}
          >
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
              <Icon size={22} color={theme.colors.primary} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{lesson.title}</AppText>
              <AppText variant="caption" color="textSecondary">
                {t("trainings.minutes", { count: lesson.minutes })}
                {p?.done ? "" : ratio > 0 ? ` · ${t("trainings.in_progress")}` : ""}
              </AppText>
              {ratio > 0 && !p?.done ? <ProgressBar value={ratio} /> : null}
            </View>
            {p?.done ? <CheckCircle2 size={22} color={theme.colors.primary} accessibilityLabel={t("trainings.done")} /> : <BookOpen size={20} color={theme.colors.textSecondary} />}
          </Card>
        );
      })}
    </Screen>
  );
}
