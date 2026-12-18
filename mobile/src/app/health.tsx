import { router } from "expo-router";
import { ChevronRight, Info } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText, healthMessage, HEALTH_ACTION, HEALTH_ICON, healthStatusColors, HealthStatusPill, Notice, Screen, ScoreRing } from "@/components";
import { useShopHealth } from "@/data/health";
import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/**
 * Santé de ma boutique : la note sur 100 et, pour chaque signal (bénéfice, marge, crédits,
 * stock, caisse, ventes notées), un état, un conseil et un raccourci pour agir.
 */
export default function HealthScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const health = useShopHealth(shopId);
  // Les signaux à corriger d'abord.
  const order = { bad: 0, watch: 1, none: 2, good: 3 } as const;
  const indicators = [...health.indicators].sort((a, b) => order[a.status] - order[b.status]);
  const speech = [t("health.speech"), ...indicators.map((i) => `${t(`health.${i.key}_title`)} : ${healthMessage(t, i)}`)].join(" ");

  return (
    <Screen title={t("health.title")} back speech={speech}>
      <View style={styles.head}>
        {health.score === null ? (
          <AppText variant="bodyMd" align="center">{t("health.empty")}</AppText>
        ) : (
          <>
            <ScoreRing value={health.score} label={`${t("health.title")} ${health.score} / 100`} />
            <AppText testID="health-score-level" variant="h2" align="center">{t(`health.level_${health.level}`)}</AppText>
          </>
        )}
      </View>

      <View style={{ gap: 10 }}>
        {indicators.map((i) => {
          const Icon = HEALTH_ICON[i.key];
          const { tone, color } = healthStatusColors(i.status);
          return (
            <Pressable
              key={i.key}
              testID={`health-${i.key}`}
              accessibilityRole="button"
              accessibilityLabel={`${t(`health.${i.key}_title`)}, ${t(`health.status_${i.status}`)}. ${healthMessage(t, i)}. ${t(`health.${i.key}_action`)}`}
              onPress={() => router.push(HEALTH_ACTION[i.key])}
              style={({ pressed }) => [styles.row, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
            >
              <View style={[styles.icon, { backgroundColor: theme.colors[tone] }]}>
                <Icon size={20} color={theme.colors[color === "textSecondary" ? "text" : color]} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.titleRow}>
                  <AppText variant="bodyMd" style={[styles.semi, { flex: 1 }]}>{t(`health.${i.key}_title`)}</AppText>
                  <HealthStatusPill status={i.status} />
                </View>
                <AppText variant="bodySm" color="textSecondary">{healthMessage(t, i)}</AppText>
                <View style={styles.action}>
                  <AppText variant="bodySm" color="primary" style={styles.semi}>{t(`health.${i.key}_action`)}</AppText>
                  <ChevronRight size={14} color={theme.colors.primary} />
                </View>
              </View>
            </Pressable>
          );
        })}
      </View>

      <Notice icon={Info} tone="surfaceMuted" color="textSecondary">{t("health.based_on")}</Notice>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: "center", gap: 8, paddingVertical: 4 },
  row: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 16 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  action: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 2 },
  semi: { fontFamily: "Inter_600SemiBold" },
});
