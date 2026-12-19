import { router } from "expo-router";
import { BellRing, ShieldAlert } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AmountCard, AppText, Button, ChipGroup, ChoiceCard, ErrorText, NumPad, Screen } from "@/components";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";

const PRESETS = ["25000", "50000", "100000"] as const;
type Preset = (typeof PRESETS)[number] | "other";

/**
 * Plafond de crédit des employés (patron) : au-delà, le patron reçoit une notification, ou
 * le crédit est refusé sur le téléphone de l'employé.
 */
export default function CreditLimitScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const [digits, setDigits] = useState(shop.creditLimit ? String(shop.creditLimit) : "");
  const [block, setBlock] = useState(shop.creditLimitBlock);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amount = Number(digits || 0);
  const preset: Preset = (PRESETS as readonly string[]).includes(digits) ? (digits as Preset) : "other";

  const save = async (limit: number | null) => {
    setSaving(true);
    setError(null);
    try {
      await useSession.getState().saveShopProfile({ creditLimit: limit, creditLimitBlock: block });
      haptic.success();
      router.back();
    } catch {
      haptic.error();
      setError(t("staff.error_generic"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      title={t("staff.limit_title")}
      back
      speech={t("staff.limit_speech")}
      footer={<Button testID="limit-save" label={t("staff.limit_save")} disabled={amount <= 0} loading={saving} onPress={() => void save(amount)} />}
    >
      <AppText variant="bodyMd" color="textSecondary">
        {t("staff.limit_intro")}
      </AppText>
      <AmountCard testID="limit-amount" label={t("staff.limit_amount")} amount={amount} />
      <ChipGroup<Preset>
        value={preset}
        onChange={(v) => v !== "other" && setDigits(v)}
        options={[...PRESETS.map((p) => ({ value: p as Preset, label: formatAmount(Number(p)) })), { value: "other" as Preset, label: t("staff.limit_other") }]}
      />
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />

      <View style={{ gap: 10 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
          {t("staff.limit_above")}
        </AppText>
        <ChoiceCard
          testID="limit-notify"
          icon={BellRing}
          title={t("staff.limit_notify")}
          secondary={t("staff.limit_notify_hint")}
          selected={!block}
          onPress={() => setBlock(false)}
        />
        <ChoiceCard
          testID="limit-block"
          icon={ShieldAlert}
          title={t("staff.limit_block")}
          secondary={t("staff.limit_block_hint")}
          selected={block}
          onPress={() => setBlock(true)}
        />
      </View>
      <ErrorText>{error}</ErrorText>
      {shop.creditLimit ? (
        <Button testID="limit-remove" variant="ghost" label={t("staff.limit_remove")} disabled={saving} onPress={() => void save(null)} />
      ) : null}
    </Screen>
  );
}
