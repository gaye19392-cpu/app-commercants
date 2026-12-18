import { router } from "expo-router";
import { Image as ImageIcon, Keyboard, Mic } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, ChoiceCard, OnboardingFrame } from "@/components";
import { useBilingual, useTranslation } from "@/i18n";
import { useSession } from "@/store/session";
import { useSettings, type UsageMode } from "@/store/settings";

/** Écran 05 · Mode d'utilisation (images et gros boutons par défaut). */
export default function UsageModeScreen() {
  const { t } = useTranslation();
  const bi = useBilingual();
  const [mode, setMode] = useState<UsageMode>(useSettings.getState().usageMode);
  const options = [
    { value: "icons" as const, icon: ImageIcon, key: "usageMode.icons" },
    { value: "voice" as const, icon: Mic, key: "usageMode.voice" },
    { value: "text" as const, icon: Keyboard, key: "usageMode.text" },
  ];
  return (
    <OnboardingFrame
      step={4}
      title={t("usageMode.title")}
      speech={`${t("usageMode.heading")} ${options.map((o) => t(o.key)).join(", ")}.`}
      footer={
        <Button
          testID="usage-continue"
          label={t("common.continue")}
          onPress={() => {
            useSession.getState().updatePreferences({ usageMode: mode });
            useSettings.getState().setOnboardingStep("difficulty");
            router.replace("/difficulty");
          }}
        />
      }
    >
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{t("usageMode.heading")}</AppText>
        <AppText color="textSecondary">{t("usageMode.subtitle")}</AppText>
      </View>
      {options.map((o) => {
        const label = bi(o.key);
        return (
          <ChoiceCard
            key={o.value}
            testID={`usage-${o.value}`}
            icon={o.icon}
            title={label.primary}
            secondary={label.secondary}
            badge={o.value === "icons" ? t("usageMode.recommended") : undefined}
            selected={mode === o.value}
            onPress={() => setMode(o.value)}
            voiceText={label.primary}
          />
        );
      })}
    </OnboardingFrame>
  );
}
