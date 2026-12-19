import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useStock } from "@/data/products";
import { todayIso } from "@/domain/debts";
import { linePrice } from "@/domain/promo";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { SearchBar } from "./Misc";
import { ProductVisual } from "./ProductVisual";
import { Tap } from "./Tap";

export type PickedProduct = ReturnType<typeof useStock>[number];

/** Feuille de choix d'un produit du stock (prix du jour, promotion comprise). */
export function ProductPickerSheet({ shopId, title, testPrefix, onPick, onClose }: {
  shopId: string;
  title: string;
  /** testID : `<prefix>-search`, `<prefix>-<id>`. */
  testPrefix: string;
  onPick: (p: PickedProduct, price: number) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const list = useStock(shopId, search);
  const today = todayIso();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={title} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView edges={["bottom"]} style={[styles.sheet, { backgroundColor: theme.colors.background, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <AppText variant="h2">{title}</AppText>
          <SearchBar testID={`${testPrefix}-search`} value={search} onChange={setSearch} placeholder={t("stock.search")} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 4, paddingVertical: 8 }}>
            {list.length === 0 ? <AppText variant="bodySm" color="textSecondary">{t("invoices.no_product")}</AppText> : null}
            {list.map((p) => {
              const price = linePrice(p, 1, false, today).unitPrice;
              return (
                <Tap
                  key={p.id}
                  testID={`${testPrefix}-${p.id}`}
                  accessibilityRole="button"
                  onPress={() => {
                    onPick(p, price);
                    haptic.tap();
                    onClose();
                  }}
                  style={[styles.productRow, { backgroundColor: theme.colors.surface }]}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 12, overflow: "hidden" }}>
                    <ProductVisual name={p.name} photo={p.localPhotoUri} size={40} />
                  </View>
                  <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{p.name}</AppText>
                  <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(price)}</AppText>
                </Tap>
              );
            })}
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 8, maxHeight: 620 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 4 },
  productRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 14 },
});
