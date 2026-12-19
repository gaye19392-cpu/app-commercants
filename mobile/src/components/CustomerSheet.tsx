import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { customerRemaining } from "@/data/debts";
import { useTranslation } from "@/i18n";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { CustomerPicker } from "./CustomerPicker";
import { NewCustomerForm } from "./NewCustomerForm";

/** Feuille « Client de la vente » : recherche, ou nouveau client (carte de fidélité, reçu). */
export function CustomerSheet({ shopId, hasCustomer, onPick, onRemove, onClose }: {
  shopId: string;
  hasCustomer: boolean;
  onPick: (id: string, name: string) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [newForm, setNewForm] = useState(false);
  const pick = (id: string, name: string) => {
    onPick(id, name);
    onClose();
  };
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t("sale.customer_title")} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView
          edges={["bottom"]}
          style={[styles.sheet, { backgroundColor: theme.colors.background, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl }]}
        >
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <AppText variant="h2">{t("sale.customer_title")}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t("sale.customer_hint")}</AppText>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingVertical: 8 }}>
            {newForm ? (
              <NewCustomerForm shopId={shopId} onCreated={pick} />
            ) : (
              <CustomerPicker shopId={shopId} remainingOf={customerRemaining} onNew={() => setNewForm(true)} onPick={pick} />
            )}
          </ScrollView>
          {hasCustomer ? (
            <Button
              testID="sale-customer-remove"
              variant="ghost"
              label={t("sale.customer_remove")}
              onPress={() => {
                onRemove();
                onClose();
              }}
            />
          ) : null}
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 8, maxHeight: 620 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 4 },
});
