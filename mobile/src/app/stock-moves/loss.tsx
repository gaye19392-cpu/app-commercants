import { router, useLocalSearchParams } from "expo-router";
import { Package, PackageMinus } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button, Card, EmptyState, ErrorText, Notice, ProductVisual, QuantityStepper, REASON_ICON, Screen, SearchBar, Tap, TextField } from "@/components";
import { useProduct, useStock, type Product } from "@/data/products";
import { recordLoss } from "@/data/stockMovements";
import { LOSS_REASONS, type LossReason } from "@/domain/stockMovements";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/**
 * Signaler une perte : produit, quantité, motif (cassé, périmé, volé, pris pour la maison,
 * offert, autre) et détail. Le stock baisse tout de suite ; la valeur perdue est au prix d'achat.
 */
export default function LossScreen() {
  // Depuis « À écouler vite » : produit, quantité et motif « périmé » déjà remplis.
  const { productId, qty, reason } = useLocalSearchParams<{ productId?: string; qty?: string; reason?: string }>();
  const [picked, setPicked] = useState<string | null>(productId ?? null);
  const product = useProduct(picked ?? "");
  if (!picked || !product) return <ProductPicker onPick={setPicked} />;
  const preset = picked === productId ? { qty: Number(qty) || undefined, reason: LOSS_REASONS.find((r) => r === reason) } : {};
  return <LossForm key={product.id} product={product} onChange={() => setPicked(null)} {...preset} />;
}

function ProductPicker({ onPick }: { onPick: (id: string) => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const [search, setSearch] = useState("");
  const items = useStock(shopId, search);
  return (
    <Screen title={t("stock_moves.loss_title")} back speech={t("stock_moves.loss_speech")}>
      <AppText variant="h2">{t("stock_moves.pick_product")}</AppText>
      {items.length === 0 && !search ? (
        <EmptyState icon={Package} title={t("stock.empty_title")} text={t("stock_moves.no_product")} />
      ) : (
        <>
          <SearchBar testID="loss-search" value={search} onChange={setSearch} placeholder={t("stock_moves.search")} />
          <Card>
            {items.length === 0 ? <AppText color="textSecondary">{t("stock.no_result")}</AppText> : null}
            {items.map((p, i) => (
              <Tap
                key={p.id}
                testID="loss-product"
                accessibilityRole="button"
                accessibilityLabel={`${p.name}, ${t("stock_moves.in_stock", { count: p.stockQty })}`}
                onPress={() => onPick(p.id)}
                style={({ pressed }) => [
                  styles.pickRow,
                  i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <Thumb product={p} />
                <AppText variant="bodyMd" style={[styles.semi, { flex: 1 }]} numberOfLines={1}>{p.name}</AppText>
                <AppText variant="bodySm" color={p.stockQty <= 0 ? "danger" : "textSecondary"}>{t("stock_moves.in_stock", { count: p.stockQty })}</AppText>
              </Tap>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}

function Thumb({ product, size = 40 }: { product: Product; size?: number }) {
  const theme = useTheme();
  return (
    <View style={[styles.thumb, { width: size, height: size, borderRadius: size / 3, backgroundColor: theme.colors.surfaceMuted }]}>
      <ProductVisual name={product.name} photo={product.localPhotoUri} size={size} />
    </View>
  );
}

function LossForm({ product, onChange, qty: initialQty, reason: initialReason }: { product: Product; onChange: () => void; qty?: number; reason?: LossReason }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const [qty, setQty] = useState(initialQty && initialQty > 0 ? initialQty : 1);
  const [reason, setReason] = useState<LossReason | null>(initialReason ?? null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const value = qty * product.buyPrice;

  const save = () => {
    if (!reason) return;
    try {
      recordLoss(shopId, product.id, qty, reason, note);
      haptic.success();
      router.back();
    } catch {
      haptic.error();
      setError(t("common.error_generic"));
    }
  };

  return (
    <Screen
      title={t("stock_moves.loss_title")}
      back
      speech={t("stock_moves.loss_speech")}
      footer={<Button testID="loss-save" icon={PackageMinus} variant="danger" label={t("stock_moves.loss_save")} disabled={!reason} onPress={save} />}
    >
      <Card>
        <View style={styles.productRow}>
          <Thumb product={product} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="bodyLg" style={styles.semi} numberOfLines={2}>{product.name}</AppText>
            <AppText variant="bodySm" color="textSecondary">{t("stock_moves.in_stock", { count: product.stockQty })}</AppText>
          </View>
          <Button testID="loss-change-product" variant="ghost" size="md" label={t("stock_moves.change_product")} onPress={onChange} />
        </View>
      </Card>

      <Card>
        <AppText variant="bodyMd" style={styles.semi}>{t("stock_moves.qty_lost")}</AppText>
        <View testID="loss-qty">
          <QuantityStepper value={qty} onChange={(v) => setQty(Math.max(1, v))} label={t("stock_moves.qty_lost")} />
        </View>
      </Card>

      <View style={{ gap: 10 }}>
        <AppText variant="bodyMd" style={styles.semi}>{t("stock_moves.reason")}</AppText>
        <View style={styles.reasons} accessibilityRole="radiogroup">
          {LOSS_REASONS.map((r) => {
            const Icon = REASON_ICON[r];
            const active = r === reason;
            return (
              <Tap
                key={r}
                testID={`reason-${r}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(`stock_moves.reason_${r}`)}
                onPress={() => {
                  haptic.tap();
                  setReason(r);
                }}
                style={({ pressed }) => [
                  styles.reason,
                  {
                    backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                    opacity: pressed ? 0.85 : 1,
                    ...(active ? {} : theme.shadow("sm")),
                  },
                ]}
              >
                <View style={[styles.reasonIcon, { backgroundColor: active ? "rgba(255,255,255,0.14)" : theme.colors.surfaceMuted }]}>
                  <Icon size={20} color={active ? theme.colors.onPrimary : theme.colors.text} />
                </View>
                <AppText variant="bodySm" color={active ? "onPrimary" : "text"} style={styles.semi} numberOfLines={2}>
                  {t(`stock_moves.reason_${r}`)}
                </AppText>
              </Tap>
            );
          })}
        </View>
      </View>

      <TextField testID="loss-note" label={t("stock_moves.note")} placeholder={t("stock_moves.note_placeholder")} value={note} onChangeText={setNote} maxLength={200} />

      {qty > product.stockQty ? <Notice tone="accentSoft" color="accentText">{t("stock_moves.loss_more_than_stock", { count: product.stockQty })}</Notice> : null}
      {product.buyPrice > 0 ? (
        <View testID="loss-value" style={[styles.value, { backgroundColor: theme.colors.dangerSoft }]}>
          <AppText variant="bodyMd" color="danger" style={styles.semi}>{t("stock_moves.loss_value", { amount: formatAmount(value) })}</AppText>
        </View>
      ) : (
        <Notice tone="surfaceMuted" color="textSecondary">{t("stock_moves.loss_no_cost")}</Notice>
      )}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pickRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  thumb: { overflow: "hidden", alignItems: "center", justifyContent: "center" },
  productRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  reason: { width: "48%", flexGrow: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 16, minHeight: 64 },
  reasonIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  value: { padding: 14, borderRadius: 16 },
  semi: { fontFamily: "Inter_600SemiBold" },
});
