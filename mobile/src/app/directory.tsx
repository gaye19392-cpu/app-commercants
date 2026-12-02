import { ExternalLink, MapPin, Search } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";

import { AppText, BrandIcon, Button, Card, ChipGroup, EmptyState, ErrorText, Screen } from "@/components";
import { api, ApiError, type ActivityType, type DirectoryEntry } from "@/api";
import { useTranslation } from "@/i18n";
import { currentPosition } from "@/lib/location";

type ActivityFilter = "all" | ActivityType;
const ACTIVITIES: ActivityType[] = ["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"];
const RADII = ["1", "5", "20"] as const;

/** Module 6 · Annuaire : commerçants proches, par activité et distance. */
export default function DirectoryScreen() {
  const { t } = useTranslation();
  const [activity, setActivity] = useState<ActivityFilter>("all");
  const [radius, setRadius] = useState<(typeof RADII)[number]>("5");
  const [results, setResults] = useState<DirectoryEntry[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    setBusy(true);
    setError(null);
    try {
      const pos = await currentPosition();
      if (!pos) return setError(t("directory.need_location"));
      setResults(
        await api.directory({ lat: pos.latitude, lng: pos.longitude, radiusKm: Number(radius), activity: activity === "all" ? null : activity }),
      );
    } catch (e) {
      setError(t(e instanceof ApiError && e.retryable ? "directory.need_internet" : "common.error_generic"));
    } finally {
      setBusy(false);
    }
  };

  const activityOptions = [{ value: "all" as const, label: t("directory.all") }, ...ACTIVITIES.map((a) => ({ value: a, label: t(`activity.${a}`) }))];
  return (
    <Screen
      title={t("directory.title")}
      back
      subtitle={null}
      speech={t("directory.speech")}
      footer={<Button testID="directory-search" icon={Search} label={t("directory.search")} loading={busy} onPress={() => void search()} />}
    >
      <AppText color="textSecondary">{t("directory.intro")}</AppText>
      <ChipGroup<ActivityFilter> wrap value={activity} onChange={setActivity} options={activityOptions} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("directory.radius")}</AppText>
      <ChipGroup value={radius} onChange={setRadius} options={RADII.map((r) => ({ value: r, label: `${r} km` }))} />
      <ErrorText>{error}</ErrorText>
      {results && results.length === 0 ? <EmptyState icon={MapPin} title={t("directory.empty")} text={t("directory.intro")} /> : null}
      {results?.map((r) => (
        <Card key={r.url} testID={`directory-${r.name}`}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <AppText variant="bodyLg" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>{r.name}</AppText>
            <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>
              {t("directory.distance", { km: r.distance_km.toLocaleString("fr-FR") })}
            </AppText>
          </View>
          <AppText variant="bodySm" color="textSecondary">{[r.activity_label, r.place].filter(Boolean).join(" · ")}</AppText>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <View style={{ flex: 1 }}>
              <Button variant="soft" size="md" icon={ExternalLink} label={t("directory.see")} onPress={() => void Linking.openURL(r.url)} />
            </View>
            {r.whatsapp_url ? (
              <View style={{ flex: 1 }}>
                <Button size="md" leading={<BrandIcon brand="whatsapp" size={24} />} label={t("directory.contact")} onPress={() => void Linking.openURL(r.whatsapp_url!)} />
              </View>
            ) : null}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
