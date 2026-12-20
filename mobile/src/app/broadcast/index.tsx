import { router } from "expo-router";
import { Clock, Megaphone, Plus, UserCheck } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { AppText, Button, CampaignCard, Card, EmptyState, Notice, Screen } from "@/components";
import { useBroadcastCustomers, useCampaignEffects, useCampaigns } from "@/data/broadcast";
import { audienceOf, daysSinceLast, MIN_DAYS_BETWEEN, withoutConsent } from "@/domain/broadcast";
import { todayIso } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Messages clients : combien ont accepté, les messages préparés, et un nouveau message. */
export default function BroadcastScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const people = useBroadcastCustomers(shop.id);
  const list = useCampaigns(shop.id);
  const effects = useCampaignEffects(shop.id, list);
  const today = todayIso();
  const consenting = audienceOf(people, "all", today).length;
  const missing = withoutConsent(people);
  const since = daysSinceLast(list.map((c) => c.createdAt), today);

  return (
    <Screen
      title={t("broadcast.title")}
      back
      speech={t("broadcast.speech")}
      footer={<Button testID="broadcast-new" icon={Plus} label={t("broadcast.new")} onPress={() => router.push("/broadcast/new")} />}
    >
      <Card tone="primary" style={{ gap: 6 }}>
        <View style={styles.row}>
          <Megaphone size={22} color={theme.colors.onPrimary} />
          <AppText testID="broadcast-consenting" variant="h2" color="onPrimary" style={{ flex: 1 }}>
            {consenting > 0 ? t("broadcast.consenting", { count: consenting }) : t("broadcast.consenting_none")}
          </AppText>
        </View>
        {missing > 0 ? (
          <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.9 }}>{t("broadcast.without_consent", { count: missing })}</AppText>
        ) : null}
      </Card>
      <Button testID="broadcast-consent" variant="soft" size="md" icon={UserCheck} label={t("broadcast.manage_consent")} onPress={() => router.push("/broadcast/consent")} />

      {since !== null && since < MIN_DAYS_BETWEEN ? (
        <Notice tone="accentSoft" color="accentText" icon={Clock}>{since === 0 ? t("broadcast.too_soon_today") : t("broadcast.too_soon", { count: since })}</Notice>
      ) : null}

      {list.length === 0 ? (
        <EmptyState icon={Megaphone} title={t("broadcast.empty_title")} text={t("broadcast.empty_text")} />
      ) : (
        <>
          <AppText variant="h2">{t("broadcast.history")}</AppText>
          {list.map((c) => (
            <CampaignCard key={c.id} campaign={c} effect={effects.get(c.id)} onPress={() => router.push({ pathname: "/broadcast/[id]", params: { id: c.id } })} />
          ))}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
});
