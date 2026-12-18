/** Composants du carnet de dettes (maquettes 14 à 16). */
import { CircleAlert, CircleCheck, Clock, type LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { DebtStatus } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

const LOOK: Record<DebtStatus, { icon: LucideIcon; color: keyof Colors }> = {
  late: { icon: CircleAlert, color: "danger" },
  partial: { icon: Clock, color: "accentText" },
  open: { icon: Clock, color: "info" },
  paid: { icon: CircleCheck, color: "primary" },
};

/** Statut avec icône ET texte (jamais la couleur seule). */
export function StatusBadge({ status }: { status: DebtStatus }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { icon: Icon, color } = LOOK[status];
  return (
    <View style={styles.badge} testID={`status-${status}`}>
      <Icon size={13} color={theme.colors[color]} />
      <AppText variant="caption" color={color}>{t(`status.${status}`)}</AppText>
    </View>
  );
}

export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?";
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const theme = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: theme.colors.primarySoft, alignItems: "center", justifyContent: "center" }}
    >
      <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{initials(name)}</AppText>
    </View>
  );
}

/** Ligne client de la liste des dettes. */
export function DebtRow({ name, amount, dueLabel, status, onPress, testID }: {
  name: string;
  amount: number;
  dueLabel: string;
  status: DebtStatus;
  onPress: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${formatAmount(amount)}, ${t(`status.${status}`)}, ${dueLabel}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
    >
      <Avatar name={name} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{name}</AppText>
        <AppText variant="bodySm" color="textSecondary">{dueLabel}</AppText>
        <StatusBadge status={status} />
      </View>
      <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(amount)}</AppText>
    </Tap>
  );
}

export function ProgressBar({ value, color = "primary" }: { value: number; color?: keyof Colors }) {
  const theme = useTheme();
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height: 8, borderRadius: 4, backgroundColor: theme.colors.border, overflow: "hidden" }}
    >
      <View style={{ width: `${pct * 100}%`, height: "100%", backgroundColor: theme.colors[color], borderRadius: 4 }} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
});
