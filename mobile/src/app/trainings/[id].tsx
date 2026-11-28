import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { Pause, Play, SkipBack, SkipForward } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, View } from "react-native";

import { AppText, Button, Card, Notice, ProgressBar, Screen } from "@/components";
import { createLessonPlayer, lessonById, resumeAt } from "@/domain/trainings";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { voice } from "@/lib/voice";
import { useLearning } from "@/store/learning";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

/** Écoute d'une leçon, paragraphe par paragraphe ; reprend là où on s'était arrêté. */
export default function LessonScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lesson = lessonById(id);
  const saved = useLearning((s) => s.lessons[id]);
  const language = useSettings((s) => s.language);
  const [state, setState] = useState(() => ({ index: lesson ? resumeAt(lesson, saved) : 0, playing: false }));
  const [finished, setFinished] = useState(false);

  const player = useMemo(
    () =>
      lesson
        ? createLessonPlayer({
            speaker: voice,
            paragraphs: lesson.paragraphs,
            start: state.index,
            onChange: (s) => {
              setState(s);
              useLearning.getState().savePosition(lesson.id, s.index);
            },
            onFinish: () => {
              useLearning.getState().complete(lesson.id);
              setFinished(true);
              haptic.success();
            },
          })
        : null,
    [lesson?.id], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => () => player?.stop(), [player]);
  // Quitter l'écran arrête la lecture.
  useFocusEffect(useCallback(() => () => player?.pause(), [player]));

  if (!lesson || !player) return <Screen title={t("trainings.title")} back>{null}</Screen>;
  const total = lesson.paragraphs.length;

  return (
    <Screen
      title={lesson.title}
      back
      subtitle={null}
      footer={
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 24 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("trainings.previous")} onPress={() => player.goTo(state.index - 1)} hitSlop={12}>
            <SkipBack size={28} color={theme.colors.text} />
          </Pressable>
          <Pressable
            testID="lesson-play"
            accessibilityRole="button"
            accessibilityLabel={t(state.playing ? "trainings.pause" : "trainings.play")}
            onPress={() => {
              setFinished(false);
              if (state.playing) player.pause();
              else player.play();
            }}
            style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center" }}
          >
            {state.playing ? <Pause size={32} color={theme.colors.onPrimary} /> : <Play size={32} color={theme.colors.onPrimary} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t("trainings.next")} onPress={() => player.goTo(state.index + 1)} hitSlop={12}>
            <SkipForward size={28} color={theme.colors.text} />
          </Pressable>
        </View>
      }
    >
      <AppText variant="caption" color="textSecondary">
        {t("trainings.paragraph", { n: state.index + 1, total })} · {t("trainings.minutes", { count: lesson.minutes })}
      </AppText>
      <ProgressBar value={(finished ? total : state.index) / total} />
      {language === "wo" ? <Notice>{t("trainings.wolof_soon")}</Notice> : null}
      {lesson.paragraphs.map((p, i) => (
        <Pressable key={i} accessibilityRole="button" onPress={() => player.goTo(i)}>
          <AppText
            variant="bodyLg"
            color={i === state.index ? "text" : "textSecondary"}
            style={{
              padding: 12,
              borderRadius: 12,
              backgroundColor: i === state.index ? theme.colors.primarySoft : "transparent",
              lineHeight: 26,
            }}
          >
            {p}
          </AppText>
        </Pressable>
      ))}
      <Card style={{ backgroundColor: theme.colors.accentSoft }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("trainings.takeaway")}</AppText>
        <AppText>{lesson.takeaway}</AppText>
      </Card>
      {finished ? <Notice>{t("trainings.finished")}</Notice> : null}
      {finished ? <Button variant="soft" label={t("trainings.listen_again")} onPress={() => { setFinished(false); player.goTo(0); player.play(); }} /> : null}
    </Screen>
  );
}
