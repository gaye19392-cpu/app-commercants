import { router, useFocusEffect } from "expo-router";
import { Check, Layers, Percent, Plus, ScanBarcode, ShoppingBasket, UserRound, Users } from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import {
  AmountCard,
  AppText,
  Button,
  CustomerSheet,
  DiscountSheet,
  EmptyState,
  LoyaltySaleBanner,
  NumPad,
  PaymentPicker,
  ProductTile,
  RoundIconButton,
  SaleSuccess,
  Screen,
  SearchBar,
  Segmented,
  SplitLink,
  UndoBanner,
} from "@/components";
import { useLoyaltyCard } from "@/data/loyalty";
import { useSellableProducts } from "@/data/reports";
import { cancelSale, cartTotal, recordSale, type CartLine, type PaymentMethod } from "@/data/sales";
import { normalizeBarcode } from "@/domain/barcode";
import { todayIso } from "@/domain/debts";
import { rewardError } from "@/domain/loyalty";
import { discountAmount, discountError, linePrice, promoPercent, type Discount } from "@/domain/promo";
import { hasWholesale, unitsToWholesale } from "@/domain/wholesale";
import { useBilingual, useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useLastSale } from "@/store/lastSale";
import { useScan } from "@/store/scan";
import { useCan } from "@/store/role";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Mode = "amount" | "product";

/** Heure de la vente, « 10:42 ». */
const clock = () => new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const METHODS: PaymentMethod[] = ["cash", "wave", "orange_money", "credit"];

