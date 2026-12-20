/** Prix d'achat qui changent : avertissement sur la fiche, historique des prix, alerte de marge. */
import { ArrowRight, TrendingDown, TrendingUp } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { percentChange, sellSuggestions, type MarginAlert, type PriceChange, type SellSuggestion } from "@/domain/priceChanges";
import { useTranslation } from "@/i18n";
import { formatAmount, formatDay } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { Tap } from "./Tap";

const signed = (p: number | null) => (p === null ? "" : ` (${p > 0 ? "+" : "−"}${Math.abs(p)} %)`);

function suggestionLabel(s: SellSuggestion, t: (k: string, v: Record<string, string | number>) => string, oldBuy: number, oldSell: number) {
  return s.kind === "same_margin"
    ? t("prices.keep_margin", { margin: formatAmount(oldSell - oldBuy), price: formatAmount(s.price) })
    : t("prices.keep_percent", { percent: Math.round(((oldSell - oldBuy) / oldBuy) * 100), price: formatAmount(s.price) });
}

/**
 * Fiche produit : le prix d'achat tapé est différent de l'ancien. Hausse : la marge
 * baisse, deux prix de vente proposés. Baisse : la marge monte.
 */
export function BuyPriceChange({ oldBuy, oldSell, newBuy, sell, onPick }: { oldBuy: number; oldSell: number; newBuy: number; sell: number; onPick: (price: number) => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (oldBuy <= 0 || newBuy <= 0 || newBuy === oldBuy) return null;
  const up = newBuy > oldBuy;
  const marginBefore = oldSell - oldBuy;
  const marginNow = sell - newBuy;
  const suggestions = sellSuggestions(oldBuy, oldSell, newBuy, sell);
  const kept = up && marginNow >= marginBefore;
  const tone = up && !kept ? "danger" : "primary";
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <View testID="product-buy-change" style={[styles.change, { backgroundColor: theme.colors[up && !kept ? "dangerSoft" : "primarySoft"], borderRadius: theme.radius.md }]}>
      <View style={styles.row}>
        <Icon size={18} color={theme.colors[tone]} />
        <AppText variant="bodyMd" color={tone} style={{ flex: 1, fontFamily: "Inter_700Bold" }}>
          {t(up ? "prices.buy_up" : "prices.buy_down", { from: formatAmount(oldBuy), to: formatAmount(newBuy) })}
          {signed(percentChange(oldBuy, newBuy))}
        </AppText>
      </View>
      <AppText variant="bodySm" color={tone}>
        {kept
          ? t("prices.margin_kept", { amount: formatAmount(marginNow) })
          : t("prices.margin_moves", { from: formatAmount(marginBefore), to: formatAmount(marginNow) })}
      </AppText>
      {up && !kept && suggestions.length ? (
        <View style={{ gap: 6 }}>
          <AppText variant="caption" color="textSecondary">{t("prices.suggest_title")}</AppText>
          {suggestions.map((s) => (
            <Tap
              key={s.kind}
              testID={`product-suggest-${s.kind}`}
              accessibilityRole="button"
              onPress={() => onPick(s.price)}
              style={({ pressed }) => [styles.suggest, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, opacity: pressed ? 0.8 : 1 }]}
            >
              <AppText variant="bodySm" style={{ flex: 1 }}>{suggestionLabel(s, (k, v) => t(k, v), oldBuy, oldSell)}</AppText>
              <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(s.price)}</AppText>
            </Tap>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function Arrow({ from, to, tone }: { from: number; to: number; tone: "danger" | "primary" | "text" }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { gap: 4 }]}>
      <AppText variant="bodySm" color="textSecondary">{formatAmount(from)}</AppText>
      <ArrowRight size={13} color={theme.colors.textSecondary} />
      <AppText variant="bodySm" color={tone} style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(to)}</AppText>
    </View>
  );
}

/** Fiche produit : les derniers changements de prix (achat et vente). */
export function PriceHistoryCard({ changes, suppliers }: { changes: PriceChange[]; suppliers: Map<string, string> }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (!changes.length) return null;
  return (
    <Card testID="product-price-history" style={{ gap: 0 }}>
      <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold", marginBottom: 4 }}>{t("prices.history_title")}</AppText>
      {changes.slice(0, 6).map((c, i) => {
        const supplier = c.supplierId ? suppliers.get(c.supplierId) : null;
        return (
          <View key={c.id} style={[styles.histRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}>
            <View style={{ width: 64 }}>
              <AppText variant="bodySm" style={{ fontFamily: "Inter_600SemiBold" }}>{formatDay(c.changedAt)}</AppText>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              {c.newBuy !== c.oldBuy ? (
                <View style={[styles.row, { gap: 6 }]}>
                  <AppText variant="caption" color="textSecondary" style={{ width: 44 }}>{t("prices.buy")}</AppText>
                  <Arrow from={c.oldBuy} to={c.newBuy} tone={c.newBuy > c.oldBuy ? "danger" : "primary"} />
                </View>
              ) : null}
              {c.newSell !== c.oldSell ? (
                <View style={[styles.row, { gap: 6 }]}>
                  <AppText variant="caption" color="textSecondary" style={{ width: 44 }}>{t("prices.sell")}</AppText>
                  <Arrow from={c.oldSell} to={c.newSell} tone="text" />
                </View>
              ) : null}
              <AppText variant="caption" color="textSecondary">
                {supplier ? t("prices.source_supplier", { name: supplier }) : t(`prices.source_${c.source}`)}
              </AppText>
            </View>
          </View>
        );
      })}
    </Card>
  );
}

/** Écran « Marges en baisse » : un produit, sa hausse et les prix de vente proposés. */
export function MarginAlertCard({ alert, supplier, onApply, onKeep, onOpen }: { alert: MarginAlert; supplier: string | null; onApply: (price: number) => void; onKeep: () => void; onOpen: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const c = alert.change;
  return (
    <Card testID={`margin-alert-${alert.product.id}`} style={{ gap: 10 }}>
      <Tap accessibilityRole="button" onPress={onOpen} style={{ gap: 2 }}>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{alert.product.name}</AppText>
        <AppText variant="caption" color="textSecondary">
          {supplier ? t("prices.alert_when_supplier", { date: formatDay(c.changedAt), name: supplier }) : t("prices.alert_when", { date: formatDay(c.changedAt) })}
        </AppText>
      </Tap>
      <View style={[styles.stats, { gap: 8 }]}>
        <View style={[styles.stat, { backgroundColor: theme.colors.dangerSoft, borderRadius: theme.radius.md }]}>
          <AppText variant="caption" color="danger">{t("prices.buy_price")}{signed(alert.buyPercent)}</AppText>
          <Arrow from={c.oldBuy} to={c.newBuy} tone="danger" />
        </View>
        <View style={[styles.stat, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.md }]}>
          <AppText variant="caption" color="textSecondary">{t("prices.unit_margin")}</AppText>
          <Arrow from={alert.marginBefore} to={alert.marginNow} tone={alert.marginNow < 0 ? "danger" : "text"} />
        </View>
      </View>
      <AppText variant="bodySm" color="textSecondary">{t("prices.alert_sell", { price: formatAmount(c.newSell) })}</AppText>
      {alert.suggestions.map((s) => (
        <Button
          key={s.kind}
          testID={`margin-apply-${alert.product.id}-${s.kind}`}
          size="md"
          variant={s.kind === "same_margin" ? "primary" : "soft"}
          label={t("prices.apply", { price: formatAmount(s.price) })}
          onPress={() => onApply(s.price)}
        />
      ))}
      {alert.suggestions[0] ? (
        <AppText variant="caption" color="textSecondary" align="center">{suggestionLabel(alert.suggestions[0], (k, v) => t(k, v), c.oldBuy, c.oldSell)}</AppText>
      ) : null}
      <Button testID={`margin-keep-${alert.product.id}`} size="md" variant="ghost" label={t("prices.keep", { price: formatAmount(c.newSell) })} onPress={onKeep} />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  change: { padding: 12, gap: 8 },
  suggest: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  histRow: { flexDirection: "row", gap: 10, paddingVertical: 10 },
  stats: { flexDirection: "row" },
  stat: { flex: 1, padding: 10, gap: 4 },
});
