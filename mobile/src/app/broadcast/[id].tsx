import { router, useLocalSearchParams } from "expo-router";
import { Check, Megaphone, Share2, Trash2, TrendingUp } from "lucide-react-native";
import { useState } from "react";
import { Linking, Platform, Share, StyleSheet, View } from "react-native";

import { AppText, Avatar, BrandIcon, Button, Card, EmptyState, MessageBubble, Notice, ProgressBar, Screen, Tap, TEMPLATE_ICONS } from "@/components";
import { deleteCampaign, markSent, useCampaign, useCampaignEffects } from "@/data/broadcast";
import { greetingName, nextRecipient, parseRecipients, parseSent, personalMessage, smsText, smsUrl, whatsappUrl, type Recipient } from "@/domain/broadcast";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay, formatPhone } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Envoi d'un message groupé : WhatsApp ou SMS ouvert pour chaque client, l'un après l'autre. */
export default function BroadcastSendScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const campaign = useCampaign(id);
  const shopId = useSession((s) => s.shop!.id);
  const effect = useCampaignEffects(shopId, campaign ? [campaign] : []).get(id) ?? null;
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!campaign) {
    return (
      <Screen title={t("broadcast.send_title")} back>
        <EmptyState icon={Megaphone} title={t("broadcast.not_found")} text="" />
      </Screen>
    );
  }

  const recipients = parseRecipients(campaign.recipients);
  const sent = parseSent(campaign.sent);
  const next = nextRecipient(recipients, sent);
  const done = next === null;
  const Icon = TEMPLATE_ICONS[campaign.template];
  const stop = t("broadcast.stop");
  const textFor = (r: Recipient | null) => {
    const text = personalMessage(campaign.message, { greeting: campaign.greeting && r ? t("broadcast.greeting", { name: greetingName(r.name) }) : null, stop });
    return campaign.channel === "sms" ? smsText(text) : text;
  };

  const send = async (r: Recipient) => {
    haptic.tap();
    const text = textFor(r);
    const url = campaign.channel === "sms" ? smsUrl(r.phone, text, Platform.OS === "ios") : whatsappUrl(r.phone, text);
    try {
      await Linking.openURL(url);
      markSent(campaign.id, r.id);
    } catch {
      haptic.error();
    }
  };

  const share = () => {
    haptic.tap();
    void Share.share({ message: textFor(null) });
  };

  return (
    <Screen
      title={t("broadcast.send_title")}
      back
      speech={t(campaign.channel === "sms" ? "broadcast.send_hint_sms" : "broadcast.send_hint_whatsapp")}
      footer={
        done ? (
          <Button testID="broadcast-finish" icon={Check} label={t("broadcast.done")} onPress={() => router.back()} />
        ) : (
          <Button
            testID="broadcast-send-next"
            leading={<BrandIcon brand={campaign.channel} size={24} />}
            label={t("broadcast.send_next", { name: next.name })}
            onPress={() => void send(next)}
          />
        )
      }
    >
      <Card style={{ gap: 10 }}>
        <View style={styles.row}>
          <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
            <Icon size={20} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t(`broadcast.tpl_label_${campaign.template}`)}</AppText>
            <AppText variant="caption" color="textSecondary">{t("broadcast.prepared_on", { date: formatDay(campaign.createdAt.slice(0, 10)) })}</AppText>
          </View>
          <BrandIcon brand={campaign.channel} size={26} />
        </View>
        <ProgressBar value={recipients.length ? sent.length / recipients.length : 0} />
        <AppText testID="broadcast-progress" variant="bodySm" color={done ? "primary" : "textSecondary"} style={{ fontFamily: "Inter_600SemiBold" }}>
          {done ? t("broadcast.send_all_done") : t("broadcast.progress", { sent: String(sent.length), total: String(recipients.length) })}
        </AppText>
      </Card>

      {effect && effect.reached > 0 ? (
        <Card testID="broadcast-effect" style={{ gap: 10 }}>
          <View style={styles.row}>
            <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
              <TrendingUp size={20} color={theme.colors.primary} />
            </View>
            <AppText variant="bodyLg" style={{ flex: 1, fontFamily: "Inter_700Bold" }}>{t("broadcast.effect_title")}</AppText>
            <View style={[styles.pill, { backgroundColor: effect.came > 0 ? theme.colors.primarySoft : theme.colors.surfaceMuted }]}>
              <AppText variant="caption" color={effect.came > 0 ? "primary" : "textSecondary"} style={{ fontFamily: "Inter_700Bold" }}>{`${effect.rate} %`}</AppText>
            </View>
          </View>
          <View style={{ gap: 2 }}>
            <AppText variant="caption" color="textSecondary">{t("broadcast.effect_amount")}</AppText>
            <AppText testID="broadcast-effect-total" variant="amountLg" color={effect.total > 0 ? "primary" : "text"}>{formatAmount(effect.total)}</AppText>
            {effect.salesCount > 0 ? <AppText variant="caption" color="textSecondary">{t("broadcast.effect_sales", { count: effect.salesCount })}</AppText> : null}
          </View>
          <AppText testID="broadcast-effect-came" variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
            {t("broadcast.effect_came", { count: effect.came, reached: effect.reached })}
          </AppText>
          <ProgressBar value={effect.came / effect.reached} />
          <AppText variant="caption" color="textSecondary">
            {effect.ended ? t("broadcast.effect_ended") : t("broadcast.effect_counting", { count: effect.daysLeft })}
          </AppText>
          <AppText variant="caption" color="textSecondary">{t(effect.came === 0 ? "broadcast.effect_none_yet" : "broadcast.effect_hint")}</AppText>
        </Card>
      ) : null}

      <MessageBubble testID="broadcast-send-preview" text={textFor(next ?? recipients[0] ?? null)} />
      {done ? null : <Notice>{t(campaign.channel === "sms" ? "broadcast.send_hint_sms" : "broadcast.send_hint_whatsapp")}</Notice>}

      <Card style={{ paddingVertical: 4 }}>
        {recipients.map((r, i) => {
          const ok = sent.includes(r.id);
          return (
            <View key={r.id} style={[styles.person, { borderBottomColor: theme.colors.border, borderBottomWidth: i === recipients.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
              <Avatar name={r.name} size={36} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{r.name}</AppText>
                <AppText variant="caption" color="textSecondary">{formatPhone(r.phone)}</AppText>
              </View>
              {ok ? (
                <Tap testID={`send-${r.id}`} accessibilityRole="button" accessibilityLabel={t("broadcast.resend")} onPress={() => void send(r)} style={[styles.pill, { backgroundColor: theme.colors.primarySoft }]}>
                  <Check size={14} color={theme.colors.primary} />
                  <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("broadcast.sent")}</AppText>
                </Tap>
              ) : (
                <Tap testID={`send-${r.id}`} accessibilityRole="button" onPress={() => void send(r)} style={[styles.pill, { backgroundColor: theme.colors.primary }]}>
                  <AppText variant="caption" color="onPrimary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("broadcast.to_send")}</AppText>
                </Tap>
              )}
            </View>
          );
        })}
      </Card>

      <Button testID="broadcast-share" variant="ghost" size="md" icon={Share2} label={t("broadcast.share")} onPress={share} />
      {confirmDelete ? (
        <Button
          testID="broadcast-delete-confirm"
          variant="danger"
          size="md"
          icon={Trash2}
          label={t("broadcast.delete_confirm")}
          onPress={() => {
            deleteCampaign(campaign.id);
            haptic.success();
            router.back();
          }}
        />
      ) : (
        <Button testID="broadcast-delete" variant="ghost" size="md" icon={Trash2} label={t("broadcast.delete")} onPress={() => setConfirmDelete(true)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
});
