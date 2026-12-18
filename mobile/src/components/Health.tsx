/** « Santé de ma boutique » : messages, pastilles d'état et carte de l'accueil. */
import { router, type Href } from "expo-router";
import {
  CalendarCheck,
  ChevronRight,
  HandCoins,
  Package,
  Percent,
  TrendingUp,
  Vault,
  type LucideIcon,
} from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { Health, HealthKey, HealthStatus, Indicator } from "@/domain/health";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { ScoreRing } from "./ScoreRing";
import { Tap } from "./Tap";

type T = ReturnType<typeof useTranslation>["t"];

export const HEALTH_ICON: Record<HealthKey, LucideIcon> = {
  profit: TrendingUp,
  margin: Percent,
  debts: HandCoins,
  stock: Package,
  cash: Vault,
  regularity: CalendarCheck,
};

/** Où agir pour chaque signal. */
export const HEALTH_ACTION: Record<HealthKey, Href> = {
  profit: "/reports",
  margin: "/stock",
  debts: "/debts",
  stock: "/stock",
  cash: "/cash-closing",
  regularity: "/sale/new",
};

const AMOUNTS = new Set(["result", "sales", "expenses", "previous", "amount", "late"]);

/** Message d'un signal, chiffres mis en forme (montants en F). */
export function healthMessage(t: T, i: Indicator): string {
  const values = Object.fromEntries(Object.entries(i.values).map(([k, v]) => [k, AMOUNTS.has(k) ? formatAmount(k === "result" ? Math.abs(v) : v) : String(v)]));
  // Personne ne doit rien : message dédié plutôt que « 0 F à encaisser ».
  const status = i.key === "debts" && i.values.amount === 0 ? "none" : i.status;
  return t(`health.${i.key}_${status}`, values);
}

export function healthStatusColors(status: HealthStatus): { tone: keyof Colors; color: keyof Colors } {
  switch (status) {
    case "good":
      return { tone: "primarySoft", color: "primary" };
    case "watch":
      return { tone: "surfaceMuted", color: "text" };
    case "bad":
      return { tone: "dangerSoft", color: "danger" };
    default:
      return { tone: "surfaceMuted", color: "textSecondary" };
  }
}

export function HealthStatusPill({ status }: { status: HealthStatus }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { tone, color } = healthStatusColors(status);
  return (
    <View style={[styles.pill, { backgroundColor: theme.colors[tone] }]} testID={`health-pill-${status}`}>
      <AppText variant="caption" color={color} style={styles.semi}>
        {t(`health.status_${status}`)}
      </AppText>
    </View>
  );
}

/** Carte de l'accueil : la note, le niveau et le conseil le plus utile. */
export function HealthCard({ health }: { health: Health }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const level = health.level ? t(`health.level_${health.level}`) : "";
  const tip = health.tip ? healthMessage(t, health.tip) : t("health.card_all_good");
  return (
    <Tap
      testID="home-health"
      accessibilityRole="button"
      accessibilityLabel={`${t("health.title")}, ${health.score ?? ""} / 100, ${level}. ${tip}`}
      onPress={() => router.push("/health")}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
    >
      {health.score === null ? (
        <View style={[styles.emptyIcon, { backgroundColor: theme.colors.primarySoft }]}>
          <TrendingUp size={24} color={theme.colors.primary} />
        </View>
      ) : (
        <ScoreRing value={health.score} size={64} compact label={`${t("health.title")} ${health.score} / 100`} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="caption" color="textSecondary">{t("health.title")}</AppText>
        {health.score === null ? (
          <AppText variant="bodySm">{t("health.empty")}</AppText>
        ) : (
          <>
            <AppText variant="bodyLg" style={styles.bold} testID="health-level">{level}</AppText>
            <AppText variant="bodySm" color="textSecondary" numberOfLines={2}>{tip}</AppText>
          </>
        )}
      </View>
      <ChevronRight size={18} color={theme.colors.textSecondary} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center" },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
