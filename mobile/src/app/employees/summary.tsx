import { BellRing, ChevronLeft, ChevronRight, MessageCircle, RefreshCw } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Alert, Linking, Share, View } from "react-native";

import { AppText, Avatar, Button, Card, ListRow, Notice, RolePill, Screen, Tap } from "@/components";
import { useDaySales, useTeam } from "@/data/team";
import { dayBounds, methodsLine, staffSummary, summaryMessage, SUMMARY_METHODS, type PersonSummary } from "@/domain/staffSummary";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { REMINDER_HOUR, setStaffReminder } from "@/lib/staffReminder";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useSyncState } from "@/store/sync";
import { syncNow } from "@/sync/controller";
import { useTheme } from "@/theme";

/** Jusqu'où remonter (jours). */
const MAX_BACK = 30;

/**
 * Résumé du jour (patron) : les ventes de chaque employé, par moyen de paiement, et un
 * bouton pour l'envoyer sur WhatsApp (à soi-même, à un associé…). Rappel possible chaque soir.
 */
export default function StaffSummaryScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const profile = useSession((s) => s.profile);
  const team = useTeam((s) => s.team);
  const lastSyncAt = useSyncState((s) => s.lastSyncAt);
  const syncing = useSyncState((s) => s.phase === "syncing");
  const reminder = useSettings((s) => s.staffReminder);
  const [offset, setOffset] = useState(0);

  const { start, end, date } = useMemo(() => dayBounds(offset), [offset]);
  const daySales = useDaySales(shop.id, start, end);
  const meName = profile?.fullName ?? t("staff.me");
  const summary = useMemo(
    () => staffSummary(daySales, { id: profile?.id ?? "owner", name: meName, role: "owner" }, team?.members ?? []),
    [daySales, profile?.id, meName, team],
  );

  // Les ventes des employés arrivent par la synchronisation : on la relance en ouvrant l'écran.
  useEffect(() => {
    void syncNow().catch(() => undefined);
    if (!useTeam.getState().team) void useTeam.getState().load(shop.id);
  }, [shop.id]);

  const dayLabel = offset === 0 ? t("staff.summary_today") : offset === -1 ? t("staff.summary_yesterday") : formatDay(date);

  const send = async () => {
    const message = summaryMessage(t, { shop: shop.name, dayLabel: formatDay(date), summary, meName });
    haptic.tap();
    try {
      await Linking.openURL(`whatsapp://send?text=${encodeURIComponent(message)}`);
    } catch {
      // WhatsApp absent (ou navigateur) : le partage du téléphone (SMS, e-mail…).
      await Share.share({ message }).catch(() => undefined);
    }
  };

  const toggleReminder = async (on: boolean) => {
    const result = await setStaffReminder(on);
    if (result === "enabled" || result === "disabled") {
      useSettings.getState().setStaffReminder(on);
      if (on) haptic.success();
      return;
    }
    useSettings.getState().setStaffReminder(false);
    Alert.alert(t("staff.reminder"), t(result === "denied" ? "staff.reminder_denied" : "more.notif_unavailable"));
  };

  const time = lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString("fr-SN", { hour: "2-digit", minute: "2-digit" }) : null;

  return (
    <Screen
      title={t("staff.summary_title")}
      back
      speech={t("staff.summary_speech", { count: summary.count, total: formatAmount(summary.total) })}
      footer={<Button testID="summary-send" icon={MessageCircle} label={t("staff.summary_send")} onPress={() => void send()} />}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <DayArrow testID="summary-prev" icon={ChevronLeft} label={t("staff.summary_prev")} disabled={offset <= -MAX_BACK} onPress={() => setOffset((o) => o - 1)} />
        <AppText variant="bodyLg" align="center" style={{ flex: 1, fontFamily: "Inter_700Bold" }} testID="summary-day">
          {dayLabel}
        </AppText>
        <DayArrow testID="summary-next" icon={ChevronRight} label={t("staff.summary_next")} disabled={offset >= 0} onPress={() => setOffset((o) => o + 1)} />
      </View>

      <Card tone="primary" testID="summary-total" style={{ gap: 4 }}>
        <AppText variant="bodyMd" color="onPrimary">{t("staff.summary_team_total")}</AppText>
        <AppText variant="amountXl" color="onPrimary">{formatAmount(summary.total)}</AppText>
        <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.85 }}>
          {[t("staff.summary_sales", { count: summary.count }), methodsLine(t, summary.byMethod)].filter(Boolean).join(" · ")}
        </AppText>
      </Card>

      {summary.people.map((p) => (
        <PersonCard key={p.id} person={p} name={p.me ? meName : p.former ? t("staff.summary_former") : p.name} />
      ))}

      <Notice icon={RefreshCw}>
        {time ? t("staff.summary_sync", { time }) : t("staff.summary_sync_never")}
        {syncing ? ` ${t("more.syncing")}` : ""}
      </Notice>

      <Card style={{ paddingVertical: 2 }}>
        <ListRow
          testID="summary-reminder"
          icon={BellRing}
          label={t("staff.reminder_label", { hour: REMINDER_HOUR })}
          toggle={{ value: reminder, onChange: (v) => void toggleReminder(v) }}
          last
        />
      </Card>
      <AppText variant="caption" color="textSecondary" style={{ paddingHorizontal: 4, marginTop: -6 }}>
        {t("staff.reminder_hint")}
      </AppText>
    </Screen>
  );
}

function DayArrow({ icon: Icon, label, disabled, onPress, testID }: { icon: typeof ChevronLeft; label: string; disabled: boolean; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.surface, opacity: disabled ? 0.35 : 1 }}
    >
      <Icon size={22} color={theme.colors.text} />
    </Tap>
  );
}

function PersonCard({ person, name }: { person: PersonSummary; name: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const methods = SUMMARY_METHODS.filter((m) => person.byMethod[m] > 0);
  return (
    <Card testID={`summary-person-${person.me ? "me" : person.name}`} style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={name} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyMd" numberOfLines={1} style={{ fontFamily: "Inter_600SemiBold" }}>{name}</AppText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <RolePill role={person.role} />
            <AppText variant="caption" color="textSecondary">{t("staff.summary_sales", { count: person.count })}</AppText>
          </View>
        </View>
        <AppText variant="bodyLg" color={person.total > 0 ? "primary" : "textSecondary"} style={{ fontFamily: "Inter_700Bold" }}>
          {formatAmount(person.total)}
        </AppText>
      </View>
      {methods.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {methods.map((m) => (
            <View
              key={m}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: m === "credit" ? theme.colors.accentSoft : theme.colors.surfaceMuted,
              }}
            >
              <AppText variant="caption" color={m === "credit" ? "accentText" : "text"}>
                {`${t(`payment.${m}`)} ${formatAmount(person.byMethod[m])}`}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
