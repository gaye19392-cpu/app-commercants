import { router } from "expo-router";
import { ClipboardCheck, FileSpreadsheet, History, LayoutGrid, List, Package, PackageMinus, Plus, ScanBarcode, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, Button, EmptyState, FilterPills, ProductVisual, ProgressBar, RoundIconButton, Screen, SearchBar, Tap, useCountUp } from "@/components";
import { stockLevel, unitMargin, useStock, type Product, type StockLevel } from "@/data/products";
import { todayIso } from "@/domain/debts";
import { promoActive, promoPercent } from "@/domain/promo";
import { hasWholesale } from "@/domain/wholesale";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useCan } from "@/store/role";
import { useSession } from "@/store/session";
import { useTheme, type Colors } from "@/theme";

const LEVEL_COLOR: Record<StockLevel, keyof Colors> = { out: "danger", low: "accent", ok: "primary" };
const LEVEL_TEXT: Record<StockLevel, keyof Colors> = { out: "danger", low: "accentText", ok: "textSecondary" };

type Filter = "all" | "low" | "out";
type Item = { product: Product; level: StockLevel };

/**
 * Écran 17 · Stock, inspiré des vitrines de boutique : valeur du stock en tête, recherche en
 * pilule, filtres (tous, bientôt épuisés, épuisés) et produits en grille avec photo et badge
 * (ou en liste, au choix).
 */
