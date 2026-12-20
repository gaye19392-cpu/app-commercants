/** Dates de péremption : champ de date, délai en pastille, lots de la fiche produit. */
import { CalendarClock, X } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { removeLot, useProductLots } from "@/data/expiry";
import type { LotLeft } from "@/domain/expiry";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatDay } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Card } from "./Card";
import { TextField } from "./Field";
import { Tap } from "./Tap";

/** Chiffres tapés → « JJ/MM/AAAA » (les barres s'ajoutent toutes seules). */
export function maskDate(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}

export function ExpiryDateField({ value, onChange, error, testID }: { value: string; onChange: (v: string) => void; error?: string | null; testID?: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <TextField
      testID={testID}
      label={t("expiry.field_label")}
      secondary={t("expiry.field_hint")}
      placeholder={t("expiry.field_placeholder")}
      value={value}
      onChangeText={(v) => onChange(maskDate(v))}
      keyboardType="number-pad"
      maxLength={10}
      error={error}
      style={{ backgroundColor: theme.colors.surfaceMuted }}
    />
  );
}

/** « Périmé depuis 2 jours », « Périme demain », « Dans 5 jours », ou la date. */
export function useWhen() {
  const { t } = useTranslation();
  return (daysLeft: number, date: string) =>
    daysLeft < 0
      ? t("expiry.when_expired", { count: -daysLeft })
      : daysLeft === 0
        ? t("expiry.when_today")
        : daysLeft === 1
          ? t("expiry.when_tomorrow")
          : daysLeft <= 7
            ? t("expiry.when_days", { count: daysLeft })
            : formatDay(date);
}

const TONES: Record<LotLeft["status"], { bg: keyof Colors; fg: keyof Colors }> = {
  expired: { bg: "dangerSoft", fg: "danger" },
  soon: { bg: "dangerSoft", fg: "danger" },
  ok: { bg: "primarySoft", fg: "primary" },
};

export function ExpiryPill({ daysLeft, date, status, testID }: { daysLeft: number; date: string; status: LotLeft["status"]; testID?: string }) {
  const theme = useTheme();
  const when = useWhen();
  const tone = TONES[status];
  return (
    <View testID={testID} style={[styles.pill, { backgroundColor: theme.colors[tone.bg] }]}>
      <CalendarClock size={13} color={theme.colors[tone.fg]} />
      <AppText variant="caption" color={tone.fg} style={{ fontFamily: "Inter_700Bold" }}>{when(daysLeft, date)}</AppText>
    </View>
  );
}

/** Fiche produit : les lots notés, ce qu'il en reste, et le retrait d'un lot. */
export function ProductLotsCard({ productId, stockQty }: { productId: string; stockQty: number }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const lots = useProductLots(productId, stockQty);
  if (!lots.length) return null;
  return (
    <Card testID="product-lots" style={{ gap: 4 }}>
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("expiry.lots_title")}</AppText>
      <AppText variant="bodySm" color="textSecondary">{t("expiry.lots_hint")}</AppText>
      {lots.map((lot, i) => {
        const sold = lot.left <= 0;
        return (
          <View key={lot.id} style={[styles.lot, { borderTopColor: theme.colors.border, borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth, opacity: sold ? 0.55 : 1 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{formatDay(lot.expiresOn)}</AppText>
              <AppText variant="caption" color="textSecondary">
                {sold ? t("expiry.lot_sold", { qty: lot.qty }) : t("expiry.lot_left", { left: lot.left, qty: lot.qty })}
              </AppText>
            </View>
            {sold || lot.status === "ok" ? null : <ExpiryPill daysLeft={lot.daysLeft} date={lot.expiresOn} status={lot.status} />}
            <Tap
              testID={`lot-remove-${lot.id}`}
              accessibilityRole="button"
              accessibilityLabel={t("expiry.lot_remove")}
              hitSlop={10}
              onPress={() => {
                haptic.tap();
                removeLot(lot.id);
              }}
              style={[styles.remove, { backgroundColor: theme.colors.surfaceMuted }]}
            >
              <X size={16} color={theme.colors.textSecondary} />
            </Tap>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  lot: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  remove: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
});
