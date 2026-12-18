import { router } from "expo-router";
import { CircleDollarSign, ClipboardList, Landmark, Package, Users, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, BigActionButton, Button, OnboardingFrame } from "@/components";
import { useBilingual, useTranslation } from "@/i18n";
import { useSession } from "@/store/session";
import { useSettings, type MainDifficulty } from "@/store/settings";

const OPTIONS: { value: MainDifficulty; icon: LucideIcon }[] = [
  { value: "debts", icon: ClipboardList },
  { value: "profit", icon: CircleDollarSign },
  { value: "stock", icon: Package },
  { value: "customers", icon: Users },
  { value: "financing", icon: Landmark },
];

/** Écran 06 · Plus grande difficulté : personnalise l'écran d'accueil (question 12). */
export default function DifficultyScreen() {
  const { t } = useTranslation();
  const bi = useBilingual();
  const [choice, setChoice] = useState<MainDifficulty | null>(useSettings.getState().mainDifficulty);
  const rows = [OPTIONS.slice(0, 2), OPTIONS.slice(2, 4), OPTIONS.slice(4)];
  return (
    <OnboardingFrame
      step={4}
      title={t("difficulty.title")}
      speech={`${t("difficulty.heading")} ${OPTIONS.map((o) => t(`difficulty.${o.value}`)).join(", ")}.`}
      footer={
        <Button
          testID="difficulty-continue"
          label={t("common.continue")}
          disabled={!choice}
          onPress={() => {
            if (!choice) return;
            useSession.getState().updatePreferences({ mainDifficulty: choice });
            useSettings.getState().setOnboardingStep("tutorial");
            router.replace("/tutorial");
          }}
        />
      }
    >
      <View style={{ gap: 4 }}>
        <AppText variant="h2">{t("difficulty.heading")}</AppText>
        <AppText color="textSecondary">{t("difficulty.subtitle")}</AppText>
      </View>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12 }}>
          {row.map((o) => {
            const label = bi(`difficulty.${o.value}`);
            return (
              <BigActionButton
                key={o.value}
                testID={`difficulty-${o.value}`}
                icon={o.icon}
                label={label.primary}
                secondary={label.secondary}
                selected={choice === o.value}
                onPress={() => setChoice(o.value)}
              />
            );
          })}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </OnboardingFrame>
  );
}
