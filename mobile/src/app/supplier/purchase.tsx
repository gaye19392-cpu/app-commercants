import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AmountCard, AppText, Button, Card, ChipGroup, Notice, NumPad, PaymentPicker, Screen, TextField } from "@/components";
import { loadSupplierCard, recordPurchase, type PaidMethod } from "@/data/suppliers";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";

type Paid = "none" | "part" | "all";
const METHODS: PaidMethod[] = ["cash", "wave", "orange_money"];

/** Nouvel achat : le montant, puis ce qui est payé tout de suite (rien, une partie, tout). */
export default function SupplierPurchaseScreen() {
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const { supplierId } = useLocalSearchParams<{ supplierId: string }>();
  const [card] = useState(() => loadSupplierCard(shopId, supplierId));
  const [digits, setDigits] = useState("");
  const [paid, setPaid] = useState<Paid>("none");
  const [partDigits, setPartDigits] = useState("");
  const [method, setMethod] = useState<PaidMethod>("cash");
  const [note, setNote] = useState("");
  const amount = Number(digits || 0);
  const part = Math.min(Number(partDigits || 0), amount);
  const paidNow = paid === "all" ? amount : paid === "part" ? part : 0;
  const name = card.supplier?.name ?? "";

  const save = () => {
    recordPurchase({ shopId, supplierId, amount, paidNow, method, note });
    haptic.success();
    router.back();
  };

  return (
    <Screen
      title={t("suppliers.purchase")}
      back
      speech={t("suppliers.purchase_speech")}
      footer={
        <Button
          testID="purchase-save"
          label={t("suppliers.purchase_save")}
          disabled={amount <= 0 || (paid === "part" && (part <= 0 || part >= amount))}
          onPress={save}
        />
      }
    >
      <Card tone="surfaceMuted">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{name}</AppText>
      </Card>
      <AmountCard testID="purchase-amount" label={t("suppliers.purchase_amount")} amount={amount} />
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />

      <View style={{ gap: 8 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("suppliers.paid_now")}</AppText>
        <ChipGroup<Paid>
          value={paid}
          onChange={setPaid}
          options={(["none", "part", "all"] as const).map((p) => ({ value: p, label: t(`suppliers.paid_${p}`) }))}
        />
      </View>
      {paid === "part" ? (
        <TextField
          testID="purchase-part"
          label={t("suppliers.paid_part_amount")}
          value={partDigits ? formatAmount(part, false) : ""}
          onChangeText={(v) => setPartDigits(v.replace(/\D/g, "").slice(0, 9))}
          keyboardType="number-pad"
          placeholder="0"
        />
      ) : null}
      {paidNow > 0 ? (
        <View style={{ gap: 8 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("suppliers.method")}</AppText>
          <PaymentPicker<PaidMethod> value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={setMethod} />
        </View>
      ) : null}
      {amount > 0 && paidNow < amount ? (
        <Notice>{t("suppliers.left_after", { amount: formatAmount(amount - paidNow) })}</Notice>
      ) : null}
      <TextField label={t("suppliers.notes")} placeholder={t("suppliers.purchase_note_placeholder")} value={note} onChangeText={setNote} maxLength={200} />
    </Screen>
  );
}
