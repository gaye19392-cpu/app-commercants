import { useState } from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { DISCOUNT_PERCENTS, discountAmount, discountError, type Discount } from "@/domain/promo";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Segmented } from "./Misc";
import { NumPad } from "./NumPad";
import { AmountCard, ChipGroup } from "./Sales";

type Kind = Discount["kind"];

/**
 * Feuille « Remise sur la vente » : en % (5, 10, 15, 20) ou en F tapés au clavier.
 * Aperçu du total à payer ; une remise de tout le panier est refusée.
 */
export function DiscountSheet({ visible, subtotal, value, onApply, onClose }: {
  visible: boolean;
  subtotal: number;
  value: Discount | null;
  onApply: (d: Discount | null) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [kind, setKind] = useState<Kind>(value?.kind ?? "percent");
  const [percent, setPercent] = useState(value?.kind === "percent" ? value.value : 10);
  const [digits, setDigits] = useState(value?.kind === "amount" ? String(value.value) : "");
  const draft: Discount = kind === "percent" ? { kind, value: percent } : { kind, value: Number(digits || 0) };
  const error = discountError(subtotal, draft);
  const amount = error ? 0 : discountAmount(subtotal, draft);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t("discount.title")} />
      <SafeAreaView
        edges={["bottom"]}
        style={[styles.sheet, { backgroundColor: theme.colors.background, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl }]}
      >
        <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
        <AppText variant="h2">{t("discount.title")}</AppText>
        <Segmented<Kind>
          value={kind}
          onChange={setKind}
          options={[
            { value: "percent", label: t("discount.percent") },
            { value: "amount", label: t("discount.amount") },
          ]}
        />
        {kind === "percent" ? (
          <ChipGroup<string>
            value={String(percent)}
            onChange={(v) => setPercent(Number(v))}
            options={DISCOUNT_PERCENTS.map((p) => ({ value: String(p), label: `${p} %` }))}
          />
        ) : (
          <AmountCard testID="discount-amount" label={t("discount.amount_label")} amount={Number(digits || 0)} />
        )}
        <View testID="discount-preview" style={[styles.preview, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg }]}>
          <Row label={t("discount.subtotal")} value={formatAmount(subtotal)} />
          <Row label={t("discount.title")} value={`−${formatAmount(amount)}`} danger />
          <Row label={t("discount.to_pay")} value={formatAmount(subtotal - amount)} strong />
        </View>
        {error ? (
          <AppText variant="bodySm" color="danger">{t(`discount.${error}`)}</AppText>
        ) : null}
        {kind === "amount" ? (
          <NumPad showTripleZero backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key, 7))} />
        ) : null}
        <View style={{ flexDirection: "row", gap: 10 }}>
          {value ? (
            <View style={{ flex: 1 }}>
              <Button
                testID="discount-remove"
                variant="secondary"
                label={t("discount.remove")}
                onPress={() => {
                  onApply(null);
                  onClose();
                }}
              />
            </View>
          ) : null}
          <View style={{ flex: 1 }}>
            <Button
              testID="discount-apply"
              label={t("discount.apply")}
              disabled={amount <= 0}
              onPress={() => {
                haptic.tap();
                onApply(draft);
                onClose();
              }}
            />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function Row({ label, value, danger, strong }: { label: string; value: string; danger?: boolean; strong?: boolean }) {
  return (
    <View style={styles.row}>
      <AppText variant="bodySm" color="textSecondary">{label}</AppText>
      <AppText
        variant={strong ? "bodyLg" : "bodyMd"}
        color={danger ? "danger" : "text"}
        style={{ fontFamily: strong ? "Inter_700Bold" : "Inter_600SemiBold" }}
      >
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 12 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 4 },
  preview: { padding: 12, gap: 4 },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
