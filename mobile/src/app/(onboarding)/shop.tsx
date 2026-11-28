import { Check } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, ErrorText, Notice, Screen, SelectField, TextField } from "@/components";
import type { ActivityType } from "@/api";
import { useBilingual, useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const ACTIVITIES: ActivityType[] = ["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"];

/** Écran 08 · Création de la boutique en 3 champs (fonctionne hors ligne). */
export default function ShopScreen() {
  const { t } = useTranslation();
  const bi = useBilingual();
  const ownerName = useSession((s) => s.profile?.fullName);
  const [name, setName] = useState(ownerName ? `Boutique ${ownerName.split(" ")[0]}` : "");
  const [activity, setActivity] = useState<ActivityType>("food");
  const [zone, setZone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!name.trim()) return setError(t("shop.name_required"));
    setBusy(true);
    setError(null);
    try {
      await useSession.getState().createShop({ name: name.trim(), activityType: activity, zone: zone.trim() || null });
      haptic.success();
      useSettings.getState().setOnboardingStep("done"); // la garde ouvre l'accueil
    } catch {
      haptic.error();
      setError(t("common.error_generic"));
    } finally {
      setBusy(false);
    }
  };

  const nameLabel = bi("shop.name");
  const activityLabel = bi("shop.activity");
  const zoneLabel = bi("shop.zone");
  return (
    <Screen
      title={t("shop.title")}
      speech={`${t("shop.heading")}. ${t("shop.name")}, ${t("shop.activity")}, ${t("shop.zone")}.`}
      footer={<Button testID="shop-create" label={t("shop.create")} onPress={() => void create()} loading={busy} />}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>
          {t("shop.last_step")}
        </AppText>
        <AppText variant="bodySm" color="primary">
          3 / 3
        </AppText>
      </View>
      <AppText variant="h2">{t("shop.heading")}</AppText>
      <TextField
        testID="shop-name"
        label={nameLabel.primary}
        secondary={nameLabel.secondary}
        value={name}
        onChangeText={setName}
        placeholder={t("shop.name_placeholder")}
        maxLength={80}
        autoCapitalize="words"
        returnKeyType="next"
      />
      <SelectField
        label={activityLabel.primary}
        secondary={activityLabel.secondary}
        value={activity}
        onChange={setActivity}
        options={ACTIVITIES.map((a) => ({ value: a, label: t(`activity.${a}`) }))}
      />
      <TextField
        testID="shop-zone"
        label={zoneLabel.primary}
        secondary={zoneLabel.secondary}
        value={zone}
        onChangeText={setZone}
        placeholder={t("shop.zone_placeholder")}
        maxLength={80}
        autoCapitalize="words"
        returnKeyType="done"
      />
      <Notice icon={Check}>{t("shop.editable")}</Notice>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
