import { router } from "expo-router";
import { Wifi } from "lucide-react-native";
import { useState } from "react";

import { Button, ErrorText, Notice, Screen, SelectField, TextField } from "@/components";
import type { ActivityType } from "@/api";
import { addShopError } from "@/domain/shops";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useSession } from "@/store/session";
import { syncNow } from "@/sync/controller";

const ACTIVITIES: ActivityType[] = ["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"];

/** Nouvelle boutique sur le même compte : 3 champs, comme à l'inscription. Elle s'ouvre tout de suite. */
export default function NewShopScreen() {
  const { t } = useTranslation();
  const demo = useSession((s) => s.demo);
  const current = useSession((s) => s.shop);
  const [name, setName] = useState("");
  const [activity, setActivity] = useState<ActivityType>(current?.activityType ?? "food");
  const [zone, setZone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async () => {
    if (!name.trim()) return setError(t("shop.name_required"));
    setBusy(true);
    setError(null);
    try {
      await useSession.getState().addShop({ name: name.trim(), activityType: activity, zone: zone.trim() || null });
      haptic.success();
      void syncNow();
      router.dismissTo("/");
    } catch (e) {
      haptic.error();
      const code = addShopError(e);
      setError(t(code === "generic" ? "common.error_generic" : `shops.${code}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t("shops.new_title")}
      back
      speech={`${t("shops.new_title")}. ${t("shop.name")}, ${t("shop.activity")}, ${t("shop.zone")}.`}
      footer={<Button testID="shop-add-save" label={t("shops.create")} onPress={() => void create()} loading={busy} />}
    >
      <TextField
        testID="shop-add-name"
        label={t("shop.name")}
        value={name}
        onChangeText={(v) => {
          setName(v);
          setError(null);
        }}
        placeholder={t("shops.name_placeholder")}
        maxLength={80}
        autoCapitalize="words"
        returnKeyType="next"
      />
      <SelectField
        label={t("shop.activity")}
        value={activity}
        onChange={setActivity}
        options={ACTIVITIES.map((a) => ({ value: a, label: t(`activity.${a}`) }))}
      />
      <TextField
        testID="shop-add-zone"
        label={t("shop.zone")}
        value={zone}
        onChangeText={setZone}
        placeholder={t("shop.zone_placeholder")}
        maxLength={80}
        autoCapitalize="words"
        returnKeyType="done"
      />
      <Notice>{t("shops.new_hint")}</Notice>
      {demo ? null : <Notice icon={Wifi}>{t("shops.need_internet_hint")}</Notice>}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
