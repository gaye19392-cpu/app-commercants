import { router } from "expo-router";
import { useState } from "react";

import { AppText, Button, ChipGroup, ErrorText, QuantityStepper, Screen, TextField } from "@/components";
import { useGroupOrders } from "@/data/groupOrders";
import { addDays, todayIso } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { newId } from "@/lib/ids";

type Deadline = "1w" | "2w" | "1m";
const DAYS: Record<Deadline, number> = { "1w": 7, "2w": 14, "1m": 30 };

/** Proposer un achat groupé : produit, prix visé, quantité totale, date limite, ma part. */
export default function NewGroupOrderScreen() {
  const { t } = useTranslation();
  const propose = useGroupOrders((s) => s.propose);
  const [label, setLabel] = useState("");
  const [price, setPrice] = useState("");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState<Deadline>("2w");
  const [mine, setMine] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const targetPrice = Number(price || 0);
    const targetQty = Number(target || 0);
    if (label.trim().length < 2 || targetPrice <= 0 || targetQty < 2) return setError(t("group.invalid"));
    setBusy(true);
    setError(null);
    try {
      await propose({ id: newId(), product_label: label.trim(), target_price: targetPrice, target_qty: targetQty, deadline: addDays(todayIso(), DAYS[deadline]), my_qty: Math.min(mine, targetQty) });
      haptic.success();
      router.back();
    } catch {
      setError(t("group.need_internet"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={t("group.new")} back subtitle={null} speech={t("group.speech")} footer={<Button testID="group-create" label={t("group.create")} loading={busy} onPress={() => void save()} />}>
      <TextField testID="group-product" label={t("group.product")} placeholder={t("group.product_placeholder")} value={label} onChangeText={setLabel} maxLength={80} />
      <TextField testID="group-price" label={t("group.target_price")} value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="18000" />
      <TextField testID="group-target" label={t("group.target_qty")} value={target} onChangeText={(v) => setTarget(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="20" />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("group.deadline_label")}</AppText>
      <ChipGroup<Deadline> value={deadline} onChange={setDeadline} options={(["1w", "2w", "1m"] as const).map((d) => ({ value: d, label: t(`group.in_${d}`) }))} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("group.my_part")}</AppText>
      <QuantityStepper value={mine} onChange={(v) => setMine(Math.max(0, v))} label={t("group.my_part")} />
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
