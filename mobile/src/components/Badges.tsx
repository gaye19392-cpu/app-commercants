/** Badges : icônes, pastille et fête légère (confettis + vibration) quand un badge est gagné. */
import {
  Award,
  BookOpen,
  Boxes,
  CalendarCheck,
  GraduationCap,
  HandCoins,
  ReceiptText,
  ShoppingBag,
  TrendingUp,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Modal, StyleSheet, useWindowDimensions, View } from "react-native";

import type { BadgeCode, BadgeState } from "@/domain/badges";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { ProgressBar } from "./Debts";
import { Animation } from "./Motion";

export const BADGE_ICON: Record<BadgeCode, LucideIcon> = {
  first_sale: ShoppingBag,
  streak_7: CalendarCheck,
  sales_100: TrendingUp,
  expenses_10: ReceiptText,
  collector_5: HandCoins,
  stock_5: Boxes,
  first_lesson: BookOpen,
  all_lessons: GraduationCap,
  tontine: Award,
};

export function BadgeTile({ badge }: { badge: BadgeState }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const Icon = BADGE_ICON[badge.code];
  return (
    <View
      testID={`badge-${badge.code}`}
      accessible
      accessibilityLabel={`${t(`badges.${badge.code}.title`)}, ${badge.earned ? t("badges.earned") : t("badges.progress", { current: badge.current, target: badge.target })}`}
      style={{
        width: "47%",
        flexGrow: 1,
        padding: 12,
        gap: 6,
        borderRadius: theme.radius.lg,
        backgroundColor: badge.earned ? theme.colors.primarySoft : theme.colors.surface,
        borderWidth: 1,
        borderColor: badge.earned ? theme.colors.primary : theme.colors.border,
      }}
    >
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: badge.earned ? theme.colors.primary : theme.colors.surfaceMuted }}>
        <Icon size={22} color={badge.earned ? theme.colors.onPrimary : theme.colors.textSecondary} />
      </View>
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t(`badges.${badge.code}.title`)}</AppText>
      <AppText variant="caption" color="textSecondary">{t(`badges.${badge.code}.how`)}</AppText>
      {badge.earned ? (
        <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("badges.earned")}</AppText>
      ) : (
        <>
          <ProgressBar value={badge.ratio} />
          <AppText variant="caption" color="textSecondary">{t("badges.progress", { current: badge.current, target: badge.target })}</AppText>
        </>
      )}
    </View>
  );
}

const PIECES = 28;

/** Confettis qui tombent une fois (désactivés si « réduire les animations » est activé). */
export function Confetti() {
  const theme = useTheme();
  const { width, height } = useWindowDimensions();
  const [fall] = useState(() => new Animated.Value(0));
  const colors = [theme.colors.primary, theme.colors.accent, theme.colors.info, theme.colors.warning];
  const pieces = useMemo(
    () => Array.from({ length: PIECES }, (_, i) => ({ x: ((i * 37) % 100) / 100, delay: (i % 7) / 10, spin: (i % 2 ? 1 : -1) * (180 + i * 20), color: colors[i % colors.length]!, size: 6 + (i % 3) * 3 })),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      Animated.timing(fall, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    });
    return () => {
      cancelled = true;
    };
  }, [fall]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            left: p.x * width,
            top: -20,
            width: p.size,
            height: p.size * 1.6,
            borderRadius: 2,
            backgroundColor: p.color,
            opacity: fall.interpolate({ inputRange: [0, 0.85, 1], outputRange: [1, 1, 0] }),
            transform: [
              { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [0, height * (0.6 + p.delay)] }) },
              { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

/** Fenêtre de félicitations, affichée une seule fois par badge. */
export function BadgeCelebration({ codes, onClose }: { codes: BadgeCode[]; onClose: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const visible = codes.length > 0;
  useEffect(() => {
    if (visible) haptic.success();
  }, [visible]);
  if (!visible) return null;
  const first = codes[0]!;
  const Icon = BADGE_ICON[first];
  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <Confetti />
        <View testID="badge-celebration" style={{ width: "100%", maxWidth: 360, padding: 24, gap: 12, alignItems: "center", borderRadius: theme.radius.xl, backgroundColor: theme.colors.surface }}>
          <View style={{ alignItems: "center", justifyContent: "center" }}>
            {/* Fond de secours : visible même si l'animation ne se charge pas. */}
            <View style={{ position: "absolute", width: 96, height: 96, borderRadius: 48, backgroundColor: theme.colors.accentSoft }} />
            <Animation name="badge" size={150} />
            <View style={{ position: "absolute", width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.surface, alignItems: "center", justifyContent: "center" }}>
              <Icon size={24} color={theme.colors.accentText} />
            </View>
          </View>
          <AppText variant="h2" align="center">{t("badges.congrats")}</AppText>
          <AppText variant="bodyLg" align="center" style={{ fontFamily: "Inter_600SemiBold" }}>
            {codes.map((c) => t(`badges.${c}.title`)).join(" · ")}
          </AppText>
          <AppText align="center" color="textSecondary">{t(`badges.${first}.cheer`)}</AppText>
          <Button testID="badge-celebration-ok" label={t("badges.thanks")} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
