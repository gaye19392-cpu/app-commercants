/** Fournisseurs : une ligne de la liste (nom, dernier mouvement, ce qu'on lui doit). */
import { ChevronRight } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { PaidMethod } from "@/data/suppliers";
import type { SupplierLine } from "@/domain/suppliers";
import { useTranslation } from "@/i18n";
import { formatAmount, formatDay } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Avatar } from "./Debts";
import { TextField } from "./Field";
import { Notice } from "./Misc";
import { ChipGroup, PaymentPicker } from "./Sales";
import { Tap } from "./Tap";

export function SupplierRow({ line, onPress, testID }: { line: SupplierLine; onPress: () => void; testID?: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const owes = line.owed > 0;
  const status = owes
    ? line.lastAt
      ? t("suppliers.last", { date: formatDay(line.lastAt) })
      : ""
    : line.owed < 0
      ? t("suppliers.advance", { amount: formatAmount(-line.owed) })
      : line.lastAt
        ? t("suppliers.up_to_date")
        : t("suppliers.never");
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${line.name}, ${owes ? `${t("suppliers.owe")} ${formatAmount(line.owed)}` : status}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") },
      ]}
    >
      <Avatar name={line.name} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{line.name}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText variant="caption" color={owes ? "textSecondary" : "primary"} numberOfLines={1} style={{ flex: 1 }}>{status}</AppText>
          {owes ? (
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(line.owed)}</AppText>
          ) : null}
        </View>
      </View>
      <ChevronRight size={18} color={theme.colors.textSecondary} />
    </Tap>
  );
}

export type PaidNow = "none" | "part" | "all";
const METHODS: PaidMethod[] = ["cash", "wave", "orange_money"];

/** Montant payé tout de suite pour un achat de `amount`. */
export function paidNowAmount(paid: PaidNow, amount: number, partDigits: string): number {
  return paid === "all" ? amount : paid === "part" ? Math.min(Number(partDigits || 0), amount) : 0;
}

/** Ce qui est payé tout de suite pour un achat : rien (crédit), une partie, tout ; et avec quoi. */
export function PaidNowPicker({ amount, paid, onPaid, partDigits, onPartDigits, method, onMethod }: {
  amount: number;
  paid: PaidNow;
  onPaid: (p: PaidNow) => void;
  partDigits: string;
  onPartDigits: (v: string) => void;
  method: PaidMethod;
  onMethod: (m: PaidMethod) => void;
}) {
  const { t } = useTranslation();
  const paidNow = paidNowAmount(paid, amount, partDigits);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 8 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("suppliers.paid_now")}</AppText>
        <ChipGroup<PaidNow>
          value={paid}
          onChange={onPaid}
          options={(["none", "part", "all"] as const).map((p) => ({ value: p, label: t(`suppliers.paid_${p}`) }))}
        />
      </View>
      {paid === "part" ? (
        <TextField
          testID="purchase-part"
          label={t("suppliers.paid_part_amount")}
          value={partDigits ? formatAmount(paidNow, false) : ""}
          onChangeText={(v) => onPartDigits(v.replace(/\D/g, "").slice(0, 9))}
          keyboardType="number-pad"
          placeholder="0"
        />
      ) : null}
      {paidNow > 0 ? (
        <View style={{ gap: 8 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("suppliers.method")}</AppText>
          <PaymentPicker<PaidMethod> value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={onMethod} />
        </View>
      ) : null}
      {amount > 0 && paidNow < amount ? <Notice>{t("suppliers.left_after", { amount: formatAmount(amount - paidNow) })}</Notice> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
});
