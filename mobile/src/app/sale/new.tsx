import { router } from "expo-router";
import { ReceiptText, ShoppingBasket } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";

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
  Segmented,
  UndoBanner,
} from "@/components";
import { useSellableProducts } from "@/data/reports";
import { cancelSale, cartTotal, recordSale, type CartLine, type PaymentMethod } from "@/data/sales";
import { useBilingual, useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Mode = "amount" | "product";
const METHODS: PaymentMethod[] = ["cash", "wave", "orange_money", "credit"];

/** Écrans 10 et 11 · Nouvelle vente : montant libre (2 touches) ou par produit. */
export default function NewSaleScreen() {
  const theme = useTheme();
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
  const [lastSale, setLastSale] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const products = useSellableProducts(shopId, search);
  const amount = Number(digits || 0);

  const lines: CartLine[] = useMemo(
    () =>
      products
        .filter((p) => (cart[p.id] ?? 0) > 0)
        .map((p) => ({ productId: p.id, label: p.name, qty: cart[p.id]!, unitPrice: p.sellPrice, unitCost: p.buyPrice })),
    [products, cart],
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

  const save = () => {
    const id = mode === "amount" ? recordSale({ shopId, total: amount, method }) : recordSale({ shopId, total: 0, method, lines });
    haptic.success();
    setLastSale(id);
    setMessage(t("sale.saved"));
    setDigits("");
    setCart({});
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
          {banner}
          <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
        </>
      ) : (
        <>
          <TextInput
            accessibilityLabel={t("sale.search")}
            placeholder={`⌕  ${t("sale.search")}`}
            placeholderTextColor={theme.colors.textSecondary}
            value={search}
            onChangeText={setSearch}
            style={[theme.type.bodyMd, styles.search, { color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.md }]}
          />
          <ChipGroup value={method} onChange={chooseMethod} options={methodOptions} />
          {banner}
          {products.length === 0 && !search ? (
            <EmptyState icon={ShoppingBasket} title={t("sale.no_products_title")} text={t("sale.no_products_text")} />
          ) : (
            <>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("sale.products")}</AppText>
              <View style={styles.grid}>
                {products.map((p) => (
                  <View key={p.id} style={styles.cell}>
                    <ProductTile
                      name={p.name}
                      price={p.sellPrice}
                      lowStock={p.lowStockThreshold > 0 && p.stockQty <= p.lowStockThreshold}
                      qty={cart[p.id] ?? 0}
                      onQty={(q) => setCart((c) => ({ ...c, [p.id]: q }))}
                      stockLabel={t("sale.in_stock", { count: p.stockQty })}
                      lowLabel={t("sale.low_stock")}
                    />
                  </View>
                ))}
              </View>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cartBar: { flexDirection: "row", alignItems: "center", gap: 12 },
  search: { minHeight: 48, borderWidth: 1, paddingHorizontal: 14 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  cell: { width: "48%" },
});
