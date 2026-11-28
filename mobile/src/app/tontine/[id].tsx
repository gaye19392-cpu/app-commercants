import { useLocalSearchParams } from "expo-router";
import { ChevronLeft, ChevronRight, CircleCheck, Clock, MessageCircle, Share2 } from "lucide-react-native";
import { useState } from "react";
import { Linking, Pressable, View } from "react-native";

import { AppText, Avatar, Button, Card, ProgressBar, Screen } from "@/components";
import { setContribution, useTontine } from "@/data/tontines";
import { todayIso } from "@/domain/debts";
import { currentRound, lateContributions, recapText, roundSummary } from "@/domain/tontine";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Module 7 · Détail d'une tontine : tour en cours, cotisations, retards, récapitulatif. */
export default function TontineScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const shopId = useSession((s) => s.shop!.id);
  const { tontine, members, paid, dates } = useTontine(id);
  const today = todayIso();
  const [selected, setSelected] = useState<number | null>(null);
  if (!tontine || members.length === 0) return <Screen title="" back>{null}</Screen>;

  const total = members.length;
  const round = selected ?? currentRound(dates, today);
  const s = roundSummary(round, dates, members, tontine.contributionAmount, paid, today);
  const pastLate = lateContributions(dates, members, paid, today).filter((l) => l.round !== round);

  const remind = (name: string, phone: string | null, r: number, dueDate: string) =>
    phone &&
    Linking.openURL(
      `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(
        t("tontine.remind_text", { name, tontine: tontine.name, amount: formatAmount(tontine.contributionAmount), round: r, date: formatDay(dueDate) }),
      )}`,
    );
  const share = () =>
    Linking.openURL(
      `https://wa.me/?text=${encodeURIComponent(recapText({ name: tontine.name, summary: s, total, amountLabel: formatAmount, dayLabel: formatDay }))}`,
    );

  return (
    <Screen
      title={tontine.name}
      back
      speech={t("tontine.speech", { name: tontine.name, round, total, paid: s.paidCount, count: total })}
      footer={<Button testID="tontine-share" icon={Share2} label={t("tontine.share")} onPress={() => void share()} />}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("tontine.previous")} disabled={round <= 1} onPress={() => setSelected(round - 1)} hitSlop={10} style={{ opacity: round <= 1 ? 0.3 : 1, padding: 8 }}>
          <ChevronLeft size={24} color={theme.colors.primary} />
        </Pressable>
        <View style={{ alignItems: "center" }}>
          <AppText variant="h2">{t("tontine.round", { round, total })}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t("tontine.due", { date: formatDay(s.dueDate) })}</AppText>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t("tontine.next")} disabled={round >= total} onPress={() => setSelected(round + 1)} hitSlop={10} style={{ opacity: round >= total ? 0.3 : 1, padding: 8 }}>
          <ChevronRight size={24} color={theme.colors.primary} />
        </Pressable>
      </View>

      <Card tone="primary" testID="tontine-pot">
        <AppText variant="bodyMd" color="onPrimary">{t("tontine.pot")}</AppText>
        <AppText variant="amountXl" color="onPrimary">{formatAmount(s.pot)}</AppText>
        {s.beneficiary ? <AppText variant="bodyMd" color="onPrimary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("tontine.beneficiary", { name: s.beneficiary.name })}</AppText> : null}
        <View style={{ marginVertical: 8 }}>
          <ProgressBar value={s.paidCount / total} color="onPrimary" />
        </View>
        <AppText variant="caption" color="onPrimary">
          {t("tontine.collected", { collected: formatAmount(s.collected), pot: formatAmount(s.pot), paid: s.paidCount, count: total })}
        </AppText>
      </Card>

      <AppText variant="bodySm" color="textSecondary">{t("tontine.tap_hint")}</AppText>
      {s.members.map(({ member, status }) => {
        const isPaid = status === "paid";
        return (
          <View key={member.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              testID={`contribution-${member.name}`}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isPaid }}
              accessibilityLabel={`${member.name}, ${t(isPaid ? "tontine.paid" : status === "late" ? "tontine.late" : "tontine.waiting")}`}
              onPress={() => {
                haptic.tap();
                setContribution({ shopId, memberId: member.id, round, amount: tontine.contributionAmount, dueDate: s.dueDate, paid: !isPaid });
              }}
              style={({ pressed }) => ({ flex: 1, flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: theme.radius.lg, backgroundColor: isPaid ? theme.colors.primarySoft : theme.colors.surface, borderWidth: 1.5, borderColor: isPaid ? theme.colors.primary : status === "late" ? theme.colors.danger : theme.colors.border, opacity: pressed ? 0.85 : 1 })}
            >
              <Avatar name={member.name} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
                  {member.turnOrder}. {member.name}
                </AppText>
                <AppText variant="caption" color={isPaid ? "primary" : status === "late" ? "danger" : "textSecondary"}>
                  {t(isPaid ? "tontine.paid" : status === "late" ? "tontine.late" : "tontine.waiting")}
                </AppText>
              </View>
              {isPaid ? <CircleCheck size={24} color={theme.colors.primary} /> : <Clock size={22} color={status === "late" ? theme.colors.danger : theme.colors.textSecondary} />}
            </Pressable>
            {!isPaid && member.phone ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${t("tontine.remind")} ${member.name}`} onPress={() => void remind(member.name, member.phone, round, s.dueDate)} hitSlop={6} style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.primarySoft }}>
                <MessageCircle size={20} color={theme.colors.primary} />
              </Pressable>
            ) : null}
          </View>
        );
      })}

      {pastLate.length > 0 ? (
        <Card tone="dangerSoft">
          <AppText variant="bodyMd" color="danger" style={{ fontFamily: "Inter_600SemiBold" }}>{t("tontine.all_late")}</AppText>
          {pastLate.map((l) => (
            <AppText key={`${l.member.id}:${l.round}`} variant="bodySm">
              {l.member.name} · {t("tontine.round", { round: l.round, total })} · {formatDay(l.dueDate)}
            </AppText>
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
