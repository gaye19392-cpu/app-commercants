import { router } from "expo-router";
import { BellRing, PartyPopper, PhoneOff } from "lucide-react-native";
import { Alert, Linking, StyleSheet, View } from "react-native";

import { AppText, BrandIcon, Card, ChipGroup, EmptyState, ListRow, Screen, Tap, TextField } from "@/components";
import { logWhatsAppReminder } from "@/data/debts";
import { useDebtReminders } from "@/data/debtReminders";
import { daysBetween, reminderMessage, type ReminderCustomer, type ReminderLang, type ReminderTone } from "@/domain/debtReminders";
import { todayIso, whatsappLink } from "@/domain/debts";
import { initials } from "@/domain/periods";
import { useTranslation } from "@/i18n";
import { refreshDebtReminder } from "@/lib/debtReminder";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

/** Rappels du jour : clients en retard (ou bientôt à payer) à relancer par WhatsApp, un par un. */
export default function RemindersScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const data = useDebtReminders(shop.id);
  const { toRemind, soon, done, lateTotal, effect } = data;
  const tone = useSettings((s) => s.debtTone);
  const lang = useSettings((s) => s.debtLang);
  const payNumber = useSettings((s) => s.debtPayNumber);
  const notify = useSettings((s) => s.debtReminder);
  const today = todayIso();
  const remindedToday = done.filter((c) => c.lastReminderAt && daysBetween(c.lastReminderAt, today) === 0).length;

  const message = (c: ReminderCustomer) =>
    reminderMessage({ name: c.name, shop: shop.name, remaining: c.remaining, dueDate: c.dueDate, daysLate: c.daysLate, kind: c.kind, payNumber: payNumber?.trim() || null, tone, lang });

  const send = async (c: ReminderCustomer) => {
    if (!c.phone) return router.push({ pathname: "/customer/[id]", params: { id: c.customerId } });
    haptic.tap();
    try {
      await Linking.openURL(whatsappLink(c.phone, message(c)));
      logWhatsAppReminder(shop.id, c.debtId);
    } catch {
      Alert.alert(t("reminders.title"), t("reminders.whatsapp_missing"));
    }
  };

  const toggleNotify = async (on: boolean) => {
    useSettings.getState().setDebtReminder(on);
    const result = await refreshDebtReminder(on);
    if (on && result === "enabled") haptic.success();
    if (on && result === "denied") {
      useSettings.getState().setDebtReminder(false);
      Alert.alert(t("reminders.notify"), t("staff.reminder_denied"));
    }
  };

  const sample = toRemind[0] ?? soon[0] ?? done[0];
  const nothing = !toRemind.length && !soon.length;

  return (
    <Screen title={t("reminders.title")} back speech={t("reminders.speech")}>
      {nothing ? (
        <EmptyState icon={PartyPopper} title={t("reminders.empty_title")} text={done.length ? t("reminders.empty_done", { count: done.length }) : t("reminders.empty_text")} />
      ) : (
        <Card tone="primary" testID="reminders-hero" style={{ gap: 4 }}>
          <AppText variant="bodyMd" color="onPrimary">{t("reminders.hero_title")}</AppText>
          <AppText variant="amountLg" color="onPrimary">{t("reminders.hero_count", { count: toRemind.length })}</AppText>
          {lateTotal > 0 ? <AppText variant="bodyMd" color="onPrimary" style={{ opacity: 0.9 }}>{t("reminders.hero_amount", { amount: formatAmount(lateTotal) })}</AppText> : null}
          {remindedToday > 0 ? (
            <AppText variant="bodySm" color="onPrimary" style={{ marginTop: 4, fontFamily: "Inter_600SemiBold" }}>{t("reminders.hero_done", { count: remindedToday })}</AppText>
          ) : null}
        </Card>
      )}

      <Section title={t("reminders.late_title")} list={toRemind} render={(c, first) => <Row key={c.customerId} c={c} first={first} onSend={() => void send(c)} />} />
      <Section title={t("reminders.soon_title")} hint={t("reminders.soon_hint")} list={soon} render={(c, first) => <Row key={c.customerId} c={c} first={first} onSend={() => void send(c)} />} />
      <Section title={t("reminders.done_title")} hint={t("reminders.done_hint")} list={done} render={(c, first) => <Row key={c.customerId} c={c} first={first} done onSend={() => void send(c)} />} />

      <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold", marginTop: 4 }}>{t("reminders.message_title")}</AppText>
      <Card testID="reminders-message" style={{ gap: 12 }}>
        {sample ? (
          <View style={[styles.bubble, { backgroundColor: theme.colors.primarySoft }]}>
            <AppText testID="reminders-preview" variant="bodySm">{message(sample)}</AppText>
          </View>
        ) : null}
        <View style={{ gap: 6 }}>
          <AppText variant="caption" color="textSecondary">{t("reminders.tone")}</AppText>
          <ChipGroup<ReminderTone>
            value={tone}
            onChange={(v) => useSettings.getState().setDebtMessage({ debtTone: v })}
            options={[
              { value: "gentle", label: t("reminders.tone_gentle") },
              { value: "firm", label: t("reminders.tone_firm") },
            ]}
          />
        </View>
        <View style={{ gap: 6 }}>
          <AppText variant="caption" color="textSecondary">{t("reminders.lang")}</AppText>
          <ChipGroup<ReminderLang>
            value={lang}
            onChange={(v) => useSettings.getState().setDebtMessage({ debtLang: v })}
            options={[
              { value: "fr", label: "Français" },
              { value: "wo", label: "Wolof" },
            ]}
          />
        </View>
        <ListRow
          testID="reminders-pay-toggle"
          label={t("reminders.pay_toggle")}
          toggle={{ value: payNumber !== null, onChange: (on) => useSettings.getState().setDebtMessage({ debtPayNumber: on ? (shop.phone ?? "") : null }) }}
          last
        />
        {payNumber !== null ? (
          <TextField
            testID="reminders-pay-number"
            label={t("reminders.pay_number")}
            value={payNumber}
            onChangeText={(v) => useSettings.getState().setDebtMessage({ debtPayNumber: v.replace(/[^\d+ ]/g, "") })}
            keyboardType="phone-pad"
            placeholder="77 123 45 67"
          />
        ) : null}
      </Card>

      {effect.reminded > 0 ? (
        <Card testID="reminders-effect" style={{ gap: 6 }}>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{t("reminders.effect_title")}</AppText>
          <View style={styles.effect}>
            <Stat value={String(effect.reminded)} label={t("reminders.effect_reminded", { count: effect.reminded })} />
            <Stat value={String(effect.paid)} label={t("reminders.effect_paid", { count: effect.paid })} strong />
            <Stat value={formatAmount(effect.collected)} label={t("reminders.effect_collected")} strong />
          </View>
          <AppText variant="caption" color="textSecondary">{t("reminders.effect_hint")}</AppText>
        </Card>
      ) : null}

      <Card style={{ paddingVertical: 4 }}>
        <ListRow testID="reminders-notify" icon={BellRing} label={t("reminders.notify")} toggle={{ value: notify, onChange: (v) => void toggleNotify(v) }} last />
      </Card>
      <AppText variant="caption" color="textSecondary">{t("reminders.notify_hint")}</AppText>
    </Screen>
  );
}