export default function StockScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [grid, setGrid] = useState(true);
  const products = useStock(shopId, search);
  const items: Item[] = products.map((p) => ({ product: p, level: stockLevel(p.stockQty, p.lowStockThreshold) }));
  const lowCount = items.filter((i) => i.level === "low").length;
  const outCount = items.filter((i) => i.level === "out").length;
  const value = products.reduce((s, p) => s + Math.max(p.stockQty, 0) * p.buyPrice, 0);
  const shownValue = useCountUp(value);
  const shown = filter === "all" ? items : items.filter((i) => i.level === filter);
  // Vendeur : il voit les quantités et les prix de vente ; fiches, réassort et pertes restent au patron.
  const manage = useCan("products");
  const open = manage ? (id: string) => router.push({ pathname: "/product/[id]", params: { id } }) : undefined;
  const footer = manage ? <Button testID="stock-new" icon={Plus} label={t("stock.new")} onPress={() => open?.("new")} /> : undefined;

  if (products.length === 0 && !search) {
    return (
      <Screen title={t("stock.title")} speech={t("stock.empty_text")} footer={footer}>
        <EmptyState icon={Package} title={t("stock.empty_title")} text={t(manage ? "stock.empty_text" : "staff.stock_empty")} />
        {manage ? <Button testID="stock-import" variant="secondary" icon={FileSpreadsheet} label={t("product_import.open")} onPress={() => router.push("/product/import")} /> : null}
      </Screen>
    );
  }

  return (
    <Screen title={t("stock.title")} speech={t("stock.speech", { count: products.length, low: lowCount + outCount })} footer={footer}>
      {/* Valeur du stock : carte verte (comme l'accueil et les dettes), avec les alertes en pastilles. */}
      <View testID="stock-summary" style={[styles.hero, { backgroundColor: theme.colors.primary }]}>
        <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.8 }}>{t(manage ? "stock.value" : "stock.title")}</AppText>
        <AppText variant="amountLg" color="onPrimary" numberOfLines={1} adjustsFontSizeToFit>
          {manage ? formatAmount(shownValue) : t("stock.products", { count: products.length })}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 }} testID={lowCount + outCount > 0 ? "stock-alert" : undefined}>
          {manage ? (
            <View style={[styles.heroPill, { backgroundColor: "rgba(255,255,255,0.18)" }]}>
              <AppText variant="caption" color="onPrimary">{t("stock.products", { count: products.length })}</AppText>
            </View>
          ) : null}
          {lowCount > 0 ? (
            <View style={[styles.heroPill, { backgroundColor: "#FFFFFF" }]}>
              <AppText variant="caption" style={[styles.bold, { color: "#0F1613" }]}>{t("stock.alert", { count: lowCount })}</AppText>
            </View>
          ) : null}
          {outCount > 0 ? (
            <View style={[styles.heroPill, { backgroundColor: theme.colors.danger }]}>
              <AppText variant="caption" style={[styles.bold, { color: "#FFFFFF" }]}>{`${outCount} ${t("stock.level_out").toLowerCase()}`}</AppText>
            </View>
          ) : null}
        </View>
      </View>

      {/* Raccourcis : scanner un produit, compter le stock, noter une perte, voir l'historique. */}
      {manage ? (
      <View style={styles.actions}>
        <QuickAction testID="stock-scan" icon={ScanBarcode} label={t("scan.short")} onPress={() => router.push({ pathname: "/scan", params: { mode: "find" } })} />
        <QuickAction testID="stock-inventory" icon={ClipboardCheck} label={t("stock_moves.actions_inventory")} onPress={() => router.push("/stock-moves/inventory")} />
        <QuickAction testID="stock-loss" icon={PackageMinus} label={t("stock_moves.actions_loss")} onPress={() => router.push("/stock-moves/loss")} />
        <QuickAction testID="stock-history" icon={History} label={t("stock_moves.actions_history")} onPress={() => router.push("/stock-moves/history")} />
      </View>
      ) : null}

      <SearchBar
        testID="stock-search"
        value={search}
        onChange={setSearch}
        placeholder={t("stock.search")}
        trailing={
          <View style={{ flexDirection: "row", gap: 8 }}>
            {manage ? (
              <RoundIconButton testID="stock-import" icon={FileSpreadsheet} label={t("product_import.open")} onPress={() => router.push("/product/import")} />
            ) : null}
            <RoundIconButton
              testID="stock-view"
              icon={grid ? List : LayoutGrid}
              label={grid ? t("stock.view_list") : t("stock.view_grid")}
              onPress={() => setGrid((g) => !g)}
            />
          </View>
        }
      />
      <FilterPills<Filter>
        value={filter}
        onChange={setFilter}
        options={[
          { value: "all", label: t("stock.f_all"), count: items.length },
          { value: "low", label: t("stock.f_low"), count: lowCount },
          { value: "out", label: t("stock.f_out"), count: outCount },
        ]}
      />

      {shown.length === 0 ? (
        <AppText color="textSecondary" align="center" style={{ paddingVertical: 24 }}>{t("stock.no_result")}</AppText>
      ) : grid ? (
        <View style={styles.grid}>
          {shown.map((i) => (
            <ProductCard key={i.product.id} item={i} onPress={open ? () => open(i.product.id) : undefined} />
          ))}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {shown.map((i) => (
            <ProductLine key={i.product.id} item={i} onPress={open ? () => open(i.product.id) : undefined} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function QuickAction({ icon: Icon, label, onPress, testID }: { icon: LucideIcon; label: string; onPress: () => void; testID: string }) {
  const theme = useTheme();
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.action, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.8 : 1, ...theme.shadow("sm") }]}
    >
      <View style={[styles.actionIcon, { backgroundColor: theme.colors.primarySoft }]}>
        <Icon size={20} color={theme.colors.primary} />
      </View>
      <AppText variant="caption" style={styles.bold} numberOfLines={1}>{label}</AppText>
    </Tap>
  );
}

/** Pastille d'état posée sur la photo (comme les badges « −30 % » des boutiques). */
function LevelBadge({ level }: { level: StockLevel }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (level === "ok") return null;
  const out = level === "out";
  return (
    <View style={[styles.badge, { backgroundColor: out ? theme.colors.danger : theme.colors.accent }]}>
      <AppText variant="caption" style={[styles.bold, { color: out ? "#FFFFFF" : theme.colors.onAccent, fontSize: 11, lineHeight: 14 }]}>
        {t(`stock.level_${level}`)}
      </AppText>
    </View>
  );
}

/** Prix de vente du jour : le prix promo pendant une promotion. */
const currentPrice = (p: Product) => (promoActive(p, todayIso()) ? p.promoPrice! : p.sellPrice);

/** Pastille rouge « Promo -10 % » : promotion en cours. */
function PromoBadge({ product: p }: { product: Product }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (!promoActive(p, todayIso())) return null;
  return (
    <View testID={`promo-${p.name}`} style={[styles.badge, { backgroundColor: theme.colors.danger }]}>
      <AppText variant="caption" style={[styles.bold, { color: "#FFFFFF", fontSize: 11, lineHeight: 14 }]}>
        {t("promo.badge", { percent: promoPercent(p.sellPrice, p.promoPrice!) })}
      </AppText>
    </View>
  );
}

/** Prix de vente, ou prix promo en rouge avec le prix normal barré. */
function Price({ product: p, variant }: { product: Product; variant: "bodyLg" | "bodyMd" }) {
  if (!promoActive(p, todayIso())) return <AppText variant={variant} style={styles.bold}>{formatAmount(p.sellPrice)}</AppText>;
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
      <AppText variant={variant} color="danger" style={styles.bold}>{formatAmount(p.promoPrice!)}</AppText>
      <AppText variant="caption" color="textSecondary" style={{ textDecorationLine: "line-through" }}>{formatAmount(p.sellPrice)}</AppText>
    </View>
  );
}

function Photo({ product, size }: { product: Product; size?: number }) {
  return <ProductVisual name={product.name} photo={product.localPhotoUri} size={size} fontSize={size ? undefined : 38} />;
}

