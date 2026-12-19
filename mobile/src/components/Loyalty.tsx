import { Check, Gift } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import type { LoyaltyCard, LoyaltyProgram } from "@/domain/loyalty";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

/** Rangée de tampons : les achats déjà faits sont cochés, le dernier rond est le cadeau. */
export function LoyaltyStamps({ every, filled, size: maxSize = 28 }: { every: number; filled: number; size?: number }) {
  const theme = useTheme();
  // Jusqu'à 10 tampons par ligne : ils rétrécissent pour tenir dans la largeur.
  const [width, setWidth] = useState(0);
  const perRow = Math.min(every, 10);
  const fit = width > 0 ? Math.floor((width - 6 * (perRow - 1)) / perRow) : maxSize;
  const size = Math.max(14, Math.min(maxSize, fit));
  return (
    <View style={styles.stamps} accessibilityLabel={`${filled} / ${every}`} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {Array.from({ length: every }, (_, i) => {
        const done = i < filled;
        const gift = i === every - 1;
        return (
          <View
            key={i}
            style={[
              styles.stamp,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: done ? (gift ? theme.colors.danger : theme.colors.primary) : theme.colors.surfaceMuted,
                borderColor: gift ? theme.colors.danger : theme.colors.border,
              },
            ]}
          >
            {gift ? (
              <Gift size={size * 0.55} color={done ? "#FFFFFF" : theme.colors.danger} />
            ) : done ? (
              <Check size={size * 0.55} color={theme.colors.onPrimary} strokeWidth={3} />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Carte de fidélité d'un client : tampons et récompense disponible. */
export function LoyaltyCardView({ program, card, testID = "loyalty-card" }: { program: LoyaltyProgram; card: LoyaltyCard; testID?: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const ready = card.rewards > 0;
  return (
    <View
      testID={testID}
      style={[styles.card, { backgroundColor: ready ? theme.colors.dangerSoft : theme.colors.surface, borderRadius: theme.radius.lg, ...theme.shadow("sm") }]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("loyalty.card_title")}</AppText>
        <AppText variant="caption" color="textSecondary">
          {t("loyalty.rule_short", { count: program.every, reward: formatAmount(program.reward) })}
        </AppText>
      </View>
      <LoyaltyStamps every={program.every} filled={ready ? program.every : card.stamps} />
      <AppText variant="bodySm" color={ready ? "danger" : "textSecondary"} style={ready ? { fontFamily: "Inter_700Bold" } : undefined}>
        {ready
          ? t("loyalty.reward_ready", { count: card.rewards, reward: formatAmount(program.reward) })
          : t("loyalty.to_next", { count: card.toNext, reward: formatAmount(program.reward) })}
      </AppText>
    </View>
  );
}

/**
 * Bandeau de la vente quand un client est choisi : sa carte, et le bouton « Utiliser »
 * quand il a droit à sa récompense.
 */
export function LoyaltySaleBanner({ name, program, card, using, usable, onToggle }: {
  name: string;
  program: LoyaltyProgram;
  card: LoyaltyCard;
  using: boolean;
  /** Achat assez gros pour la récompense (la vente reste payante). */
  usable: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const ready = card.rewards > 0;
  const reward = formatAmount(program.reward);
  return (
    <View testID="loyalty-banner" style={[styles.banner, { backgroundColor: ready ? theme.colors.dangerSoft : theme.colors.surface, borderRadius: theme.radius.lg }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Gift size={20} color={ready ? theme.colors.danger : theme.colors.primary} />
        <AppText variant="bodySm" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
          {ready ? t("loyalty.sale_ready", { name, reward }) : t("loyalty.sale_progress", { name, stamps: card.stamps, every: program.every, count: card.toNext })}
        </AppText>
      </View>
      {!ready ? <LoyaltyStamps every={program.every} filled={card.stamps} size={18} /> : null}
      {ready && usable ? (
        <Tap
          testID="loyalty-use"
          accessibilityRole="switch"
          accessibilityState={{ checked: using }}
          onPress={onToggle}
          style={({ pressed }) => [
            styles.use,
            { borderColor: theme.colors.danger, backgroundColor: using ? theme.colors.danger : "transparent", opacity: pressed ? 0.8 : 1 },
          ]}
        >
          {using ? <Check size={16} color="#FFFFFF" strokeWidth={3} /> : null}
          <AppText variant="bodySm" style={{ fontFamily: "Inter_700Bold", color: using ? "#FFFFFF" : theme.colors.danger }}>
            {using ? t("loyalty.sale_used", { reward }) : t("loyalty.sale_use", { reward })}
          </AppText>
        </Tap>
      ) : ready ? (
        <AppText variant="caption" color="textSecondary">{t("loyalty.sale_too_small", { reward })}</AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stamps: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  stamp: { alignItems: "center", justifyContent: "center", borderWidth: 1 },
  card: { padding: 14, gap: 10 },
  banner: { padding: 12, gap: 8 },
  use: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, borderWidth: 1.5, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
});
