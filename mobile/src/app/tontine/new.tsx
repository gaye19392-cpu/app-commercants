import { router } from "expo-router";
import { Plus, X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { AppText, Button, ChipGroup, ErrorText, Screen, TextField } from "@/components";
import { createTontine } from "@/data/tontines";
import { addDays, todayIso } from "@/domain/debts";
import type { Frequency } from "@/domain/tontine";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { isValidSenegalMobile } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Start = "today" | "next_monday" | "next_month";

function startDate(choice: Start, today = todayIso()): string {
  if (choice === "today") return today;
  if (choice === "next_monday") {
    const day = new Date(`${today}T00:00:00Z`).getUTCDay();
    return addDays(today, ((8 - day) % 7) || 7);
  }
  const [y, m] = today.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
}

/** Nouvelle tontine : nom, cotisation, fréquence, début, membres dans l'ordre des tours. */
export default function NewTontineScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("weekly");
  const [start, setStart] = useState<Start>("today");
  const [members, setMembers] = useState([{ name: "", phone: "" }, { name: "", phone: "" }]);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<{ name: string; phone: string }>) =>
    setMembers((ms) => ms.map((m, j) => (j === i ? { ...m, ...patch } : m)));

  const save = () => {
    try {
      const id = createTontine({
        shopId,
        name,
        amount: Number(amount || 0),
        frequency,
        startDate: startDate(start),
        members: members.map((m) => {
          const digits = m.phone.replace(/\D/g, "");
          return { name: m.name, phone: isValidSenegalMobile(digits) ? `+221${digits}` : null };
        }),
      });
      haptic.success();
      router.replace({ pathname: "/tontine/[id]", params: { id } });
    } catch (e) {
      haptic.error();
      setError(t(`tontine.${(e as Error).message}`));
    }
  };

  return (
    <Screen title={t("tontine.new")} back subtitle={null} speech={t("tontine.new")} footer={<Button testID="tontine-create" label={t("tontine.create")} onPress={save} />}>
      <TextField testID="tontine-name" label={t("tontine.name")} placeholder={t("tontine.name_placeholder")} value={name} onChangeText={setName} maxLength={80} />
      <TextField testID="tontine-amount" label={t("tontine.amount")} value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="5000" />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("tontine.frequency")}</AppText>
      <ChipGroup<Frequency> value={frequency} onChange={setFrequency} options={(["daily", "weekly", "monthly"] as const).map((f) => ({ value: f, label: t(`tontine.f_${f}`) }))} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("tontine.start")}</AppText>
      <ChipGroup<Start> value={start} onChange={setStart} options={(["today", "next_monday", "next_month"] as const).map((s) => ({ value: s, label: t(`tontine.start_${s}`) }))} />
      <AppText variant="h2">{t("tontine.members")}</AppText>
      {members.map((m, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
          <View style={{ width: 32, height: 52, alignItems: "center", justifyContent: "center", borderRadius: theme.radius.md, backgroundColor: theme.colors.primarySoft, marginTop: 28 }}>
            <AppText color="primary" style={{ fontFamily: "Inter_700Bold" }}>{i + 1}</AppText>
          </View>
          <View style={{ flex: 1 }}>
            <TextField testID={`member-name-${i}`} label={t("tontine.member_name")} value={m.name} onChangeText={(v) => update(i, { name: v })} autoCapitalize="words" maxLength={80} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label={t("tontine.member_phone")} value={m.phone} onChangeText={(v) => update(i, { phone: v.replace(/\D/g, "").slice(0, 9) })} keyboardType="phone-pad" placeholder="77…" />
          </View>
          {members.length > 2 ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${t("common.cancel")} ${i + 1}`} onPress={() => setMembers((ms) => ms.filter((_, j) => j !== i))} style={{ marginTop: 42 }} hitSlop={8}>
              <X size={20} color={theme.colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>
      ))}
      <Button testID="member-add" variant="ghost" size="md" icon={Plus} label={t("tontine.add_member")} onPress={() => setMembers((ms) => [...ms, { name: "", phone: "" }])} />
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
