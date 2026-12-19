import { router } from "expo-router";
import { ChevronRight, Crown, HandCoins, MessageCircle, ShieldCheck, ShoppingCart, TriangleAlert, UserPlus, Users, WifiOff, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";

import { AppText, Button, Card, EmptyState, ErrorText, InviteRow, MemberRow, Notice, OptionSheet, Screen } from "@/components";
import type { MemberOut, MemberRole } from "@/api";
import { useSalesByPerson, useTeam } from "@/data/team";
import { teamError } from "@/domain/staff";
import { isPremium } from "@/domain/subscription";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { shareInvite } from "@/lib/shareInvite";
import { useSession } from "@/store/session";
import { useSubscription } from "@/store/subscription";
import { useTheme } from "@/theme";

type MemberAction = MemberRole | "remove";

/** Mon équipe (patron) : qui vend quoi aujourd'hui, inviter, changer un rôle, retirer. */
export default function EmployeesScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const profile = useSession((s) => s.profile);
  const { team, loading, error } = useTeam();
  const sales = useSalesByPerson(shop.id, profile?.id ?? null);
  const [selected, setSelected] = useState<MemberOut | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // L'équipe fait partie de la formule premium.
  const premium = useSubscription((s) => isPremium(s.sub));

  useEffect(() => {
    void useTeam.getState().load(shop.id);
    useSubscription.getState().refresh().catch(() => undefined);
  }, [shop.id]);

  const mine = sales.get(profile?.id ?? "owner") ?? { total: 0, count: 0 };
  const teamTotal = [...sales.values()].reduce((a, s) => a + s.total, 0);
  const members = team?.members ?? [];
  const invites = team?.invites ?? [];
  const full = team ? members.length + invites.length >= team.max_members : false;

  const run = async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
      haptic.success();
    } catch (e) {
      haptic.error();
      setActionError(t(`staff.error_${teamError(e)}`));
    }
  };

  const onMemberAction = (member: MemberOut, action: MemberAction) => {
    setSelected(null);
    if (action !== "remove") {
      if (action !== member.role) void run(() => useTeam.getState().setRole(member.user_id, action));
      return;
    }
    Alert.alert(t("staff.remove_title", { name: member.name }), t("staff.remove_text"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("staff.remove"), style: "destructive", onPress: () => void run(() => useTeam.getState().remove(member.user_id)) },
    ]);
  };

  const footer = !premium ? (
    <Button testID="staff-premium" icon={Crown} label={t("staff.see_premium")} onPress={() => router.push("/subscription")} />
  ) : full ? undefined : (
    <Button testID="staff-invite" icon={UserPlus} label={t("staff.invite")} onPress={() => router.push("/employees/invite")} />
  );

  return (
    <Screen
      title={t("staff.title")}
      back
      speech={t("staff.speech", { count: members.length, total: formatAmount(teamTotal) })}
      footer={footer}
    >
      <Card tone="primary" testID="staff-total">
        <AppText variant="bodyMd" color="onPrimary">{t("staff.total_today")}</AppText>
        <AppText variant="amountXl" color="onPrimary">{formatAmount(teamTotal)}</AppText>
        <AppText variant="caption" color="onPrimary">
          {t("staff.people", { count: members.length + 1 })}
        </AppText>
      </Card>

      {premium && members.length > 0 ? <SummaryLink /> : null}
      {premium ? <CreditLimitLink limit={shop.creditLimit} block={shop.creditLimitBlock} /> : null}

      <MemberRow
        testID="staff-me"
        name={profile?.fullName ?? t("staff.me")}
        role="owner"
        detail={t("staff.me")}
        salesToday={mine.total}
        salesCount={mine.count}
      />

      {members.map((m) => {
        const day = sales.get(m.user_id) ?? { total: 0, count: 0 };
        return (
          <MemberRow
            key={m.user_id}
            testID={`staff-member-${m.name}`}
            name={m.name}
            role={m.role}
            detail={m.phone}
            salesToday={day.total}
            salesCount={day.count}
            onPress={() => setSelected(m)}
          />
        );
      })}

      {invites.length > 0 ? (
        <View style={{ gap: 10 }}>
          <AppText variant="bodyMd" color="textSecondary" style={{ fontFamily: "Inter_600SemiBold", marginTop: 4 }}>
            {t("staff.pending")}
          </AppText>
          {invites.map((inv) => (
            <InviteRow
              key={inv.id}
              invite={inv}
              onShare={() => shareInvite(inv, shop.name)}
              onCancel={() => void run(() => useTeam.getState().cancelInvite(inv.id))}
            />
          ))}
        </View>
      ) : null}

      {error && !team ? (
        <EmptyState
          icon={WifiOff}
          title={t("staff.offline_title")}
          text={t(`staff.error_${teamError(error)}`)}
          action={<Button variant="secondary" label={t("common.retry")} loading={loading} onPress={() => void useTeam.getState().load(shop.id)} />}
        />
      ) : !premium ? (
        <Card testID="staff-premium-card" style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Crown size={20} color="#B7791F" />
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", flex: 1 }}>{t("staff.premium_title")}</AppText>
          </View>
          <AppText variant="bodySm" color="textSecondary">{t("staff.premium_text")}</AppText>
          {members.length > 0 ? (
            <Notice icon={TriangleAlert} tone="dangerSoft" color="danger">{t("staff.premium_paused")}</Notice>
          ) : null}
        </Card>
      ) : team && members.length === 0 && invites.length === 0 ? (
        <Notice icon={Users}>{t("staff.empty")}</Notice>
      ) : null}
      {full ? <Notice icon={Users}>{t("staff.full", { count: team?.max_members ?? 10 })}</Notice> : null}
      <ErrorText>{actionError}</ErrorText>

      <Card style={{ gap: 10 }}>
        <RoleHelp icon={ShoppingCart} title={t("staff.role_seller")} text={t("staff.seller_can")} />
        <RoleHelp icon={ShieldCheck} title={t("staff.role_manager")} text={t("staff.manager_can")} />
      </Card>

      <OptionSheet<MemberAction>
        visible={selected !== null}
        title={selected?.name ?? ""}
        value={selected?.role ?? "seller"}
        options={[
          { value: "seller", label: t("staff.make_seller") },
          { value: "manager", label: t("staff.make_manager") },
          { value: "remove", label: t("staff.remove") },
        ]}
        onChange={(v) => selected && onMemberAction(selected, v)}
        onClose={() => setSelected(null)}
      />
    </Screen>
  );
}

