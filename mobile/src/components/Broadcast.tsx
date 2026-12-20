/** Messages groupés : carte d'un message préparé et bulle d'aperçu façon messagerie. */
import { BadgePercent, PackageCheck, PartyPopper, PenLine, Sparkles, TrendingUp, type LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { Campaign } from "@/data/broadcast";
import { parseRecipients, parseSent, TEMPLATES, type CampaignEffect, type Template } from "@/domain/broadcast";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { BrandIcon } from "./BrandIcon";
import { Card } from "./Card";
import { ProgressBar } from "./Debts";
import { Tap } from "./Tap";

export const TEMPLATE_ICONS: Record<Template, LucideIcon> = {
  promo: BadgePercent,
  new: Sparkles,
  restock: PackageCheck,
  holiday: PartyPopper,
  free: PenLine,
};

export function CampaignCard({ campaign, effect, onPress }: { campaign: Campaign; effect?: CampaignEffect | null; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const total = parseRecipients(campaign.recipients).length;
  const sent = parseSent(campaign.sent).length;
  const done = total > 0 && sent >= total;
  const Icon = TEMPLATE_ICONS[campaign.template];
  return (
    <Card onPress={onPress} testID={`campaign-${campaign.id}`} accessibilityLabel={campaign.message} style={{ gap: 10 }}>
      <View style={styles.row}>
        <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
          <Icon size={20} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t(`broadcast.tpl_label_${campaign.template}`)}</AppText>
          <AppText variant="caption" color="textSecondary">{formatDay(campaign.createdAt.slice(0, 10))}</AppText>
        </View>
        <BrandIcon brand={campaign.channel} size={24} />
      </View>
      <AppText variant="bodySm" color="textSecondary" numberOfLines={2}>{campaign.message}</AppText>
      <ProgressBar value={total ? sent / total : 0} height={6} />
      <View style={styles.row}>
        <AppText variant="caption" color={done ? "primary" : "textSecondary"} style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
          {done ? t("broadcast.done") : t("broadcast.progress", { sent: String(sent), total: String(total) })}
        </AppText>
        {effect && effect.came > 0 ? (
          <View testID={`campaign-effect-${campaign.id}`} style={[styles.effect, { backgroundColor: theme.colors.primarySoft }]}>
            <TrendingUp size={12} color={theme.colors.primary} />
            <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_700Bold" }}>
              {t("broadcast.effect_card", { count: effect.came, amount: formatAmount(effect.total) })}
            </AppText>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** Choix du modèle : grille de 3 + 2 tuiles (icône et nom), le modèle choisi en vert. */
export function TemplatePicker({ value, onChange }: { value: Template; onChange: (v: Template) => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const rows = [TEMPLATES.slice(0, 3), TEMPLATES.slice(3)];
  return (
    <View style={{ gap: 8 }} accessibilityRole="radiogroup">
      {rows.map((row, i) => (
        <View key={i} style={styles.tiles}>
          {row.map((v) => {
            const active = v === value;
            const Icon = TEMPLATE_ICONS[v];
            return (
              <Tap
                key={v}
                testID={`template-${v}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(`broadcast.tpl_label_${v}`)}
                onPress={() => {
                  haptic.tap();
                  onChange(v);
                }}
                style={[styles.tile, {
                  borderRadius: theme.radius.lg,
                  backgroundColor: active ? theme.colors.primarySoft : theme.colors.surface,
                  borderColor: active ? theme.colors.primary : theme.colors.surface,
                }]}
              >
                <Icon size={20} color={active ? theme.colors.primary : theme.colors.text} />
                <AppText variant="bodySm" color={active ? "primary" : "text"} numberOfLines={1} style={{ fontFamily: active ? "Inter_600SemiBold" : "Inter_500Medium" }}>
                  {t(`broadcast.tpl_label_${v}`)}
                </AppText>
              </Tap>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Le message tel que le client le verra (bulle verte, comme dans WhatsApp). */
export function MessageBubble({ text, testID }: { text: string; testID?: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.chat, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.lg }]}>
      <View testID={testID} style={[styles.bubble, { backgroundColor: theme.colors.primarySoft }]}>
        <AppText variant="bodySm" selectable>{text}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  effect: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  tiles: { flexDirection: "row", gap: 8 },
  tile: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingVertical: 10, paddingHorizontal: 6, borderWidth: 1.5 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  chat: { padding: 12 },
  bubble: { alignSelf: "flex-end", maxWidth: "92%", padding: 12, borderRadius: 14, borderTopRightRadius: 4 },
});
