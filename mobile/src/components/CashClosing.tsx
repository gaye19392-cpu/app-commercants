/** Résultat d'une clôture de caisse : caisse juste, argent manquant ou en trop. */
import { CircleCheck, TriangleAlert, type LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { ClosingStatus } from "@/domain/cashClosing";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";

type T = ReturnType<typeof useTranslation>["t"];

export function closingStatusLabel(t: T, status: ClosingStatus, difference: number): string {
  if (status === "exact") return t("closing.exact");
  return status === "short" ? t("closing.short", { amount: formatAmount(-difference) }) : t("closing.over", { amount: formatAmount(difference) });
}

/** Couleur du résultat : vert si juste, rouge s'il manque de l'argent, neutre si en trop. */
export function closingStatusColors(status: ClosingStatus) {
  return status === "exact"
    ? ({ tone: "primarySoft", color: "primary" } as const)
    : status === "short"
      ? ({ tone: "dangerSoft", color: "danger" } as const)
      : ({ tone: "surfaceMuted", color: "text" } as const);
}

export function ClosingStatusCard({ status, difference, counted, expected }: { status: ClosingStatus; difference: number; counted: number; expected: number }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const Icon: LucideIcon = status === "exact" ? CircleCheck : TriangleAlert;
  const { tone, color } = closingStatusColors(status);
  return (
    <View testID={`closing-status-${status}`} style={[styles.status, { backgroundColor: theme.colors[tone], borderRadius: theme.radius.lg }]}>
      <Icon size={36} color={theme.colors[color]} />
      <AppText variant="h2" color={color} align="center">
        {closingStatusLabel(t, status, difference)}
      </AppText>
      <AppText variant="bodySm" color="textSecondary" align="center">
        {t("closing.counted_vs_expected", { counted: formatAmount(counted), expected: formatAmount(expected) })}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  status: { alignItems: "center", gap: 6, padding: 18 },
});