function a11y(t: ReturnType<typeof useTranslation>["t"], { product: p, level }: Item) {
  return `${p.name}, ${t("stock.in_stock", { count: p.stockQty })}, ${t(`stock.level_${level}`)}, ${formatAmount(currentPrice(p))}`;
}

/** Carte produit de la grille : grande photo, badge, nom, prix, niveau de stock. */
/** Sans onPress (vendeur) : ni fiche, ni marge (il ne connaît pas le prix d'achat). */
function ProductCard({ item, onPress }: { item: Item; onPress?: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { product: p, level } = item;
  const max = Math.max(p.lowStockThreshold * 4, p.stockQty, 1);
  const margin = unitMargin(p.buyPrice, currentPrice(p));
  return (
    <Tap
      testID={`product-${p.name}`}
      accessibilityRole="button"
      accessibilityLabel={a11y(t, item)}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
    >
      <View style={[styles.cardPhoto, { backgroundColor: theme.colors.surfaceMuted }]}>
        <Photo product={p} />
        <View style={styles.badgeSpot}>
          <LevelBadge level={level} />
        </View>
        <View style={styles.promoSpot}>
          <PromoBadge product={p} />
        </View>
      </View>
      <View style={{ padding: 12, gap: 6 }}>
        <AppText variant="bodySm" numberOfLines={2} style={[styles.semi, { minHeight: 40 }]}>{p.name}</AppText>
        <Price product={p} variant="bodyLg" />
        <WholesaleLine product={p} />
        <ProgressBar value={Math.max(p.stockQty, 0) / max} color={LEVEL_COLOR[level]} />
        <AppText variant="caption" color={LEVEL_TEXT[level]}>{t("stock.in_stock", { count: p.stockQty })}</AppText>
        {onPress ? (
          <AppText variant="caption" color={margin >= 0 ? "primary" : "danger"} numberOfLines={2}>
            {t(margin >= 0 ? "stock.margin" : "stock.loss", { amount: formatAmount(Math.abs(margin)) })}
          </AppText>
        ) : null}
      </View>
    </Tap>
  );
}

/** « Gros : 850 F dès 10 » sous le prix, si le produit a un prix de gros. */
function WholesaleLine({ product: p }: { product: Item["product"] }) {
  const { t } = useTranslation();
  if (!hasWholesale(p)) return null;
  return (
    <AppText variant="caption" color="primary" numberOfLines={1} style={styles.semi}>
      {t("stock.wholesale", { price: formatAmount(p.wholesalePrice), qty: p.wholesaleMinQty })}
    </AppText>
  );
}

/** Ligne produit (vue liste) : vignette, nom, badge, niveau, prix. */
function ProductLine({ item, onPress }: { item: Item; onPress?: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { product: p, level } = item;
  const margin = unitMargin(p.buyPrice, currentPrice(p));
  return (
    <Tap
      testID={`product-${p.name}`}
      accessibilityRole="button"
      accessibilityLabel={a11y(t, item)}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.line, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
    >
      <View style={[styles.thumb, { backgroundColor: theme.colors.surfaceMuted }]}>
        <Photo product={p} size={60} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <AppText variant="bodyMd" numberOfLines={1} style={styles.semi}>{p.name}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <AppText variant="caption" color={LEVEL_TEXT[level]}>{t("stock.in_stock", { count: p.stockQty })}</AppText>
          <LevelBadge level={level} />
          <PromoBadge product={p} />
        </View>
        {onPress ? (
          <AppText variant="caption" color={margin >= 0 ? "primary" : "danger"} numberOfLines={1}>
            {t(margin >= 0 ? "stock.margin" : "stock.loss", { amount: formatAmount(Math.abs(margin)) })}
          </AppText>
        ) : null}
      </View>
      <View style={{ alignItems: "flex-end", gap: 2 }}>
        <Price product={p} variant="bodyMd" />
        <WholesaleLine product={p} />
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1, alignItems: "center", gap: 6, paddingVertical: 12, borderRadius: 18 },
  actionIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  bold: { fontFamily: "Inter_700Bold" },
  semi: { fontFamily: "Inter_600SemiBold" },
  hero: { borderRadius: 24, padding: 18, gap: 2 },
  heroPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  card: { width: "48%", flexGrow: 1, maxWidth: "50%", borderRadius: 20, overflow: "hidden" },
  cardPhoto: { height: 128, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  badgeSpot: { position: "absolute", top: 8, left: 8 },
  promoSpot: { position: "absolute", bottom: 8, left: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  line: { flexDirection: "row", alignItems: "center", gap: 12, padding: 10, borderRadius: 20 },
  thumb: { width: 60, height: 60, borderRadius: 14, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
