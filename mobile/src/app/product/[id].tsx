import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Camera, ChevronRight, ImageIcon, Megaphone, Package, PackageMinus, Plus, ScanBarcode, Tag, Trash2, Truck, Users, X } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Alert, Image, StyleSheet, View } from "react-native";

import {
  AppText,
  Button,
  Card,
  ChipGroup,
  ErrorText,
  MovementLine,
  Notice,
  PaidNowPicker,
  paidNowAmount,
  QuantityStepper,
  Screen,
  Tap,
  TextField,
  type PaidNow,
  ExpiryDateField,
  ProductLotsCard,
  BuyPriceChange,
  PriceHistoryCard,
} from "@/components";
import { addLot } from "@/data/expiry";
import { useProductPrices, useSupplierNames } from "@/data/priceChanges";
import { barcodeOwner, createProduct, deleteProduct, restock, unitMargin, updateProduct, useProduct, type Product } from "@/data/products";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatDay } from "@/lib/format";
import { pickProductPhoto, type PhotoSource } from "@/lib/photos";
import { useProductMovements } from "@/data/stockMovements";
import { recordRestockPurchase, takePickedSupplier, useSupplierBook, type PaidMethod } from "@/data/suppliers";
import { eanChecksumOk, normalizeBarcode } from "@/domain/barcode";
import { todayIso } from "@/domain/debts";
import { parseDateInput } from "@/domain/expiry";
import { PROMO_LENGTHS, promoActive, promoEnded, promoError, promoPercent, promoUntilFor, type PromoLength } from "@/domain/promo";
import { WHOLESALE_MIN_QTY, wholesaleError } from "@/domain/wholesale";
import { useScan } from "@/store/scan";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const toInt = (v: string) => Number(v.replace(/\D/g, "") || 0);

/** Écran 18 · Nouveau produit / modifier un produit. */
export default function ProductScreen() {
  // barcode : produit inconnu scanné ; addToSale : créé pendant une vente, ajouté au panier scanné.
  const { id, barcode, addToSale } = useLocalSearchParams<{ id: string; barcode?: string; addToSale?: string }>();
  const existing = useProduct(id === "new" ? "" : id);
  if (id !== "new" && !existing) return <Screen title="" back>{null}</Screen>;
  return <ProductForm key={existing?.id ?? "new"} product={existing} initialBarcode={barcode} addToSale={addToSale === "1"} />;
}

