import { router, useLocalSearchParams } from "expo-router";
import { CircleCheck, Wallet } from "lucide-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { Animation, AppText, Button, Card, Notice, NumPad, PaymentPicker, Screen, UndoBanner } from "@/components";
import { cancelSupplierEntry, recordSupplierPayment, useSupplierCard, type PaidMethod } from "@/data/suppliers";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const METHODS: PaidMethod[] = ["cash", "wave", "orange_money"];

/** Payer un fournisseur : combien, avec quoi ; la dépense sort de la caisse. */
export default function SupplierPayScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const { supplierId } = useLocalSearchParams<{ supplierId: string }>();
  const card = useSupplierCard(shopId, supplierId);
  const [digits, setDigits] = useState("");
  const [method, setMethod] = useState<PaidMethod>("cash");
  const [done, setDone] = useState<{ id: string; amount: number } | null>(null);
  const [undone, setUndone] = useState(false);
  const hide = useCallback(() => setUndone(true), []);
  const name = card.supplier?.name ?? "";
  const amount = Number(digits || 0);

  if (done) {
    const settled = card.owed <= 0;
    const text = settled ? t("suppliers.pay_settled", { name }) : t("suppliers.pay_left", { name, amount: formatAmount(card.owed) });
    return (
      <Screen
        title={t("suppliers.pay_done")}
        back
        speech={text}
        footer={<Button testID="supplier-pay-back" label={t("suppliers.back_to_supplier")} onPress={() => router.back()} />}
      >
        {settled ? (
          <View style={{ alignItems: "center" }}>
            <Animation name="success" size={140} testID="anim-success" />
          </View>
        ) : null}
        <Card tone="primarySoft" testID="supplier-pay-done">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <CircleCheck size={24} color={theme.colors.primary} />
            <AppText variant="h1" color="primary">{t("suppliers.pay_done")}</AppText>
          </View>
          <AppText variant="amountXl" style={{ marginTop: 6 }}>{formatAmount(done.amount)}</AppText>
          <AppText variant="bodyMd">{text}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t(`payment.${method}`)}</AppText>
        </Card>
        {!undone ? (
          <UndoBanner
            message={t("suppliers.pay_done")}
            undoLabel={t("common.cancel")}
            onUndo={() => {
              cancelSupplierEntry("payment", done.id);
              setDone(null);
              setDigits("");
              setUndone(true);
            }}
            onHide={hide}
          />
        ) : null}
      </Screen>
    );
  }

  const owed = Math.max(card.owed, 0);
  const quick = owed > 0 ? [owed, 5000, 10000].filter((v, i) => i === 0 || v < owed) : [5000, 10000, 25000];
  const save = () => {
    const id = recordSupplierPayment({ shopId, supplierId, amount, method });
    haptic.success();
    setUndone(false);
    setDone({ id, amount });
  };

  return (
    <Screen
      title={t("suppliers.pay_title")}
      back
      speech={t("suppliers.pay_speech", { name })}
      footer={<Button testID="supplier-pay-save" label={t("suppliers.pay_save")} disabled={amount <= 0} onPress={save} />}
    >
      <Card tone="surfaceMuted">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{name}</AppText>
        <AppText variant="bodySm" color="textSecondary">{`${t("suppliers.owe")} · ${formatAmount(owed)}`}</AppText>
      </Card>
      <AppText variant="h2">{t("suppliers.pay_heading")}</AppText>
      <AppText variant="amountXl" color="primary" testID="supplier-pay-amount">{formatAmount(amount)}</AppText>
      <View style={{ gap: 8 }}>
        {quick.map((v, i) => (
          <Button
            key={v}
            testID={owed > 0 && i === 0 ? "supplier-pay-all" : `supplier-pay-${v}`}
            variant="soft"
            size="md"
            label={owed > 0 && i === 0 ? t("suppliers.pay_all", { amount: formatAmount(owed) }) : formatAmount(v)}
            onPress={() => setDigits(String(v))}
          />
        ))}
      </View>
      <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("suppliers.method")}</AppText>
      <PaymentPicker<PaidMethod> value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={setMethod} />
      <Notice icon={Wallet}>{t("suppliers.cash_hint")}</Notice>
    </Screen>
  );
}
