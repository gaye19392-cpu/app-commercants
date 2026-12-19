/** Équipe : pastille de rôle, ligne d'employé, invitation en attente. */
import { BellRing, Crown, Share2, ShieldCheck, ShoppingCart, ShieldAlert, X, type LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { InviteOut, ShopRole } from "@/api";
import { daysLeft, type CreditStatus } from "@/domain/staff";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Avatar } from "./Debts";
import { Notice } from "./Misc";
import { Tap } from "./Tap";

export const ROLE_ICON: Record<ShopRole, LucideIcon> = { owner: Crown, manager: ShieldCheck, seller: ShoppingCart };
const ROLE_LOOK: Record<ShopRole, { bg: keyof Colors; fg: keyof Colors }> = {
  owner: { bg: "accentSoft", fg: "accentText" },
  manager: { bg: "infoSoft", fg: "info" },
  seller: { bg: "primarySoft", fg: "primary" },
};

export function RolePill({ role }: { role: ShopRole }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const Icon = ROLE_ICON[role];
  const look = ROLE_LOOK[role];
  return (
    <View style={[styles.pill, { backgroundColor: theme.colors[look.bg] }]} testID={`role-${role}`}>
      <Icon size={12} color={theme.colors[look.fg]} strokeWidth={2.4} />
      <AppText variant="caption" color={look.fg} style={styles.pillText}>
        {t(`staff.role_${role}`)}
      </AppText>
    </View>
  );
}

/** Une personne de l'équipe et ses ventes du jour. */
export function MemberRow({
  name,
  role,
  detail,
  salesToday,
  salesCount,
  onPress,
  testID,
}: {
  name: string;
  role: ShopRole;
  detail?: string | null;
  salesToday: number;
  salesCount: number;
  onPress?: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const sales = salesCount > 0 ? t("shops.sales_today", { count: salesCount }) : t("shops.no_sale_today");
  return (
    <Tap
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={`${name}, ${t(`staff.role_${role}`)}, ${sales}, ${formatAmount(salesToday)}`}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") },
      ]}
    >
      <Avatar name={name} size={46} />
      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText variant="bodyMd" style={[styles.semi, { flexShrink: 1 }]} numberOfLines={1}>
            {name}
          </AppText>
          <RolePill role={role} />
        </View>
        {detail ? (
          <AppText variant="caption" color="textSecondary" numberOfLines={1}>
            {detail}
          </AppText>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText variant="caption" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>
            {sales}
          </AppText>
          <AppText variant="bodyLg" style={styles.bold}>
            {formatAmount(salesToday)}
          </AppText>
        </View>
      </View>
    </Tap>
  );
}

/** Invitation pas encore utilisée : le code à donner, le partager ou l'annuler. */
export function InviteRow({ invite, onShare, onCancel }: { invite: InviteOut; onShare: () => void; onCancel: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const days = daysLeft(invite.expires_at);
  return (
    <View
      testID={`invite-${invite.code}`}
      style={[styles.row, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.colors.border }]}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText variant="bodyMd" style={[styles.semi, { flexShrink: 1 }]} numberOfLines={1}>
            {invite.name}
          </AppText>
          <RolePill role={invite.role} />
        </View>
        <AppText variant="h2" style={styles.code} accessibilityLabel={t("staff.code_a11y", { code: invite.code.split("").join(" ") })}>
          {invite.code}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {t("staff.expires_in", { count: days })}
        </AppText>
      </View>
      <View style={{ gap: 8 }}>
        <Tap
          testID={`invite-share-${invite.code}`}
          accessibilityRole="button"
          accessibilityLabel={t("staff.share_code")}
          onPress={onShare}
          style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}
        >
          <Share2 size={18} color={theme.colors.primary} />
        </Tap>
        <Tap
          testID={`invite-cancel-${invite.code}`}
          accessibilityRole="button"
          accessibilityLabel={t("staff.cancel_invite")}
          onPress={onCancel}
          style={[styles.icon, { backgroundColor: theme.colors.background }]}
        >
          <X size={18} color={theme.colors.textSecondary} />
        </Tap>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  pillText: { fontFamily: "Inter_600SemiBold", fontSize: 11.5, lineHeight: 15 },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
  code: { letterSpacing: 4, fontFamily: "Inter_700Bold" },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
});

/** Crédit au-dessus du plafond fixé par le patron (écran de l'employé). */
export function CreditLimitNotice({ status, limit }: { status: CreditStatus; limit: number | null }) {
  const { t } = useTranslation();
  if (status === "ok" || limit === null) return null;
  return status === "block" ? (
    <View testID="credit-limit-block">
      <Notice icon={ShieldAlert} tone="dangerSoft" color="danger">
        {t("staff.credit_blocked", { limit: formatAmount(limit) })}
      </Notice>
    </View>
  ) : (
    <View testID="credit-limit-notify">
      <Notice icon={BellRing} tone="accentSoft" color="accentText">
        {t("staff.credit_notified", { limit: formatAmount(limit) })}
      </Notice>
    </View>
  );
}
