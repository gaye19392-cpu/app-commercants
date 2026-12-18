import { router } from "expo-router";
import { useState } from "react";
import { Image, Pressable, View } from "react-native";

import { AppText, Button, OnboardingFrame } from "@/components";
import { useTranslation } from "@/i18n";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

const PAGES = [
  { key: "sale", image: require("../../../assets/illustrations/tutorial-sale.png") },
  { key: "debts", image: require("../../../assets/illustrations/tutorial-debts.png") },
  { key: "offline", image: require("../../../assets/illustrations/tutorial-offline.png") },
] as const;

/** Écrans 07A, 07B, 07C · Tutoriel illustré en 3 écrans. */
export default function TutorialScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const [index, setIndex] = useState(0);
  const page = PAGES[index]!;
  const last = index === PAGES.length - 1;
  const finish = () => {
    useSettings.getState().setOnboardingStep("shop");
    router.replace("/shop");
  };
  const title = t(`tutorial.${page.key}_title`);
  const text = t(`tutorial.${page.key}_text`);
  return (
    <OnboardingFrame
      step={5}
      title={t("tutorial.title")}
      action={
        <Pressable accessibilityRole="button" onPress={finish} hitSlop={8} testID="tutorial-skip" style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)" }}>
          <AppText variant="caption" style={{ color: "#FFFFFF", fontFamily: "Inter_600SemiBold" }}>
            {t("common.skip")} →
          </AppText>
        </Pressable>
      }
      speech={`${title}. ${text}`}
      footer={
        <Button
          testID="tutorial-next"
          label={last ? t("tutorial.start") : t("common.next")}
          onPress={() => (last ? finish() : setIndex(index + 1))}
        />
      }
    >
      <Image
        source={page.image}
        accessibilityIgnoresInvertColors
        resizeMode="cover"
        style={{ width: "100%", aspectRatio: 1.15, borderRadius: theme.radius.lg }}
      />
      <AppText variant="h1">{title}</AppText>
      <AppText color="textSecondary">{text}</AppText>
      <View style={{ flexDirection: "row", gap: 6, justifyContent: "center" }} accessibilityLabel={`${index + 1} / 3`}>
        {PAGES.map((p, i) => (
          <View
            key={p.key}
            style={{
              width: 8,
              height: 8,
              borderRadius: 4,
              backgroundColor: i === index ? theme.colors.primary : theme.colors.border,
            }}
          />
        ))}
      </View>
    </OnboardingFrame>
  );
}
