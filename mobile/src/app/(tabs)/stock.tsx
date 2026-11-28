import { router } from "expo-router";
import { CircleAlert, Package, Plus } from "lucide-react-native";
import { useState } from "react";
import { Image, Pressable, TextInput, View } from "react-native";

import { AppText, Button, Card, EmptyState, ProgressBar, Screen } from "@/components";
import { stockLevel, unitMargin, useStock, type StockLevel } from "@/data/products";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme, type Colors } from "@/theme";

const LEVEL_COLOR: Record<StockLevel, keyof Colors> = { out: "danger", low: "accent", ok: "primary" };
const LEVEL_TEXT: Record<StockLevel, keyof Colors> = { out: "danger", low: "accentText", ok: "textSecondary" };

/** Écran 17 · Stock : alertes, recherche, niveau de stock et marge de chaque produit. */
export default function StockScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [search, setSearch] = useState("");
  const items = useStock(shopId, search);
  const levels = items.map((p) => stockLevel(p.stockQty, p.lowStockThreshold));
  const low = levels.filter((l) => l !== "ok").length;
  const out = levels.filter((l) => l === "out").length;
  const value = items.reduce((s, p) => s + Math.max(p.stockQty, 0) * p.buyPrice, 0);
  const footer = <Button testID="stock-new" icon={Plus} label={t("stock.new")} onPress={() => router.push({ pathname: "/product/[id]", params: { id: "new" } })} />;

  if (items.length === 0 && !search) {
    return (
      <Screen title={t("stock.title")} speech={t("stock.empty_text")} footer={footer}>
        <EmptyState icon={Package} title={t("stock.empty_title")} text={t("stock.empty_text")} />
      </Screen>
    );
  }

  return (
    <Screen title={t("stock.title")} speech={t("stock.speech", { count: items.length, low })} footer={footer}>
      {low > 0 ? (
        <View testID="stock-alert" style={{ flexDirection: "row", gap: 8, alignItems: "center", padding: 14, borderRadius: theme.radius.md, backgroundColor: theme.colors.accentSoft }}>
          <CircleAlert size={18} color={theme.colors.accentText} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyMd" color="accentText" style={{ fontFamily: "Inter_600SemiBold" }}>{t("stock.alert", { count: low })}</AppText>
            {out > 0 ? <AppText variant="bodySm" color="danger">{t("stock.out", { count: out })}</AppText> : null}
          </View>
        </View>
      ) : null}
      <TextInput
        accessibilityLabel={t("stock.search")}
        placeholder={`⌕  ${t("stock.search")}`}
        placeholderTextColor={theme.colors.textSecondary}
        value={search}
        onChangeText={setSearch}
        style={[theme.type.bodyMd, { minHeight: 48, borderWidth: 1, paddingHorizontal: 14, color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.md }]}
      />
      {items.map((p, i) => {
        const level = levels[i]!;
        const margin = unitMargin(p.buyPrice, p.sellPrice);
        const max = Math.max(p.lowStockThreshold * 4, p.stockQty, 1);
        return (
          <Pressable
            key={p.id}
            testID={`product-${p.name}`}
            accessibilityRole="button"
            accessibilityLabel={`${p.name}, ${t("stock.in_stock", { count: p.stockQty })}, ${t(`stock.level_${level}`)}, ${formatAmount(p.sellPrice)}`}
            onPress={() => router.push({ pathname: "/product/[id]", params: { id: p.id } })}
            style={({ pressed }) => ({ flexDirection: "row", gap: 12, padding: 12, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surface, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") })}
          >
            <View style={{ width: 64, height: 64, borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceMuted, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
              {p.localPhotoUri ? <Image source={{ uri: p.localPhotoUri }} style={{ width: 64, height: 64 }} /> : <Package size={28} color={theme.colors.textSecondary} />}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }} numberOfLines={2}>{p.name}</AppText>
                <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(p.sellPrice)}</AppText>
              </View>
              <ProgressBar value={Math.max(p.stockQty, 0) / max} color={LEVEL_COLOR[level]} />
              <AppText variant="bodySm" color={LEVEL_TEXT[level]} style={level !== "ok" ? { fontFamily: "Inter_600SemiBold" } : undefined}>
                {t("stock.in_stock", { count: p.stockQty })}
                {level !== "ok" ? ` · ${t(`stock.level_${level}`)}` : ""}
              </AppText>
              <AppText variant="caption" color={margin >= 0 ? "primary" : "danger"}>
                {t(margin >= 0 ? "stock.margin" : "stock.loss", { amount: formatAmount(Math.abs(margin)) })}
              </AppText>
            </View>
          </Pressable>
        );
      })}
      <Card tone="surfaceMuted">
        <AppText variant="bodySm" color="textSecondary">{t("stock.value")}</AppText>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(value)}</AppText>
      </Card>
    </Screen>
  );
}
