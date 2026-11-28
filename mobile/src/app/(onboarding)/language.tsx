import { router } from "expo-router";
import { Landmark, MessageSquare } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, ChoiceCard, Screen } from "@/components";
import { applyLanguage, useTranslation } from "@/i18n";
import { useSettings, type Language } from "@/store/settings";
import { useTheme } from "@/theme";

/** Écran 01 · Choix de la langue (Figma). */
export default function LanguageScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const current = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  const [choice, setChoice] = useState<Language>(current ?? "fr");

  const choose = (language: Language) => {
    setChoice(language);
    applyLanguage(language); // l'écran change de langue tout de suite
  };

  const options: { value: Language; title: string; secondary: string }[] = [
    { value: "fr", title: t("language.fr"), secondary: "[wolof]" },
    { value: "wo", title: t("language.wo"), secondary: "[wolof]" },
    { value: "both", title: t("language.both"), secondary: t("language.both_hint") },
  ];

  return (
    <Screen
      title={t("language.title")}
      speech={`${t("language.heading")}. ${options.map((o) => o.title).join(", ")}.`}
      footer={
        <Button
          testID="language-continue"
          label={t("common.continue")}
          onPress={() => {
            setLanguage(choice);
            router.replace("/sign-in");
          }}
        />
      }
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.primary,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Landmark size={26} color={theme.colors.onPrimary} />
      </View>
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{t("language.heading")}</AppText>
        <AppText color="textSecondary">{t("language.subtitle")}</AppText>
      </View>
      {options.map((o) => (
        <ChoiceCard
          key={o.value}
          testID={`language-${o.value}`}
          icon={MessageSquare}
          title={o.title}
          secondary={o.value === "both" ? o.secondary : null}
          selected={choice === o.value}
          onPress={() => choose(o.value)}
          voiceText={o.title}
        />
      ))}
    </Screen>
  );
}
