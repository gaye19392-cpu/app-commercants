/** Composants du carnet de dettes (maquettes 14 à 16). */
import { CircleAlert, CircleCheck, Clock, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import type { DebtStatus } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { useReduceMotion } from "./Motion";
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

/** Teintes d'avatar : toujours la même pour un même nom, pour reconnaître le client d'un coup d'œil. */
const AVATAR_TONES = [
  { bg: "primarySoft", fg: "primary" },
  { bg: "surfaceMuted", fg: "text" },
] as const;
const ORANGE = { bg: "#FDEFD9", fg: "#A85A00" };

function avatarTone(name: string): { bg: string; fg: string } | (typeof AVATAR_TONES)[number] {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % 5 === 4 ? ORANGE : AVATAR_TONES[h % 2]!;
}

export function Avatar({ name, size = 40, alert = false }: { name: string; size?: number; alert?: boolean }) {
  const theme = useTheme();
  const tone = avatarTone(name);
  const bg = tone.bg in theme.colors ? theme.colors[tone.bg as keyof Colors] : tone.bg;
  const fg = tone.fg in theme.colors ? theme.colors[tone.fg as keyof Colors] : tone.fg;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center" }}
    >
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold", color: fg }}>{initials(name)}</AppText>
      {alert ? <View style={[styles.alertDot, { backgroundColor: theme.colors.danger, borderColor: theme.colors.surface }]} /> : null}
    </View>
  );
}

const PILL: Record<DebtStatus, { bg: keyof Colors; fg: keyof Colors }> = {
  late: { bg: "dangerSoft", fg: "danger" },
  partial: { bg: "surfaceMuted", fg: "text" },
  open: { bg: "surfaceMuted", fg: "textSecondary" },
  paid: { bg: "primarySoft", fg: "primary" },
};

/** Statut en pastille colorée, avec icône ET texte. */
export function StatusPill({ status }: { status: DebtStatus }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { icon: Icon } = LOOK[status];
  const look = PILL[status];
  return (
    <View style={[styles.pill, { backgroundColor: theme.colors[look.bg] }]} testID={`status-${status}`}>
      <Icon size={12} color={theme.colors[look.fg]} />
      <AppText variant="caption" color={look.fg} style={{ fontFamily: "Inter_600SemiBold", fontSize: 11.5, lineHeight: 15 }}>
        {t(`status.${status}`)}
      </AppText>
    </View>
  );
}

/** Carte client de la liste des dettes : avatar, nom, statut, échéance, reste et part déjà remboursée. */
export function DebtRow({ name, amount, initial, dueLabel, status, onPress, testID }: {
  name: string;
  amount: number;
  /** Montant de départ des dettes en cours : affiche la barre « déjà remboursé ». */
  initial?: number;
  dueLabel: string;
  status: DebtStatus;
  onPress: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const start = Math.max(initial ?? amount, amount);
  const repaid = start > 0 ? (start - amount) / start : 1;
  const pct = Math.round(repaid * 100);
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${formatAmount(amount)}, ${t(`status.${status}`)}, ${dueLabel}${amount > 0 ? `, ${t("debts.repaid", { pct })}` : ""}`}
      onPress={onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
    >
      <View style={styles.row}>
        <Avatar name={name} size={44} alert={status === "late"} />
        <View style={{ flex: 1, gap: 4 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{name}</AppText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <StatusPill status={status} />
            <AppText variant="caption" color={status === "late" ? "danger" : "textSecondary"} numberOfLines={1}>{dueLabel}</AppText>
          </View>
        </View>
        <AppText variant="bodyLg" color={status === "late" ? "danger" : "text"} style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(amount)}</AppText>
      </View>
      {amount > 0 ? (
        <View style={styles.repaid}>
          <View style={{ flex: 1 }}>
            <ProgressBar value={repaid} color={status === "late" ? "danger" : "primary"} height={6} />
          </View>
          <AppText variant="caption" color="textSecondary" style={{ minWidth: 92, textAlign: "right" }}>{t("debts.repaid", { pct })}</AppText>
        </View>
      ) : null}
    </Tap>
  );
}

/** Barre de progression qui se remplit en douceur. */
export function ProgressBar({ value, color = "primary", height = 8 }: { value: number; color?: keyof Colors; height?: number }) {
  const theme = useTheme();
  const reduce = useReduceMotion();
  const pct = Math.max(0, Math.min(1, value));
  const [fill] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) fill.setValue(pct);
    else Animated.timing(fill, { toValue: pct, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [fill, pct, reduce]);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, borderRadius: height / 2, backgroundColor: theme.colors.border, overflow: "hidden" }}
    >
      <Animated.View
        style={{
          width: "100%",
          height: "100%",
          backgroundColor: theme.colors[color],
          borderRadius: height / 2,
          transformOrigin: "left",
          transform: [{ scaleX: fill }],
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 4 },
  card: { padding: 14, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  repaid: { flexDirection: "row", alignItems: "center", gap: 10 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  alertDot: { position: "absolute", top: -1, right: -1, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
});
