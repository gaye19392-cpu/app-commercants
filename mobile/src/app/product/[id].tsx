import { router, useLocalSearchParams } from "expo-router";
import { Camera, ImageIcon, Package, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, Image, View } from "react-native";

import { AppText, Button, Card, ErrorText, Notice, QuantityStepper, Screen, TextField } from "@/components";
import { createProduct, deleteProduct, restock, unitMargin, updateProduct, useProduct, type Product } from "@/data/products";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { pickProductPhoto, type PhotoSource } from "@/lib/photos";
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
      footer={<Button testID="product-save" label={t("product.save")} onPress={save} />}
    >
      <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <View style={{ width: 96, height: 96, borderRadius: theme.radius.lg, backgroundColor: theme.colors.surfaceMuted, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {photo ? <Image source={{ uri: photo }} style={{ width: 96, height: 96 }} accessibilityLabel={t("product.photo")} /> : <Package size={36} color={theme.colors.textSecondary} />}
        </View>
        <View style={{ flex: 1, gap: 8 }}>
          <Button variant="soft" size="md" icon={Camera} label={t("product.take_photo")} onPress={() => void choosePhoto("camera")} />
          <Button variant="ghost" size="md" icon={ImageIcon} label={t("product.choose_photo")} onPress={() => void choosePhoto("library")} />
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

      <ErrorText>{error}</ErrorText>
      {product ? <Button variant="ghost" size="md" icon={Trash2} label={t("product.delete")} onPress={remove} /> : null}
    </Screen>
  );
}
