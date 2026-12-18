import { router, usePreventRemove } from "expo-router";
import { CheckCircle2, ClipboardCheck, History } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Alert, Platform, StyleSheet, TextInput, View } from "react-native";

import { AppText, Button, FilterPills, Notice, ProgressBar, Screen, SearchBar, signedQty } from "@/components";
import { useStock } from "@/data/products";
import { recordInventory } from "@/data/stockMovements";
import { inventoryResult, parseCount, type InventoryResult } from "@/domain/stockMovements";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Filter = "todo" | "done" | "gap";
const nameKey = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Inventaire : on compte ce qu'il y a vraiment dans la boutique, produit par produit.
 * L'écart avec le stock noté est enregistré (un mouvement « inventaire » par produit compté) ;
 * les produits laissés vides ne changent pas.
 */
export default function InventoryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const shopId = useSession((s) => s.shop!.id);
  const all = useStock(shopId, "");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("todo");
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [done, setDone] = useState<InventoryResult | null>(null);

  const products = useMemo(() => [...all].sort((a, b) => nameKey(a.name).localeCompare(nameKey(b.name))), [all]);
  const lines = products.map((p) => ({ product: p, counted: parseCount(counts[p.id] ?? "") }));
  const result = inventoryResult(lines.map((l) => ({ productId: l.product.id, expected: l.product.stockQty, counted: l.counted, unitCost: l.product.buyPrice })));
  const shown = lines.filter((l) => {
    if (search.trim() && !nameKey(l.product.name).includes(nameKey(search.trim()))) return false;
    if (filter === "todo") return l.counted === null;
    if (filter === "done") return l.counted !== null;
    return l.counted !== null && l.counted !== l.product.stockQty;
  });
  const gaps = lines.filter((l) => l.counted !== null && l.counted !== l.product.stockQty).length;

  // Ne pas perdre un comptage en cours en revenant en arrière par erreur.
  const [leaving, setLeaving] = useState(false);
  const dirty = result.counted > 0 && !done && !leaving;
  usePreventRemove(dirty && Platform.OS !== "web", ({ repeat }) => {
    Alert.alert(t("stock_moves.inv_leave_title"), t("stock_moves.inv_leave_text"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("stock_moves.inv_leave"),
        style: "destructive",
        onPress: () => {
          setLeaving(true);
          repeat();
        },
      },
    ]);
  });

  const save = () => {
    const toSave = lines.filter((l) => l.counted !== null).map((l) => ({ productId: l.product.id, counted: l.counted! }));
    recordInventory(shopId, toSave);
    haptic.success();
    setDone(result);
  };

  if (done) {
    return (
      <Screen
        key="done"
        title={t("stock_moves.inv_title")}
        back
        speech={t("stock_moves.inv_done_text", { counted: done.counted, exact: done.exact })}
        footer={
          <View style={{ gap: 8 }}>
            <Button testID="inventory-history" icon={History} label={t("stock_moves.hist_title")} onPress={() => router.replace("/stock-moves/history")} />
            <Button variant="ghost" label={t("product_import.see_stock")} onPress={() => router.back()} />
          </View>
        }
      >
        <View testID="inventory-done" style={styles.done}>
          <View style={[styles.doneIcon, { backgroundColor: theme.colors.primarySoft }]}>
            <CheckCircle2 size={44} color={theme.colors.primary} />
          </View>
          <AppText variant="h2" align="center">{t("stock_moves.inv_done_title")}</AppText>
          <AppText variant="bodyMd" color="textSecondary" align="center">{t("stock_moves.inv_done_text", { counted: done.counted, exact: done.exact })}</AppText>
          {done.missingQty ? (
            <AppText variant="bodyMd" color="danger" align="center">{t("stock_moves.inv_done_missing", { qty: done.missingQty, amount: formatAmount(done.missingValue) })}</AppText>
          ) : null}
          {done.surplusQty ? (
            <AppText variant="bodyMd" color="primary" align="center">{t("stock_moves.inv_done_surplus", { qty: done.surplusQty, amount: formatAmount(done.surplusValue) })}</AppText>
          ) : null}
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      key="count"
      title={t("stock_moves.inv_title")}
      back
      speech={t("stock_moves.inv_speech")}
      footer={
        <Button
          testID="inventory-save"
          icon={ClipboardCheck}
          label={result.counted ? t("stock_moves.inv_save", { count: result.counted }) : t("stock_moves.inv_nothing")}
          disabled={result.counted === 0}
          onPress={save}
        />
      }
    >
      {/* Avancement et écarts, mis à jour à chaque chiffre tapé. */}
      <View testID="inventory-summary" style={[styles.hero, { backgroundColor: theme.colors.primary }]}>
        <View style={styles.heroTop}>
          <AppText variant="h2" color="onPrimary">{t("stock_moves.inv_progress", { counted: result.counted, total: products.length })}</AppText>
          {result.exact ? <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.7 }}>{t("stock_moves.inv_exact", { count: result.exact })}</AppText> : null}
        </View>
        <ProgressBar value={products.length ? result.counted / products.length : 0} color="onPrimary" />
        <View style={styles.heroPills}>
          {result.missingQty ? (
            <View style={[styles.pill, { backgroundColor: theme.colors.danger }]}>
              <AppText variant="caption" style={[styles.semi, { color: "#FFFFFF" }]}>
                {t("stock_moves.inv_missing", { qty: result.missingQty, amount: formatAmount(result.missingValue) })}
              </AppText>
            </View>
          ) : null}
          {result.surplusQty ? (
            <View style={[styles.pill, { backgroundColor: "#FFFFFF" }]}>
              <AppText variant="caption" style={[styles.semi, { color: "#0F1613" }]}>
                {t("stock_moves.inv_surplus", { qty: result.surplusQty, amount: formatAmount(result.surplusValue) })}
              </AppText>
            </View>
          ) : null}
        </View>
      </View>

      <Notice tone="surfaceMuted" color="textSecondary">{t("stock_moves.inv_hint")}</Notice>
      <SearchBar testID="inventory-search" value={search} onChange={setSearch} placeholder={t("stock_moves.search")} />
      <FilterPills<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "todo", label: t("stock_moves.f_todo"), count: products.length - result.counted },
          { value: "done", label: t("stock_moves.f_done"), count: result.counted },
          { value: "gap", label: t("stock_moves.f_gap"), count: gaps },
        ]}
      />

      <View style={[styles.list, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
        {shown.length === 0 ? (
          <AppText color="textSecondary" align="center" style={{ paddingVertical: 20 }}>{t("stock.no_result")}</AppText>
        ) : (
          shown.map(({ product: p, counted }, i) => {
            const diff = counted === null ? null : counted - p.stockQty;
            return (
              <View key={p.id} testID="inventory-row" style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="bodyMd" style={styles.semi} numberOfLines={2}>{p.name}</AppText>
                  <AppText variant="caption" color="textSecondary">{t("stock_moves.inv_expected", { count: p.stockQty })}</AppText>
                </View>
                {diff !== null ? (
                  <View
                    style={[
                      styles.diff,
                      { backgroundColor: diff === 0 ? theme.colors.primarySoft : diff < 0 ? theme.colors.dangerSoft : theme.colors.surfaceMuted },
                    ]}
                  >
                    <AppText variant="caption" style={[styles.bold, { color: diff === 0 ? theme.colors.primary : diff < 0 ? theme.colors.danger : theme.colors.text }]}>
                      {diff === 0 ? "✓" : signedQty(diff)}
                    </AppText>
                  </View>
                ) : null}
                <TextInput
                  testID={`count-${p.id}`}
                  accessibilityLabel={t("stock_moves.inv_counted_label", { name: p.name })}
                  value={counts[p.id] ?? ""}
                  onChangeText={(v) => setCounts((c) => ({ ...c, [p.id]: v.replace(/\D/g, "").slice(0, 7) }))}
                  keyboardType="number-pad"
                  placeholder="—"
                  placeholderTextColor={theme.colors.textSecondary}
                  style={[
                    theme.type.bodyLg,
                    styles.input,
                    { color: theme.colors.text, backgroundColor: theme.colors.surfaceMuted, borderColor: counted === null ? "transparent" : theme.colors.ink },
                  ]}
                />
              </View>
            );
          })
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { borderRadius: 20, padding: 18, gap: 10 },
  heroTop: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  heroPills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  list: { borderRadius: 20, paddingHorizontal: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  diff: { minWidth: 36, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999, alignItems: "center" },
  input: { width: 76, height: 48, borderRadius: 14, borderWidth: 2, textAlign: "center", fontFamily: "Inter_700Bold" },
  done: { alignItems: "center", gap: 12, paddingTop: 40 },
  doneIcon: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
