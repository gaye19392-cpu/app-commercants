import type { LucideIcon } from "lucide-react-native";
import { CalendarX, ClipboardCheck, Ellipsis, Gift, House, PackageMinus, PackagePlus, PackageX, ShieldAlert, SlidersHorizontal } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { Movement } from "@/data/stockMovements";
import { movementValue, type LossReason, type MovementKind } from "@/domain/stockMovements";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";

export const MOVEMENT_ICON: Record<MovementKind, LucideIcon> = {
  restock: PackagePlus,
  loss: PackageMinus,
  count: ClipboardCheck,
  adjust: SlidersHorizontal,
};

export const REASON_ICON: Record<LossReason, LucideIcon> = {
  broken: PackageX,
  expired: CalendarX,
  stolen: ShieldAlert,
  own_use: House,
  gift: Gift,
  other: Ellipsis,
};

/** « +24 », « −3 », « 0 » (avec le vrai signe moins, plus lisible). */
export const signedQty = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

function tones(m: Pick<Movement, "kind" | "qtyDelta">): { bg: keyof Colors; fg: keyof Colors } {
  if (m.kind === "loss" || m.qtyDelta < 0) return { bg: "dangerSoft", fg: "danger" };
  if (m.qtyDelta > 0) return { bg: "primarySoft", fg: "primary" };
  return { bg: "surfaceMuted", fg: "textSecondary" };
}

/**
 * Ligne d'historique : icône du motif, produit, type et détail (avant → après, note),
 * quantité signée et valeur au prix d'achat.
 */
export function MovementLine({ m, showProduct = true, first }: { m: Movement; showProduct?: boolean; first?: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const Icon = m.kind === "loss" && m.reason ? REASON_ICON[m.reason] : MOVEMENT_ICON[m.kind];
  const { bg, fg } = tones(m);
  const kind = m.kind === "loss" && m.reason ? t(`stock_moves.reason_${m.reason}`) : t(`stock_moves.kind_${m.kind}`);
  const time = new Date(m.movedAt).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  const detail = [
    showProduct ? kind : null,
    m.qtyBefore !== null ? t("stock_moves.before_after", { before: m.qtyBefore, after: m.qtyBefore + m.qtyDelta }) : null,
    time,
  ]
    .filter(Boolean)
    .join(" · ");
  const value = movementValue(m);
  return (
    <View
      testID={`movement-${m.kind}`}
      accessible
      accessibilityLabel={`${showProduct ? m.product ?? "" : kind}, ${signedQty(m.qtyDelta)}. ${detail}${m.note ? `. ${m.note}` : ""}`}
      style={[styles.row, !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}
    >
      <View style={[styles.icon, { backgroundColor: theme.colors[bg] }]}>
        <Icon size={18} color={theme.colors[fg]} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyMd" style={styles.semi} numberOfLines={1}>{showProduct ? m.product ?? "—" : kind}</AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>{detail}</AppText>
        {m.note ? <AppText variant="caption" color="textSecondary" numberOfLines={2} style={{ fontStyle: "italic" }}>{m.note}</AppText> : null}
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <AppText variant="bodyMd" style={[styles.bold, { color: theme.colors[fg === "textSecondary" ? "text" : fg] }]}>{signedQty(m.qtyDelta)}</AppText>
        {value !== 0 && m.unitCost > 0 ? (
          <AppText variant="caption" color="textSecondary">{`${value < 0 ? "−" : "+"}${formatAmount(Math.abs(value))}`}</AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  icon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
