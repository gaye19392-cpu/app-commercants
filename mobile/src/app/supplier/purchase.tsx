import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";

import { AmountCard, AppText, Button, Card, NumPad, PaidNowPicker, paidNowAmount, Screen, TextField, type PaidNow } from "@/components";
import { loadSupplierCard, recordPurchase, type PaidMethod } from "@/data/suppliers";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits } from "@/lib/format";
import { useSession } from "@/store/session";

/** Nouvel achat : le montant, puis ce qui est payé tout de suite (rien, une partie, tout). */
export default function SupplierPurchaseScreen() {
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const { supplierId } = useLocalSearchParams<{ supplierId: string }>();
  const [card] = useState(() => loadSupplierCard(shopId, supplierId));
  const [digits, setDigits] = useState("");
  const [paid, setPaid] = useState<PaidNow>("none");
  const [partDigits, setPartDigits] = useState("");
  const [method, setMethod] = useState<PaidMethod>("cash");
  const [note, setNote] = useState("");
  const amount = Number(digits || 0);
  const paidNow = paidNowAmount(paid, amount, partDigits);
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
          disabled={amount <= 0 || (paid === "part" && (paidNow <= 0 || paidNow >= amount))}
          onPress={save}
        />
      }
    >
      <Card tone="surfaceMuted">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{name}</AppText>
      </Card>
      <AmountCard testID="purchase-amount" label={t("suppliers.purchase_amount")} amount={amount} />
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />

      <PaidNowPicker
        amount={amount}
        paid={paid}
        onPaid={setPaid}
        partDigits={partDigits}
        onPartDigits={setPartDigits}
        method={method}
        onMethod={setMethod}
      />
      <TextField label={t("suppliers.notes")} placeholder={t("suppliers.purchase_note_placeholder")} value={note} onChangeText={setNote} maxLength={200} />
    </Screen>
  );
}
