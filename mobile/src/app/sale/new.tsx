import { router, useFocusEffect } from "expo-router";
import { Check, Layers, ReceiptText, ShoppingBasket, Users } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import {
  AmountCard,
  AppText,
  Button,
  ChipGroup,
  PaymentIcon,
  EmptyState,
  LOGO_ONLY,
  NumPad,
  ProductTile,
  Screen,
  SearchBar,
  Segmented,
  UndoBanner,
} from "@/components";
import { useSellableProducts } from "@/data/reports";
import { cancelSale, cartTotal, recordSale, type CartLine, type PaymentMethod } from "@/data/sales";
import { hasWholesale, unitPriceFor, unitsToWholesale, wholesaleApplies } from "@/domain/wholesale";
import { useBilingual, useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useLastSale } from "@/store/lastSale";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Mode = "amount" | "product";
const METHODS: PaymentMethod[] = ["cash", "wave", "orange_money", "credit"];

/** Écrans 10 et 11 · Nouvelle vente : montant libre (2 touches) ou par produit. */
export default function NewSaleScreen() {
  const { t } = useTranslation();
  // Wave et Orange Money : le logo seul, plus grand ; espèces et crédit gardent leur libellé.
  const methodOptions = METHODS.map((m) => {
    const logoOnly = LOGO_ONLY.includes(m);
    return { value: m, label: t(`payment.${m}`), iconOnly: logoOnly, icon: <PaymentIcon method={m} size={logoOnly ? 44 : 30} /> };
  });
  const bi = useBilingual();
  const shopId = useSession((s) => s.shop!.id);
  const [mode, setMode] = useState<Mode>("amount");
  const [digits, setDigits] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  // « Vente en gros » : prix de gros pour un revendeur, quelle que soit la quantité.
  const [wholesaleSale, setWholesaleSale] = useState(false);
  const [lastSale, setLastSale] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Tous les produits pour le panier (une recherche ne retire pas les articles déjà choisis) ;
  // la recherche ne filtre que la grille.
  const allProducts = useSellableProducts(shopId, "");
  const products = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return q ? allProducts.filter((p) => p.name.toLocaleLowerCase("fr").includes(q)) : allProducts;
  }, [allProducts, search]);
  const anyWholesale = allProducts.some(hasWholesale);
  const amount = Number(digits || 0);

  const lines: CartLine[] = useMemo(
    () =>
      allProducts
        .filter((p) => (cart[p.id] ?? 0) > 0)
        .map((p) => ({ productId: p.id, label: p.name, qty: cart[p.id]!, unitPrice: unitPriceFor(p, cart[p.id]!, wholesaleSale), unitCost: p.buyPrice })),
    [allProducts, cart, wholesaleSale],
  );
  const cartCount = lines.reduce((n, l) => n + l.qty, 0);

  const chooseMethod = (m: PaymentMethod) => {
    if (m === "credit") {
      // Vente à crédit : on garde le montant déjà tapé et on choisit le client.
      router.push({ pathname: "/debt/credit", params: amount > 0 ? { amount: String(amount) } : {} });
      return;
    }
    setMethod(m);
  };

  // Retour de l'écran « Plusieurs moyens » : la vente est enregistrée, on vide le panier.
  useFocusEffect(
    useCallback(() => {
      const id = useLastSale.getState().take();
      if (!id) return;
      setLastSale(id);
      setMessage(t("sale.saved"));
      setDigits("");
      setCart({});
      setWholesaleSale(false);
    }, [t]),
  );

  const openSplit = () =>
    router.push({
      pathname: "/sale/split",
      params: mode === "amount" ? { total: String(amount) } : { lines: JSON.stringify(lines) },
    });
  const canSplit = mode === "amount" ? amount > 0 : cartCount > 0;
  const splitButton = (
    <Button testID="sale-split" variant="ghost" size="md" icon={Layers} label={t("split.open")} disabled={!canSplit} onPress={openSplit} />
  );

  const save = () => {
    const id = mode === "amount" ? recordSale({ shopId, total: amount, method }) : recordSale({ shopId, total: 0, method, lines });
    haptic.success();
    setLastSale(id);
    setMessage(t("sale.saved"));
    setDigits("");
    setCart({});
    setWholesaleSale(false);
  };

  const undo = () => {
    if (lastSale && cancelSale(lastSale)) {
      haptic.tap();
      setMessage(t("sale.cancelled"));
    }
    setLastSale(null);
  };

  const hide = useCallback(() => {
    setMessage(null);
    setLastSale(null);
  }, []);

  const label = bi("sale.amount_label");
  const banner = message ? (
    <View style={{ gap: 8 }}>
      <UndoBanner message={message} undoLabel={lastSale ? t("common.cancel") : ""} onUndo={undo} onHide={hide} />
      {lastSale ? (
        <Button
          testID="sale-receipt"
          variant="ghost"
          size="md"
          icon={ReceiptText}
          label={t("receipt.view")}
          onPress={() => router.push({ pathname: "/receipt/[saleId]", params: { saleId: lastSale } })}
        />
      ) : null}
    </View>
  ) : null;

  return (
    <Screen
      title={t("sale.title")}
      back
      speech={t("sale.speech")}
      footer={
        mode === "amount" ? (
          <Button testID="sale-save" label={t("sale.save")} disabled={amount <= 0} onPress={save} />
        ) : (
          <View style={styles.cartBar}>
            <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
              {t("sale.cart", { count: cartCount, total: formatAmount(cartTotal(lines)) })}
            </AppText>
            <View style={{ minWidth: 120 }}>
              <Button testID="cart-validate" size="md" label={t("sale.validate")} disabled={cartCount === 0} onPress={save} />
            </View>
          </View>
        )
      }
    >
      <Segmented<Mode>
        value={mode}
        onChange={setMode}
        options={[
          { value: "amount", label: t("sale.mode_amount") },
          { value: "product", label: t("sale.mode_product") },
        ]}
      />
      {mode === "amount" ? (
        <>
          <AmountCard testID="sale-amount" label={label.primary} secondary={label.secondary} amount={amount} />
          <ChipGroup value={method} onChange={chooseMethod} options={methodOptions} />
          {splitButton}
          {banner}
          <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
        </>
      ) : (
        <>
          <SearchBar value={search} onChange={setSearch} placeholder={t("sale.search")} />
          <ChipGroup value={method} onChange={chooseMethod} options={methodOptions} />
          {anyWholesale ? <WholesaleToggle on={wholesaleSale} onChange={setWholesaleSale} /> : null}
          {splitButton}
          {banner}
          {allProducts.length === 0 && !search ? (
            <EmptyState icon={ShoppingBasket} title={t("sale.no_products_title")} text={t("sale.no_products_text")} />
          ) : (
            <>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("sale.products")}</AppText>
              <View style={styles.grid}>
                {products.map((p) => {
                  const qty = cart[p.id] ?? 0;
                  // Prix affiché : celui qui sera facturé pour la quantité choisie (au moins 1).
                  const isWholesale = wholesaleApplies(p, Math.max(qty, 1), wholesaleSale);
                  const missing = unitsToWholesale(p, qty);
                  const hint = !isWholesale && hasWholesale(p)
                    ? missing != null
                      ? t("sale.wholesale_missing", { count: missing })
                      : t("sale.wholesale_hint", { price: formatAmount(p.wholesalePrice), qty: p.wholesaleMinQty })
                    : undefined;
                  return (
                    <View key={p.id} style={styles.cell}>
                      <ProductTile
                        name={p.name}
                        photo={p.localPhotoUri}
                        price={unitPriceFor(p, Math.max(qty, 1), wholesaleSale)}
                        regularPrice={isWholesale ? p.sellPrice : undefined}
                        wholesaleLabel={t("sale.wholesale_badge")}
                        wholesaleHint={hint}
                        lowStock={p.stockQty <= 0 || (p.lowStockThreshold > 0 && p.stockQty <= p.lowStockThreshold)}
                        soldOut={p.stockQty <= 0}
                        qty={qty}
                        onQty={(q) => setCart((c) => ({ ...c, [p.id]: q }))}
                        stockLabel={t("sale.in_stock", { count: p.stockQty })}
                        lowLabel={p.stockQty <= 0 ? t("stock.level_out") : t("sale.low_stock")}
                      />
                    </View>
                  );
                })}
              </View>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

/** « Vente en gros » : applique le prix de gros à tout le panier (client revendeur). */
function WholesaleToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      testID="sale-wholesale"
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={t("sale.wholesale_toggle")}
      onPress={() => {
        haptic.tap();
        onChange(!on);
      }}
      style={[
        styles.wholesale,
        {
          borderRadius: theme.radius.lg,
          backgroundColor: on ? theme.colors.primarySoft : theme.colors.surface,
          borderColor: on ? theme.colors.primary : theme.colors.surface,
          ...theme.shadow("sm"),
        },
      ]}
    >
      <Users size={20} color={theme.colors.primary} />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("sale.wholesale_toggle")}</AppText>
        <AppText variant="caption" color="textSecondary">{t(on ? "sale.wholesale_on" : "sale.wholesale_off")}</AppText>
      </View>
      <View style={[styles.check, { borderColor: theme.colors.primary, backgroundColor: on ? theme.colors.primary : "transparent" }]}>
        {on ? <Check size={16} color={theme.colors.onPrimary} strokeWidth={3} /> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cartBar: { flexDirection: "row", alignItems: "center", gap: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  cell: { width: "48%" },
  wholesale: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderWidth: 1.5 },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
