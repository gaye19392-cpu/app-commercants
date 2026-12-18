import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Camera, Check, Flashlight, FlashlightOff, ScanBarcode, ShoppingBasket } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";

import { AppText, Button, Card, QuantityStepper, Screen, TextField } from "@/components";
import { findByBarcode, type Product } from "@/data/products";
import { useSellableProducts } from "@/data/reports";
import { BARCODE_TYPES, makeScanFilter, normalizeBarcode } from "@/domain/barcode";
import { unitPriceFor } from "@/domain/wholesale";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useScan } from "@/store/scan";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/**
 * Scanner un code-barres avec la caméra (ou le taper) :
 * - `sale` : chaque lecture ajoute une unité ; « Ajouter au panier » revient à la vente ;
 * - `find` : ouvre la fiche du produit (ou propose de le créer) ;
 * - `assign` : renvoie le code à la fiche produit.
 */
type Mode = "sale" | "find" | "assign";
type Result = { kind: "added"; product: Product } | { kind: "unknown"; code: string } | null;

export default function ScanScreen() {
  const { mode = "find" } = useLocalSearchParams<{ mode?: Mode }>();
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [permission, requestPermission] = useCameraPermissions();
  const [focused, setFocused] = useState(true);
  const [torch, setTorch] = useState(false);
  const [manual, setManual] = useState("");
  const [result, setResult] = useState<Result>(null);
  const filter = useRef(makeScanFilter()).current;
  const saleCart = useScan((s) => s.saleCart);
  const allProducts = useSellableProducts(shopId, "");

  // La caméra n'est active que sur cet écran (elle s'arrête pendant « Créer le produit »).
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const handle = (raw: string) => {
    const code = normalizeBarcode(raw);
    if (!code) return;
    if (mode === "assign") {
      haptic.success();
      useScan.getState().assign(code);
      router.back();
      return;
    }
    const product = findByBarcode(shopId, code);
    if (!product) {
      haptic.error();
      setResult({ kind: "unknown", code });
      return;
    }
    haptic.success();
    if (mode === "find") {
      router.replace({ pathname: "/product/[id]", params: { id: product.id } });
      return;
    }
    useScan.getState().addToSale(product.id);
    setResult({ kind: "added", product });
  };

  const onScanned = ({ data }: { data: string }) => {
    if (filter(data, Date.now())) handle(data);
  };

  const submitManual = () => {
    handle(manual);
    setManual("");
  };

  const createProduct = (code: string) => {
    const params = { id: "new", barcode: code, ...(mode === "sale" ? { addToSale: "1" } : {}) };
    setResult(null);
    if (mode === "find") router.replace({ pathname: "/product/[id]", params });
    else router.push({ pathname: "/product/[id]", params });
  };

  const scanned = useMemo(
    () => allProducts.filter((p) => (saleCart[p.id] ?? 0) > 0).map((p) => ({ product: p, qty: saleCart[p.id]! })),
    [allProducts, saleCart],
  );
  const count = scanned.reduce((n, s) => n + s.qty, 0);
  const total = scanned.reduce((n, s) => n + s.qty * unitPriceFor(s.product, s.qty), 0);

  return (
    <Screen
      title={t(mode === "sale" ? "scan.title_sale" : mode === "assign" ? "scan.title_assign" : "scan.title_find")}
      back
      speech={t("scan.speech")}
      footer={
        mode === "sale" ? (
          <Button
            testID="scan-done"
            icon={ShoppingBasket}
            label={count ? t("scan.add_to_cart", { count, total: formatAmount(total) }) : t("scan.back_to_sale")}
            onPress={() => router.back()}
          />
        ) : undefined
      }
    >
      <View style={[styles.camera, { backgroundColor: theme.colors.ink }]}>
        {permission?.granted && focused ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={torch}
            barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
            onBarcodeScanned={onScanned}
          />
        ) : null}
        {permission && !permission.granted ? (
          <View style={styles.permission}>
            <Camera size={36} color={theme.colors.onInk} />
            <AppText variant="bodyMd" color="onInk" style={{ textAlign: "center" }}>{t("scan.permission")}</AppText>
            <Button
              testID="scan-allow"
              size="md"
              label={t(permission.canAskAgain ? "scan.allow" : "scan.open_settings")}
              onPress={() => (permission.canAskAgain ? void requestPermission() : void Linking.openSettings())}
            />
          </View>
        ) : (
          <>
            {/* Cadre de visée vert, façon caisse de supermarché. */}
            <View pointerEvents="none" style={[styles.frame, { borderColor: theme.colors.primary }]}>
              <View style={[styles.laser, { backgroundColor: theme.colors.primary }]} />
            </View>
            <View pointerEvents="none" style={styles.hint}>
              <AppText variant="bodySm" color="onInk" style={{ textAlign: "center" }}>{t("scan.aim")}</AppText>
            </View>
            {Platform.OS !== "web" ? (
              <Pressable
                testID="scan-torch"
                accessibilityRole="button"
                accessibilityLabel={t(torch ? "scan.torch_off" : "scan.torch_on")}
                onPress={() => setTorch((v) => !v)}
                style={[styles.torch, { backgroundColor: torch ? theme.colors.primary : "rgba(255,255,255,0.18)" }]}
              >
                {torch ? <Flashlight size={20} color={theme.colors.onPrimary} /> : <FlashlightOff size={20} color={theme.colors.onInk} />}
              </Pressable>
            ) : null}
          </>
        )}
      </View>

      {result?.kind === "added" ? (
        <View testID="scan-added" style={[styles.result, { backgroundColor: theme.colors.primarySoft }]}>
          <View style={[styles.resultIcon, { backgroundColor: theme.colors.primary }]}>
            <Check size={18} color={theme.colors.onPrimary} strokeWidth={3} />
          </View>
          <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }} numberOfLines={2}>
            {t("scan.added", { name: result.product.name })}
          </AppText>
        </View>
      ) : null}
      {result?.kind === "unknown" ? (
        <View testID="scan-unknown" style={[styles.unknown, { backgroundColor: theme.colors.primary }]}>
          <AppText variant="bodyMd" color="onPrimary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("scan.unknown_title")}</AppText>
          <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.8 }}>{t("scan.unknown_text", { code: result.code })}</AppText>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
            <View style={{ flex: 1.5 }}>
              <Button testID="scan-create" size="md" label={t("scan.create")} onPress={() => createProduct(result.code)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" size="md" label={t("scan.continue")} onPress={() => setResult(null)} />
            </View>
          </View>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <View style={{ flex: 1 }}>
          <TextField
            testID="scan-manual"
            label={t("scan.manual")}
            value={manual}
            onChangeText={setManual}
            placeholder={t("scan.manual_placeholder")}
            keyboardType="number-pad"
            returnKeyType="done"
            onSubmitEditing={submitManual}
            maxLength={40}
          />
        </View>
        <View style={{ width: 72, paddingBottom: 2 }}>
          <Button testID="scan-manual-ok" size="md" label="OK" disabled={!normalizeBarcode(manual)} onPress={submitManual} />
        </View>
      </View>

      {mode === "sale" ? (
        <Card testID="scan-list">
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("scan.list_title")}</AppText>
          {scanned.length ? (
            scanned.map(({ product: p, qty }) => (
              <View key={p.id} testID="scan-row" style={styles.row}>
                <View style={{ flex: 1 }}>
                  <AppText variant="bodyMd" numberOfLines={1}>{p.name}</AppText>
                  <AppText variant="caption" color="textSecondary">{formatAmount(unitPriceFor(p, qty))}</AppText>
                </View>
                <View style={{ width: 132 }}>
                  <QuantityStepper value={qty} onChange={(q) => useScan.getState().setSaleQty(p.id, Math.max(q, 0))} label={p.name} />
                </View>
              </View>
            ))
          ) : (
            <View style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6 }}>
              <ScanBarcode size={20} color={theme.colors.textSecondary} />
              <AppText variant="bodySm" color="textSecondary" style={{ flex: 1 }}>{t("scan.list_empty")}</AppText>
            </View>
          )}
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { height: 300, borderRadius: 24, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  frame: { width: "78%", height: 130, borderWidth: 3, borderRadius: 18, justifyContent: "center" },
  laser: { height: 2, marginHorizontal: 12, opacity: 0.9 },
  hint: { position: "absolute", bottom: 14, left: 16, right: 16 },
  torch: { position: "absolute", top: 12, right: 12, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  permission: { alignItems: "center", gap: 12, padding: 24 },
  result: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 16 },
  resultIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  unknown: { padding: 14, borderRadius: 18, gap: 2 },
  row: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
});