function ProductForm({ product, initialBarcode, addToSale }: { product: Product | null; initialBarcode?: string; addToSale?: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [name, setName] = useState(product?.name ?? "");
  const [buy, setBuy] = useState(product ? String(product.buyPrice) : "");
  const [sell, setSell] = useState(product ? String(product.sellPrice) : "");
  const [qty, setQty] = useState(product ? 0 : 1); // nouveau : quantité ; modification : réassort (+/−)
  const [threshold, setThreshold] = useState(product?.lowStockThreshold ?? 3);
  const [photo, setPhoto] = useState<string | null>(product?.localPhotoUri ?? null);
  // Prix de gros (facultatif) : prix plus bas dès une quantité minimum, pour les revendeurs.
  const [wholesaleOn, setWholesaleOn] = useState(product?.wholesalePrice != null);
  const [wholesale, setWholesale] = useState(product?.wholesalePrice != null ? String(product.wholesalePrice) : "");
  const [wholesaleQty, setWholesaleQty] = useState(product?.wholesaleMinQty ?? 10);
  // Promotion (facultative) : prix promo, jusqu'à une date ou sans fin.
  const [promoOn, setPromoOn] = useState(product?.promoPrice != null);
  const [promo, setPromo] = useState(product?.promoPrice != null ? String(product.promoPrice) : "");
  const [promoUntil, setPromoUntil] = useState<string | null>(product?.promoUntil ?? promoUntilFor("1w", todayIso()));
  const [barcode, setBarcode] = useState(product?.barcode ?? initialBarcode ?? "");
  // Retour de l'écran de scan : le code lu remplit le champ.
  useFocusEffect(
    useCallback(() => {
      const code = useScan.getState().takeAssigned();
      if (code) setBarcode(code);
    }, []),
  );
  const code = normalizeBarcode(barcode);
  const owner = code ? barcodeOwner(shopId, code, product?.id) : null;
  // Réassort acheté chez un fournisseur : montant proposé = quantité × prix d'achat.
  const [supplierId, setSupplierId] = useState<string | null>(null);
  // Fournisseur habituel : la liste de réassort lui envoie ce produit.
  const [usual, setUsual] = useState<string | null>(product?.supplierId ?? null);
  const [amountEdit, setAmountEdit] = useState<string | null>(null);
  const [paid, setPaid] = useState<PaidNow>("none");
  const [partDigits, setPartDigits] = useState("");
  const [method, setMethod] = useState<PaidMethod>("cash");
  useFocusEffect(
    useCallback(() => {
      const created = takePickedSupplier();
      if (created) {
        setSupplierId(created);
        setUsual((u) => u ?? created);
      }
    }, [setSupplierId, setUsual]),
  );
  const buying = supplierId !== null && qty > 0;
  const purchaseAmount = amountEdit !== null ? toInt(amountEdit) : qty * toInt(buy);
  const paidNow = paidNowAmount(paid, purchaseAmount, partDigits);
  const [error, setError] = useState<string | null>(null);
  // Date de péremption du stock ajouté (JJ/MM/AAAA, facultatif).
  const [expiry, setExpiry] = useState("");
  const [expiryError, setExpiryError] = useState<string | null>(null);
  const margin = unitMargin(toInt(buy), toInt(sell));
  // Prix d'achat changé sur une fiche existante : l'encadré des prix remplace la ligne de marge.
  const buyChanged = !!product && product.buyPrice > 0 && toInt(buy) > 0 && toInt(buy) !== product.buyPrice;
  const priceHistory = useProductPrices(product?.id);
  const supplierNames = useSupplierNames(shopId);

  const choosePhoto = async (source: PhotoSource) => {
    const uri = await pickProductPhoto(source).catch(() => null);
    if (uri) setPhoto(uri);
  };

  const save = () => {
    const input = {
      name,
      buyPrice: toInt(buy),
      sellPrice: toInt(sell),
      lowStockThreshold: threshold,
      wholesalePrice: wholesaleOn ? toInt(wholesale) : null,
      wholesaleMinQty: wholesaleOn ? wholesaleQty : null,
      promoPrice: promoOn ? toInt(promo) : null,
      promoUntil: promoOn ? promoUntil : null,
      barcode: code,
      localPhotoUri: photo,
      supplierId: usual,
    };
    const expiresOn = qty > 0 && expiry.trim() ? parseDateInput(expiry) : null;
    if (qty > 0 && expiry.trim()) {
      const problem = !expiresOn ? "expiry.field_invalid" : expiresOn < todayIso() ? "expiry.field_past" : null;
      if (problem) {
        haptic.error();
        setExpiryError(t(problem));
        return setError(t(problem));
      }
    }
    if (buying && purchaseAmount <= 0) return setError(t("suppliers.amount_required"));
    if (buying && paid === "part" && (paidNow <= 0 || paidNow >= purchaseAmount)) return setError(t("suppliers.part_invalid"));
    const purchase = (productId: string, stockAlreadySet: boolean) =>
      recordRestockPurchase({ shopId, productId, qty, supplierId: supplierId!, amount: purchaseAmount, paidNow, method, stockAlreadySet });
    try {
      if (product) {
        // Arrivage (avec ou sans fournisseur) : le nouveau prix d'achat est noté comme tel.
        updateProduct(product.id, input, { source: qty > 0 ? "restock" : "edit", supplierId: buying ? supplierId : null });
        if (buying) purchase(product.id, false);
        else if (qty !== 0) restock(product.id, qty);
        if (expiresOn) addLot(shopId, product.id, qty, expiresOn);
      } else {
        const newId = createProduct(shopId, { ...input, stockQty: qty });
        if (buying) purchase(newId, true);
        if (expiresOn) addLot(shopId, newId, qty, expiresOn);
        if (addToSale) useScan.getState().addToSale(newId);
      }
      haptic.success();
      router.back();
    } catch (e) {
      haptic.error();
      const code = (e as Error).message;
      setError(
        t(
          code === "name_required"
            ? "product.name_required"
            : code.startsWith("wholesale_") || code.startsWith("promo_")
              ? `product.${code}`
              : "product.price_required",
        ),
      );
    }
  };

  const remove = () =>
    Alert.alert(t("product.delete"), t("product.delete_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("product.delete"), style: "destructive", onPress: () => { deleteProduct(product!.id); router.back(); } },
    ]);

  return (
    <Screen
      title={t(product ? "product.edit_title" : "product.new_title")}
      back
      speech={t("product.speech")}
      footer={
        // Barre du bas façon « Total price · Add to cart » : prix de vente à gauche, bouton à droite.
        // L'erreur s'affiche juste au-dessus, là où le doigt vient de toucher.
        <View style={{ gap: 6 }}>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <View style={[styles.footer, { backgroundColor: theme.colors.surface, ...theme.shadow("md") }]}>
          <View style={{ flex: 1, paddingLeft: 8 }}>
            <AppText variant="caption" color="textSecondary">{t("stock.sell_price")}</AppText>
            <AppText variant="bodyLg" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter_700Bold" }}>
              {formatAmount(toInt(sell))}
            </AppText>
          </View>
          <View style={{ flex: 1.3 }}>
            <Button testID="product-save" label={t("product.save")} onPress={save} />
          </View>
        </View>
        </View>
      }
    >
      {/* Grande photo, comme les fiches produit des boutiques ; appareil photo et galerie en bas. */}
      <View style={[styles.photo, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
        {photo ? (
          <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={t("product.photo")} />
        ) : (
          <View style={{ alignItems: "center", gap: 8 }}>
            <View style={[styles.photoIcon, { backgroundColor: theme.colors.surfaceMuted }]}>
              <Package size={40} color={theme.colors.textSecondary} strokeWidth={1.6} />
            </View>
            <AppText variant="bodySm" color="textSecondary">{t("product.photo")}</AppText>
          </View>
        )}
        <View style={styles.photoActions}>
          <PhotoButton icon={Camera} label={t("product.take_photo")} onPress={() => void choosePhoto("camera")} />
          <PhotoButton icon={ImageIcon} label={t("product.choose_photo")} onPress={() => void choosePhoto("library")} />
        </View>
      </View>

      <TextField testID="product-name" label={t("product.name")} placeholder={t("product.name_placeholder")} value={name} onChangeText={setName} maxLength={80} autoCapitalize="sentences" />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <TextField testID="product-buy" label={t("product.buy_price")} value={buy} onChangeText={(v) => setBuy(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="2 000" />
        </View>
        <View style={{ flex: 1 }}>
          <TextField testID="product-sell" label={t("product.sell_price")} value={sell} onChangeText={(v) => setSell(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="2 500" />
        </View>
      </View>
      {product ? <BuyPriceChange oldBuy={product.buyPrice} oldSell={product.sellPrice} newBuy={toInt(buy)} sell={toInt(sell)} onPick={(p) => setSell(String(p))} /> : null}
      {toInt(sell) > 0 && !buyChanged ? (
        margin >= 0 ? (
          <Notice>{t("product.margin", { amount: formatAmount(margin) })}</Notice>
        ) : (
          <Notice tone="accentSoft" color="accentText">{t("product.loss", { amount: formatAmount(-margin) })}</Notice>
        )
      ) : null}

      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <TextField
            testID="product-barcode"
            label={t("product.barcode")}
            value={barcode}
            onChangeText={setBarcode}
            placeholder={t("product.barcode_placeholder")}
            keyboardType="number-pad"
            maxLength={40}
          />
        </View>
        <Tap
          testID="product-barcode-scan"
          accessibilityRole="button"
          accessibilityLabel={t("product.barcode_scan")}
          onPress={() => router.push({ pathname: "/scan", params: { mode: "assign" } })}
          style={({ pressed }) => [styles.scanBtn, { backgroundColor: theme.colors.primary, opacity: pressed ? 0.8 : 1 }]}
        >
          <ScanBarcode size={22} color={theme.colors.onPrimary} />
        </Tap>
      </View>
      {owner ? (
        <Notice tone="accentSoft" color="accentText">{t("product.barcode_taken", { name: owner.name })}</Notice>
      ) : code && !eanChecksumOk(code) ? (
        <Notice tone="accentSoft" color="accentText">{t("product.barcode_check")}</Notice>
      ) : null}

      <WholesaleCard
        on={wholesaleOn}
        onToggle={(on) => {
          setWholesaleOn(on);
          setError(null);
        }}
        price={wholesale}
        onPrice={setWholesale}
        minQty={wholesaleQty}
        onMinQty={setWholesaleQty}
        buyPrice={toInt(buy)}
        sellPrice={toInt(sell)}
      />

      <PromoCard
        on={promoOn}
        onToggle={(on) => {
          setPromoOn(on);
          setError(null);
        }}
        price={promo}
        onPrice={setPromo}
        until={promoUntil}
        onUntil={setPromoUntil}
        sellPrice={toInt(sell)}
      />
      {product && promoActive(product, todayIso()) ? (
        <Button
          testID="product-promo-announce"
          variant="soft"
          size="md"
          icon={Megaphone}
          label={t("broadcast.announce_promo")}
          onPress={() => router.push({ pathname: "/broadcast/new", params: { productId: product.id, template: "promo" } })}
        />
      ) : null}

      <Card>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t(product ? "product.restock" : "product.qty")}</AppText>
        {product ? <AppText variant="bodySm" color="textSecondary">{t("product.current_qty", { count: product.stockQty + qty })}</AppText> : null}
        <View testID="product-qty">
          <QuantityStepper value={qty} onChange={(v) => setQty(product ? v : Math.max(v, 0))} label={t("product.qty")} />
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          {[5, 10, 24].map((n) => (
            <View key={n} style={{ flex: 1 }}>
              <Button variant="ghost" size="md" label={`+${n}`} onPress={() => setQty((q) => q + n)} />
            </View>
          ))}
        </View>
        {qty > 0 ? (
          <View style={{ marginTop: 12 }}>
            <ExpiryDateField
              testID="product-expiry"
              value={expiry}
              onChange={(v) => {
                setExpiry(v);
                setExpiryError(null);
                setError(null);
              }}
              error={expiryError}
            />
          </View>
        ) : null}
      </Card>

      {product ? <ProductLotsCard productId={product.id} stockQty={product.stockQty} /> : null}
      {product ? <PriceHistoryCard changes={priceHistory} suppliers={supplierNames} /> : null}

      {qty > 0 ? (
        <RestockSupplier
          shopId={shopId}
          supplierId={supplierId}
          onSupplier={(id) => {
            setSupplierId(id);
            if (id) setUsual((u) => u ?? id);
            setError(null);
          }}
          amount={purchaseAmount}
          amountEdit={amountEdit}
          onAmountEdit={setAmountEdit}
          paid={paid}
          onPaid={setPaid}
          partDigits={partDigits}
          onPartDigits={setPartDigits}
          method={method}
          onMethod={setMethod}
        />
      ) : null}

      <UsualSupplier shopId={shopId} value={usual} onChange={setUsual} />

      <Card>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("product.threshold")}</AppText>
        <AppText variant="bodySm" color="textSecondary">{t("product.threshold_hint")}</AppText>
        <QuantityStepper value={threshold} onChange={(v) => setThreshold(Math.max(v, 0))} label={t("product.threshold")} />
      </Card>

      {product ? <ProductHistory product={product} /> : null}

      {product ? <Button variant="ghost" size="md" icon={Trash2} label={t("product.delete")} onPress={remove} /> : null}
    </Screen>
  );
}

/** Fournisseur habituel : la liste de réassort regroupe les produits par fournisseur. */
function UsualSupplier({ shopId, value, onChange }: { shopId: string; value: string | null; onChange: (id: string | null) => void }) {
  const { t } = useTranslation();
  const { lines } = useSupplierBook(shopId);
  if (!lines.length) return null;
  const options = [{ value: "none", label: t("suppliers.none") }, ...lines.map((l) => ({ value: l.id, label: l.name }))];
  return (
    <Card testID="product-usual-supplier">
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("restock.usual_supplier")}</AppText>
      <AppText variant="bodySm" color="textSecondary">{t("restock.usual_supplier_hint")}</AppText>
      <ChipGroup<string> wrap value={value && lines.some((l) => l.id === value) ? value : "none"} options={options} onChange={(v) => onChange(v === "none" ? null : v)} />
    </Card>
  );
}

/** Réassort acheté chez un fournisseur (facultatif) : qui, combien, payé maintenant ou à crédit. */
function RestockSupplier(props: {
  shopId: string;
  supplierId: string | null;
  onSupplier: (id: string | null) => void;
  amount: number;
  amountEdit: string | null;
  onAmountEdit: (v: string | null) => void;
  paid: PaidNow;
  onPaid: (p: PaidNow) => void;
  partDigits: string;
  onPartDigits: (v: string) => void;
  method: PaidMethod;
  onMethod: (m: PaidMethod) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const { lines } = useSupplierBook(props.shopId);
  const options = [{ value: "none", label: t("suppliers.none") }, ...lines.map((l) => ({ value: l.id, label: l.name }))];
  return (
    <Card testID="product-supplier">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={[styles.wholesaleIcon, { backgroundColor: theme.colors.accentSoft }]}>
          <Truck size={20} color={theme.colors.text} />
        </View>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", flex: 1 }}>{t("suppliers.bought_from")}</AppText>
      </View>
      {lines.length ? (
        <ChipGroup<string> wrap value={props.supplierId ?? "none"} options={options} onChange={(v) => props.onSupplier(v === "none" ? null : v)} />
      ) : null}
      <Button
        testID="product-supplier-new"
        variant="ghost"
        size="md"
        icon={Plus}
        label={t("suppliers.new_short")}
        onPress={() => router.push({ pathname: "/supplier/new", params: { pick: "1" } })}
      />
      {props.supplierId ? (
        <View style={{ gap: 12 }}>
          <TextField
            testID="product-supplier-amount"
            label={t("suppliers.purchase_amount")}
            secondary={props.amountEdit === null ? t("suppliers.restock_amount_hint") : undefined}
            value={props.amount > 0 ? formatAmount(props.amount, false) : ""}
            onChangeText={(v) => props.onAmountEdit(v.replace(/\D/g, "").slice(0, 9))}
            keyboardType="number-pad"
            placeholder="0"
          />
          <PaidNowPicker
            amount={props.amount}
            paid={props.paid}
            onPaid={props.onPaid}
            partDigits={props.partDigits}
            onPartDigits={props.onPartDigits}
            method={props.method}
            onMethod={props.onMethod}
          />
        </View>
      ) : null}
    </Card>
  );
}

/** Prix de gros (facultatif) : prix, quantité minimum, marge en gros. */
function WholesaleCard(props: {
  on: boolean;
  onToggle: (on: boolean) => void;
  price: string;
  onPrice: (v: string) => void;
  minQty: number;
  onMinQty: (v: number) => void;
  buyPrice: number;
  sellPrice: number;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const price = toInt(props.price);
  const margin = unitMargin(props.buyPrice, price);
  const problem = props.on && price > 0 && props.sellPrice > 0 ? wholesaleError(props.sellPrice, price, props.minQty) : null;
  return (
    <Card testID="product-wholesale">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={[styles.wholesaleIcon, { backgroundColor: theme.colors.primarySoft }]}>
          <Users size={20} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("product.wholesale_title")}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t("product.wholesale_hint")}</AppText>
        </View>
        {props.on ? (
          <Tap
            testID="product-wholesale-remove"
            accessibilityRole="button"
            accessibilityLabel={t("product.wholesale_remove")}
            onPress={() => props.onToggle(false)}
            hitSlop={8}
            style={[styles.wholesaleIcon, { backgroundColor: theme.colors.surfaceMuted }]}
          >
            <X size={18} color={theme.colors.textSecondary} />
          </Tap>
        ) : null}
      </View>
      {props.on ? (
        <>
          <TextField
            testID="product-wholesale-price"
            label={t("product.wholesale_price_label")}
            value={props.price}
            onChangeText={(v) => props.onPrice(v.replace(/\D/g, ""))}
            keyboardType="number-pad"
            placeholder="2 300"
          />
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", marginTop: 4 }}>{t("product.wholesale_from")}</AppText>
          <View testID="product-wholesale-qty">
            <QuantityStepper value={props.minQty} onChange={(v) => props.onMinQty(Math.max(v, WHOLESALE_MIN_QTY))} label={t("product.wholesale_from")} />
          </View>
          {problem ? (
            <Notice tone="accentSoft" color="accentText">{t(`product.${problem}`)}</Notice>
          ) : price > 0 ? (
            <Notice>
              {margin >= 0
                ? t("product.wholesale_summary", { price: formatAmount(price), count: props.minQty, amount: formatAmount(margin) })
                : t("product.wholesale_summary_loss", { price: formatAmount(price), count: props.minQty, amount: formatAmount(-margin) })}
            </Notice>
          ) : null}
        </>
      ) : (
        <Button testID="product-wholesale-add" variant="secondary" size="md" icon={Plus} label={t("product.wholesale_add")} onPress={() => props.onToggle(true)} />
      )}
    </Card>
  );
}

/**
 * Promotion (facultative) : prix promo (ou -5/-10/-20 % du prix de vente), durée
 * (1 semaine, 2 semaines, 1 mois, sans fin). Appliquée toute seule à la vente.
 */
function PromoCard(props: {
  on: boolean;
  onToggle: (on: boolean) => void;
  price: string;
  onPrice: (v: string) => void;
  until: string | null;
  onUntil: (v: string | null) => void;
  sellPrice: number;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const today = todayIso();
  const price = toInt(props.price);
  const problem = props.on && price > 0 && props.sellPrice > 0 ? promoError(props.sellPrice, price) : null;
  const length = PROMO_LENGTHS.find((l) => promoUntilFor(l, today) === props.until) ?? null;
  const ended = promoEnded({ sellPrice: props.sellPrice, promoPrice: price || null, promoUntil: props.until }, today);
  const percent = promoPercent(props.sellPrice, price);
  return (
    <Card testID="product-promo">
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={[styles.wholesaleIcon, { backgroundColor: theme.colors.dangerSoft }]}>
          <Tag size={20} color={theme.colors.danger} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("promo.title")}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t("promo.hint")}</AppText>
        </View>
        {props.on ? (
          <Tap
            testID="product-promo-remove"
            accessibilityRole="button"
            accessibilityLabel={t("promo.remove")}
            onPress={() => props.onToggle(false)}
            hitSlop={8}
            style={[styles.wholesaleIcon, { backgroundColor: theme.colors.surfaceMuted }]}
          >
            <X size={18} color={theme.colors.textSecondary} />
          </Tap>
        ) : null}
      </View>
      {props.on ? (
        <>
          {props.sellPrice > 0 ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              {[5, 10, 20].map((p) => (
                <View key={p} style={{ flex: 1 }}>
                  <Button
                    testID={`product-promo-${p}`}
                    variant={percent === p ? "soft" : "secondary"}
                    size="md"
                    label={`-${p} %`}
                    onPress={() => props.onPrice(String(Math.round((props.sellPrice * (100 - p)) / 100)))}
                  />
                </View>
              ))}
            </View>
          ) : null}
          <TextField
            testID="product-promo-price"
            label={t("promo.price_label")}
            value={props.price}
            onChangeText={(v) => props.onPrice(v.replace(/\D/g, ""))}
            keyboardType="number-pad"
            placeholder="900"
          />
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", marginTop: 4 }}>{t("promo.until")}</AppText>
          <ChipGroup<PromoLength | "">
            value={length ?? ""}
            onChange={(l) => props.onUntil(l ? promoUntilFor(l, today) : props.until)}
            options={PROMO_LENGTHS.map((l) => ({ value: l, label: t(`promo.length_${l}`) }))}
          />
          {problem ? (
            <Notice tone="accentSoft" color="accentText">{t(`product.${problem}`)}</Notice>
          ) : ended ? (
            <Notice tone="accentSoft" color="accentText">{t("promo.ended", { date: formatDay(props.until!) })}</Notice>
          ) : price > 0 && props.sellPrice > 0 ? (
            <Notice>
              {props.until
                ? t("promo.summary", { percent, price: formatAmount(price), regular: formatAmount(props.sellPrice), date: formatDay(props.until) })
                : t("promo.summary_forever", { percent, price: formatAmount(price), regular: formatAmount(props.sellPrice) })}
            </Notice>
          ) : null}
        </>
      ) : (
        <Button testID="product-promo-add" variant="secondary" size="md" icon={Plus} label={t("promo.add")} onPress={() => props.onToggle(true)} />
      )}
    </Card>
  );
}

/** Derniers mouvements du produit (pertes, inventaires, réassorts) et bouton « Signaler une perte ». */
function ProductHistory({ product }: { product: Product }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const moves = useProductMovements(product.shopId, product.id);
  return (
    <Card testID="product-history">
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", flex: 1 }}>{t("stock_moves.product_history")}</AppText>
        {moves.length ? (
          <Tap accessibilityRole="button" onPress={() => router.push("/stock-moves/history")} style={{ flexDirection: "row", alignItems: "center" }} hitSlop={8}>
            <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("stock_moves.see_all")}</AppText>
            <ChevronRight size={16} color={theme.colors.primary} />
          </Tap>
        ) : null}
      </View>
      {moves.length ? (
        moves.map((m, i) => <MovementLine key={m.id} m={m} showProduct={false} first={i === 0} />)
      ) : (
        <AppText variant="bodySm" color="textSecondary" style={{ paddingVertical: 8 }}>{t("stock_moves.product_history_empty")}</AppText>
      )}
      <Button
        testID="product-loss"
        variant="secondary"
        size="md"
        icon={PackageMinus}
        label={t("stock_moves.loss_title")}
        onPress={() => router.push({ pathname: "/stock-moves/loss", params: { productId: product.id } })}
      />
    </Card>
  );
}

function PhotoButton({ icon: Icon, label, onPress }: { icon: typeof Camera; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.photoBtn, { backgroundColor: theme.colors.primary, opacity: pressed ? 0.8 : 1 }]}
    >
      <Icon size={18} color={theme.colors.onPrimary} />
      <AppText variant="caption" color="onPrimary" style={{ fontFamily: "Inter_600SemiBold" }}>{label}</AppText>
    </Tap>
  );
}

const styles = StyleSheet.create({
  scanBtn: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  wholesaleIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  photo: { height: 220, borderRadius: 28, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  photoIcon: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  photoActions: { position: "absolute", bottom: 12, right: 12, left: 12, flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  photoBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, minHeight: 40, borderRadius: 999 },
  footer: { flexDirection: "row", alignItems: "center", gap: 12, padding: 8, borderRadius: 999 },
});