/** Écrans 10 et 11 · Nouvelle vente : montant libre (2 touches) ou par produit. */
export default function NewSaleScreen() {
  const { t } = useTranslation();
  const bi = useBilingual();
  const shopId = useSession((s) => s.shop!.id);
  const [mode, setMode] = useState<Mode>("amount");
  const [digits, setDigits] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [search, setSearch] = useState("");
  const [cart, setCart] = useState<Record<string, number>>({});
  // « Vente en gros » : prix de gros pour un revendeur, quelle que soit la quantité.
  const [wholesaleSale, setWholesaleSale] = useState(false);
  // Remise sur le panier (patron et gérant) : en % ou en F.
  const [discount, setDiscount] = useState<Discount | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  // Client de la vente (facultatif) : sa carte de fidélité et sa récompense.
  const [customer, setCustomer] = useState<{ id: string; name: string } | null>(null);
  const [customerOpen, setCustomerOpen] = useState(false);
  const [useReward, setUseReward] = useState(false);
  const [lastSale, setLastSale] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Feuille « Vente enregistrée » : montant et détail (moyen de paiement · heure).
  const [success, setSuccess] = useState<{ total: number; detail: string } | null>(null);
  // Tous les produits pour le panier (une recherche ne retire pas les articles déjà choisis) ;
  // la recherche ne filtre que la grille.
  const allProducts = useSellableProducts(shopId, "");
  const products = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    const code = normalizeBarcode(search);
    return q ? allProducts.filter((p) => p.name.toLocaleLowerCase("fr").includes(q) || (code !== null && p.barcode === code)) : allProducts;
  }, [allProducts, search]);

  // Douchette Bluetooth (ou code tapé) : un code-barres connu dans la recherche ajoute
  // une unité au panier et vide la recherche, prête pour l'article suivant.
  const onSearch = (value: string) => {
    const code = normalizeBarcode(value);
    const match = code && code.length >= 6 ? allProducts.find((p) => p.barcode === code) : undefined;
    if (!match) {
      setSearch(value);
      return;
    }
    haptic.success();
    setCart((c) => ({ ...c, [match.id]: (c[match.id] ?? 0) + 1 }));
    setSearch("");
  };
  const anyWholesale = allProducts.some(hasWholesale);
  const amount = Number(digits || 0);

  // Promotions en cours : jour de Dakar (= UTC).
  const today = todayIso();
  const lines: CartLine[] = useMemo(
    () =>
      allProducts
        .filter((p) => (cart[p.id] ?? 0) > 0)
        .map((p) => {
          const price = linePrice(p, cart[p.id]!, wholesaleSale, today);
          return { productId: p.id, label: p.name, qty: cart[p.id]!, unitPrice: price.unitPrice, originalPrice: price.originalPrice, unitCost: p.buyPrice };
        }),
    [allProducts, cart, wholesaleSale, today],
  );
  const cartCount = lines.reduce((n, l) => n + l.qty, 0);
  const subtotal = cartTotal(lines);
  // Le panier a changé et la remise en F dépasse le total : elle ne s'applique plus.
  const discountF = discountError(subtotal, discount) ? 0 : discountAmount(subtotal, discount);
  const cartToPay = subtotal - discountF;
  const canDiscount = useCan("discount");

  // Récompense fidélité : déduite du montant (après remise), si le client y a droit.
  const loyalty = useLoyaltyCard(customer?.id);
  const gross = mode === "amount" ? amount : cartToPay;
  const rewardUsable = Boolean(loyalty && loyalty.card.rewards > 0 && !rewardError(gross, loyalty.program));
  const rewardF = useReward && rewardUsable && loyalty ? loyalty.program.reward : 0;
  const toPay = gross - rewardF;
  const resetCustomer = () => {
    setCustomer(null);
    setUseReward(false);
  };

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
      // Retour de l'écran de scan : les articles scannés rejoignent le panier.
      const scanned = useScan.getState().takeSale();
      if (Object.keys(scanned).length) {
        setMode("product");
        setCart((c) => {
          const next = { ...c };
          for (const [productId, qty] of Object.entries(scanned)) next[productId] = (next[productId] ?? 0) + qty;
          return next;
        });
      }
      const saved = useLastSale.getState().take();
      if (!saved) return;
      setLastSale(saved.saleId);
      setSuccess({ total: saved.total, detail: `${t("split.title")} · ${clock()}` });
      setDigits("");
      setCart({});
      setWholesaleSale(false);
      setDiscount(null);
      setCustomer(null);
      setUseReward(false);
    }, [t]),
  );

  const openSplit = () => {
    const who = customer ? { customerId: customer.id, customerName: customer.name } : {};
    const reward = rewardF > 0 ? { loyalty: "1" } : {};
    router.push({
      pathname: "/sale/split",
      params:
        mode === "amount"
          ? { total: String(amount), discount: String(rewardF), ...who, ...reward }
          : { lines: JSON.stringify(lines), discount: String(discountF + rewardF), ...who, ...reward },
    });
  };
  const canSplit = mode === "amount" ? amount > 0 : cartCount > 0;
  const splitButton = (
    <SplitLink icon={Layers} label={t("split.open")} enabled={canSplit} onPress={openSplit} />
  );

  const customerLink = (
    <SplitLink
      testID="sale-customer"
      icon={UserRound}
      label={customer ? customer.name : t("sale.customer_add")}
      enabled
      onPress={() => setCustomerOpen(true)}
    />
  );
  const loyaltyBanner =
    loyalty && customer ? (
      <LoyaltySaleBanner
        name={customer.name}
        program={loyalty.program}
        card={loyalty.card}
        using={rewardF > 0}
        usable={rewardUsable}
        onToggle={() => setUseReward((u) => !u)}
      />
    ) : null;

  const save = () => {
    const customerId = customer?.id ?? null;
    const loyaltyReward = rewardF > 0;
    const id =
      mode === "amount"
        ? recordSale({ shopId, total: amount, method, customerId, discount: rewardF, loyaltyReward })
        : recordSale({ shopId, total: 0, method, lines, customerId, discount: discountF + rewardF, loyaltyReward });
    haptic.success();
    setLastSale(id);
    const total = toPay;
    const what = mode === "product" ? `${t("sale.items", { count: cartCount })} · ` : "";
    setSuccess({ total, detail: `${what}${t(`payment.${method}`)} · ${clock()}` });
    setDigits("");
    setCart({});
    setWholesaleSale(false);
    setDiscount(null);
    resetCustomer();
  };

  // Le vendeur n'annule pas : il demande au patron ou au gérant.
  const canCancel = useCan("cancel");
  const manageProducts = useCan("products");
  const undo = () => {
    setSuccess(null);
    if (lastSale && cancelSale(lastSale)) {
      haptic.tap();
      setMessage(t("sale.cancelled"));
    }
    setLastSale(null);
  };

  const closeSuccess = () => {
    setSuccess(null);
    setLastSale(null);
  };
  const openReceipt = () => {
    const id = lastSale;
    closeSuccess();
    if (id) router.push({ pathname: "/receipt/[saleId]", params: { saleId: id } });
  };

  const hide = useCallback(() => {
    setMessage(null);
    setLastSale(null);
  }, []);

  const label = bi("sale.amount_label");
  // Après « Annuler la vente » : simple confirmation (plus rien à annuler).
  const banner = message ? <UndoBanner message={message} undoLabel="" onUndo={undo} onHide={hide} /> : null;

  return (
    <Screen
      title={t("sale.title")}
      back
      speech={t("sale.speech")}
      footer={
        mode === "amount" ? (
          <Button
            testID="sale-save"
            label={rewardF > 0 ? t("sale.save_amount", { amount: formatAmount(toPay) }) : t("sale.save")}
            disabled={amount <= 0}
            onPress={save}
          />
        ) : (
          <View style={styles.cartBar}>
            <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
              {t("sale.cart", { count: cartCount, total: formatAmount(toPay) })}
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
          <PaymentPicker value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={chooseMethod} />
          <View style={styles.links}>
            {splitButton}
            {customerLink}
          </View>
          {loyaltyBanner}
          {banner}
          <NumPad backLabel={t("common.back")} onKey={(key) => setDigits((d) => appendDigits(d, key))} />
        </>
      ) : (
        <>
          <SearchBar
            value={search}
            onChange={onSearch}
            placeholder={t("sale.search")}
            trailing={
              <RoundIconButton
                testID="sale-scan"
                icon={ScanBarcode}
                label={t("scan.open")}
                onPress={() => router.push({ pathname: "/scan", params: { mode: "sale" } })}
              />
            }
          />
          <PaymentPicker value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={chooseMethod} />
          {anyWholesale ? <WholesaleToggle on={wholesaleSale} onChange={setWholesaleSale} /> : null}
          <View style={styles.links}>
            {splitButton}
            {canDiscount ? (
              <SplitLink
                testID="sale-discount"
                icon={Percent}
                tone={discountF > 0 ? "danger" : "primary"}
                enabled={cartCount > 0}
                label={
                  discountF > 0
                    ? discount?.kind === "percent"
                      ? t("discount.applied_percent", { percent: discount.value, amount: formatAmount(discountF) })
                      : t("discount.applied", { amount: formatAmount(discountF) })
                    : t("discount.open")
                }
                onPress={() => setDiscountOpen(true)}
              />
            ) : null}
            {customerLink}
          </View>
          {loyaltyBanner}
          {banner}
          {allProducts.length === 0 && !search ? (
            <EmptyState
              icon={ShoppingBasket}
              title={t("sale.no_products_title")}
              text={t("sale.no_products_text")}
              action={
                manageProducts ? (
                  <Button
                    testID="sale-add-product"
                    variant="secondary"
                    icon={Plus}
                    label={t("stock.new")}
                    onPress={() => router.push({ pathname: "/product/[id]", params: { id: "new" } })}
                  />
                ) : undefined
              }
            />
          ) : (
            <>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("sale.products")}</AppText>
              <View style={styles.grid}>
                {products.map((p) => {
                  const qty = cart[p.id] ?? 0;
                  // Prix affiché : celui qui sera facturé pour la quantité choisie (au moins 1).
                  const price = linePrice(p, Math.max(qty, 1), wholesaleSale, today);
                  const missing = unitsToWholesale(p, qty);
                  const hint = price.kind === null && hasWholesale(p)
                    ? missing != null
                      ? t("sale.wholesale_missing", { count: missing })
                      : t("sale.wholesale_hint", { price: formatAmount(p.wholesalePrice), qty: p.wholesaleMinQty })
                    : undefined;
                  return (
                    <View key={p.id} style={styles.cell}>
                      <ProductTile
                        name={p.name}
                        photo={p.localPhotoUri}
                        price={price.unitPrice}
                        regularPrice={price.kind ? p.sellPrice : undefined}
                        promoLabel={price.kind === "promo" ? t("promo.badge", { percent: promoPercent(p.sellPrice, price.unitPrice) }) : undefined}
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
      {customerOpen ? (
        <CustomerSheet
          shopId={shopId}
          hasCustomer={customer !== null}
          onPick={(id, name) => {
            setCustomer({ id, name });
            setUseReward(false);
          }}
          onRemove={resetCustomer}
          onClose={() => setCustomerOpen(false)}
        />
      ) : null}
      {discountOpen ? (
        <DiscountSheet
          visible
          subtotal={subtotal}
          value={discountF > 0 ? discount : null}
          onApply={setDiscount}
          onClose={() => setDiscountOpen(false)}
        />
      ) : null}
      <SaleSuccess
        sale={success}
        title={t("sale.saved")}
        newSaleLabel={t("sale.title")}
        receiptLabel={t("receipt.view")}
        undoLabel={canCancel ? t("sale.cancel_sale") : ""}
        onNewSale={closeSuccess}
        onReceipt={openReceipt}
        onUndo={undo}
      />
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
  links: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 },
  cell: { width: "48%" },
  wholesale: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderWidth: 1.5 },
  check: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, alignItems: "center", justifyContent: "center" },
});