function Section({ title, hint, list, render }: { title: string; hint?: string; list: ReminderCustomer[]; render: (c: ReminderCustomer, first: boolean) => React.ReactNode }) {
  if (!list.length) return null;
  return (
    <View style={{ gap: 8 }}>
      <View>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{`${title} (${list.length})`}</AppText>
        {hint ? <AppText variant="caption" color="textSecondary">{hint}</AppText> : null}
      </View>
      <Card style={{ gap: 0, paddingVertical: 4 }}>{list.map((c, i) => render(c, i === 0))}</Card>
    </View>
  );
}

function Row({ c, first, done, onSend }: { c: ReminderCustomer; first: boolean; done?: boolean; onSend: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const today = todayIso();
  const ago = c.lastReminderAt ? daysBetween(c.lastReminderAt, today) : null;
  const last =
    ago === null ? t("reminders.never") : ago === 0 ? t("reminders.last_today") : ago === 1 ? t("reminders.last_yesterday") : t("reminders.last_days", { count: ago });
  const status =
    c.kind === "late"
      ? t("reminders.late_days", { count: c.daysLate })
      : c.dueDate === today
        ? t("reminders.due_today")
        : t("reminders.due_on", { date: formatDay(c.dueDate!) });
  return (
    <View testID={`reminder-${c.customerId}`} style={[styles.row, { borderTopColor: theme.colors.border, borderTopWidth: first ? 0 : StyleSheet.hairlineWidth, opacity: done ? 0.75 : 1 }]}>
      <Tap
        accessibilityRole="button"
        onPress={() => router.push({ pathname: "/customer/[id]", params: { id: c.customerId } })}
        style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 12 }}
      >
        <View style={[styles.avatar, { backgroundColor: c.kind === "late" ? theme.colors.dangerSoft : theme.colors.surfaceMuted }]}>
          <AppText variant="bodySm" color={c.kind === "late" ? "danger" : "text"} style={{ fontFamily: "Inter_700Bold" }}>{initials(c.name)}</AppText>
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" numberOfLines={1} style={{ fontFamily: "Inter_600SemiBold" }}>{c.name}</AppText>
          <AppText variant="caption" color={c.kind === "late" ? "danger" : "textSecondary"} numberOfLines={2}>
            {`${formatAmount(c.remaining)} · ${status}`}
          </AppText>
          <AppText variant="caption" color="textSecondary" numberOfLines={1}>{last}</AppText>
        </View>
      </Tap>
      {c.phone ? (
        <Tap
          testID={`reminder-send-${c.customerId}`}
          accessibilityRole="button"
          accessibilityLabel={t("reminders.send", { name: c.name })}
          onPress={onSend}
          style={({ pressed }) => [styles.send, { backgroundColor: done ? theme.colors.surfaceMuted : theme.colors.primarySoft, opacity: pressed ? 0.8 : 1 }]}
        >
          <BrandIcon brand="whatsapp" size={20} />
          <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{t(done ? "reminders.again" : "reminders.send_short")}</AppText>
        </Tap>
      ) : (
        <Tap testID={`reminder-nophone-${c.customerId}`} accessibilityRole="button" onPress={onSend} style={[styles.send, { backgroundColor: theme.colors.surfaceMuted }]}>
          <PhoneOff size={16} color={theme.colors.textSecondary} />
          <AppText variant="caption" color="textSecondary">{t("reminders.no_phone")}</AppText>
        </Tap>
      )}
    </View>
  );
}

function Stat({ value, label, strong }: { value: string; label: string; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: strong ? theme.colors.primarySoft : theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
      <AppText variant="bodyLg" color={strong ? "primary" : "text"} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter_700Bold" }}>{value}</AppText>
      <AppText variant="caption" color={strong ? "primary" : "textSecondary"}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 },
  avatar: { width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  send: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999 },
  bubble: { padding: 12, borderRadius: 14, borderTopLeftRadius: 4 },
  effect: { flexDirection: "row", gap: 8 },
  stat: { flex: 1, padding: 10, gap: 2 },
});
