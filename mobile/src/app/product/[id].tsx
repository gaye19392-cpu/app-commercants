import { router, useLocalSearchParams } from "expo-router";
import { Camera, ChevronRight, ImageIcon, Package, PackageMinus, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, Image, Pressable, StyleSheet, View } from "react-native";

import { AppText, Button, Card, ErrorText, MovementLine, Notice, QuantityStepper, Screen, TextField } from "@/components";
import { createProduct, deleteProduct, restock, unitMargin, updateProduct, useProduct, type Product } from "@/data/products";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { pickProductPhoto, type PhotoSource } from "@/lib/photos";
import { useProductMovements } from "@/data/stockMovements";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const toInt = (v: string) => Number(v.replace(/\D/g, "") || 0);

/** Écran 18 · Nouveau produit / modifier un produit. */
export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const existing = useProduct(id === "new" ? "" : id);
  if (id !== "new" && !existing) return <Screen title="" back>{null}</Screen>;
  return <ProductForm key={existing?.id ?? "new"} product={existing} />;
}

function ProductForm({ product }: { product: Product | null }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [name, setName] = useState(product?.name ?? "");
  const [buy, setBuy] = useState(product ? String(product.buyPrice) : "");
  const [sell, setSell] = useState(product ? String(product.sellPrice) : "");
  const [qty, setQty] = useState(product ? 0 : 1); // nouveau : quantité ; modification : réassort (+/−)
  const [threshold, setThreshold] = useState(product?.lowStockThreshold ?? 3);
  const [photo, setPhoto] = useState<string | null>(product?.localPhotoUri ?? null);
  const [error, setError] = useState<string | null>(null);
  const margin = unitMargin(toInt(buy), toInt(sell));

  const choosePhoto = async (source: PhotoSource) => {
    const uri = await pickProductPhoto(source).catch(() => null);
    if (uri) setPhoto(uri);
  };

  const save = () => {
    const input = { name, buyPrice: toInt(buy), sellPrice: toInt(sell), lowStockThreshold: threshold, localPhotoUri: photo };
    try {
      if (product) {
        updateProduct(product.id, input);
        if (qty !== 0) restock(product.id, qty);
      } else {
        createProduct(shopId, { ...input, stockQty: qty });
      }
      haptic.success();
      router.back();
    } catch (e) {
      haptic.error();
      const code = (e as Error).message;
      setError(t(code === "name_required" ? "product.name_required" : "product.price_required"));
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
      {toInt(sell) > 0 ? (
        margin >= 0 ? (
          <Notice>{t("product.margin", { amount: formatAmount(margin) })}</Notice>
        ) : (
          <Notice tone="accentSoft" color="accentText">{t("product.loss", { amount: formatAmount(-margin) })}</Notice>
        )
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
      </Card>

      <Card>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("product.threshold")}</AppText>
        <AppText variant="bodySm" color="textSecondary">{t("product.threshold_hint")}</AppText>
        <QuantityStepper value={threshold} onChange={(v) => setThreshold(Math.max(v, 0))} label={t("product.threshold")} />
      </Card>

      {product ? <ProductHistory product={product} /> : null}

      <ErrorText>{error}</ErrorText>
      {product ? <Button variant="ghost" size="md" icon={Trash2} label={t("product.delete")} onPress={remove} /> : null}
    </Screen>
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
          <Pressable accessibilityRole="button" onPress={() => router.push("/stock-moves/history")} style={{ flexDirection: "row", alignItems: "center" }} hitSlop={8}>
            <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("stock_moves.see_all")}</AppText>
            <ChevronRight size={16} color={theme.colors.primary} />
          </Pressable>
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
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.photoBtn, { backgroundColor: theme.colors.ink, opacity: pressed ? 0.8 : 1 }]}
    >
      <Icon size={18} color={theme.colors.onInk} />
      <AppText variant="caption" color="onInk" style={{ fontFamily: "Inter_600SemiBold" }}>{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  photo: { height: 220, borderRadius: 28, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  photoIcon: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  photoActions: { position: "absolute", bottom: 12, right: 12, left: 12, flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  photoBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, minHeight: 40, borderRadius: 999 },
  footer: { flexDirection: "row", alignItems: "center", gap: 12, padding: 8, borderRadius: 999 },
});
