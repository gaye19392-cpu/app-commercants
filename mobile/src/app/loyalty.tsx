import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, ChipGroup, ErrorText, LoyaltyCardView, Screen } from "@/components";
import { LOYALTY_EVERY, LOYALTY_MINIMUMS, LOYALTY_REWARDS } from "@/domain/loyalty";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";

/** Les choix proposés, plus la valeur actuelle si elle n'en fait pas partie. */
const withCurrent = (list: number[], current: number) => (list.includes(current) ? list : [...list, current].sort((a, b) => a - b));

/**
 * Carte de fidélité (patron) : après N achats d'au moins X F, le client a droit à une
 * remise en F. Les tampons se comptent tout seuls à chaque vente faite à un client.
 */
export default function LoyaltyScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const active = shop.loyaltyEvery != null && shop.loyaltyReward != null;
  const [every, setEvery] = useState(shop.loyaltyEvery ?? 10);
  const [reward, setReward] = useState(shop.loyaltyReward ?? 1000);
  const [minAmount, setMinAmount] = useState(shop.loyaltyMinAmount ?? 1000);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (on: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await useSession
        .getState()
        .saveShopProfile(on ? { loyaltyEvery: every, loyaltyReward: reward, loyaltyMinAmount: minAmount } : { loyaltyEvery: null, loyaltyReward: null });
      haptic.success();
      router.back();
    } catch {
      haptic.error();
      setError(t("loyalty.error"));
    } finally {
      setSaving(false);
    }
  };

  const section = (title: string, hint?: string) => (
    <View style={{ gap: 2, marginTop: 4 }}>
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{title}</AppText>
      {hint ? <AppText variant="caption" color="textSecondary">{hint}</AppText> : null}
    </View>
  );

  return (
    <Screen
      title={t("loyalty.title")}
      back
      speech={t("loyalty.speech")}
      footer={<Button testID="loyalty-save" label={t(active ? "loyalty.save" : "loyalty.start")} loading={saving} onPress={() => void save(true)} />}
    >
      <AppText variant="bodyMd" color="textSecondary">{t("loyalty.intro")}</AppText>
      <LoyaltyCardView testID="loyalty-preview" program={{ every, reward, minAmount }} card={{ stamps: Math.min(3, every - 1), rewards: 0, toNext: every - Math.min(3, every - 1), used: 0 }} />

      {section(t("loyalty.every_label"))}
      <ChipGroup<string>
        value={`e${every}`}
        onChange={(v) => setEvery(Number(v.slice(1)))}
        options={withCurrent(LOYALTY_EVERY, every).map((n) => ({ value: `e${n}`, label: t("loyalty.purchases", { count: n }) }))}
      />
      {section(t("loyalty.reward_label"), t("loyalty.reward_hint"))}
      <ChipGroup<string>
        value={`r${reward}`}
        onChange={(v) => setReward(Number(v.slice(1)))}
        options={withCurrent(LOYALTY_REWARDS, reward).map((n) => ({ value: `r${n}`, label: formatAmount(n) }))}
      />
      {section(t("loyalty.min_label"), t("loyalty.min_hint"))}
      <ChipGroup<string>
        value={`m${minAmount}`}
        onChange={(v) => setMinAmount(Number(v.slice(1)))}
        options={withCurrent(LOYALTY_MINIMUMS, minAmount).map((n) => ({ value: `m${n}`, label: n === 0 ? t("loyalty.min_any") : formatAmount(n) }))}
      />
      <AppText testID="loyalty-summary" variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>
        {minAmount > 0
          ? t("loyalty.summary", { count: every, min: formatAmount(minAmount), reward: formatAmount(reward) })
          : t("loyalty.summary_any", { count: every, reward: formatAmount(reward) })}
      </AppText>
      <ErrorText>{error}</ErrorText>
      {active ? (
        <Button testID="loyalty-remove" variant="ghost" label={t("loyalty.stop")} disabled={saving} onPress={() => void save(false)} />
      ) : null}
    </Screen>
  );
}