/** Vers le résumé du jour, à envoyer sur WhatsApp. */
function SummaryLink() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Card testID="staff-summary" onPress={() => router.push("/employees/summary")} accessibilityLabel={t("staff.summary_title")} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "#DCF8C6", alignItems: "center", justifyContent: "center" }}>
        <MessageCircle size={22} color="#128C7E" />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("staff.summary_title")}</AppText>
        <AppText variant="bodySm" color="textSecondary">{t("staff.summary_link_hint")}</AppText>
      </View>
      <ChevronRight size={20} color={theme.colors.textSecondary} />
    </Card>
  );
}

/** Plafond de crédit des employés : valeur actuelle, ouvre le réglage. */
function CreditLimitLink({ limit, block }: { limit: number | null; block: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const value = limit ? t(block ? "staff.limit_value_block" : "staff.limit_value_notify", { limit: formatAmount(limit) }) : t("staff.limit_none");
  return (
    <Card testID="staff-credit-limit" onPress={() => router.push("/employees/credit-limit")} accessibilityLabel={`${t("staff.limit_title")}, ${value}`} style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: theme.colors.accentSoft, alignItems: "center", justifyContent: "center" }}>
        <HandCoins size={22} color={theme.colors.accentText} />
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("staff.limit_title")}</AppText>
        <AppText variant="bodySm" color="textSecondary" testID="staff-credit-limit-value">{value}</AppText>
      </View>
      <ChevronRight size={20} color={theme.colors.textSecondary} />
    </Card>
  );
}

function RoleHelp({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
      <Icon size={18} color={theme.colors.primary} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{title}</AppText>
        <AppText variant="bodySm" color="textSecondary">{text}</AppText>
      </View>
    </View>
  );
}
