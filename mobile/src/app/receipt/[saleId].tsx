import * as Print from "expo-print";
import { useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { Check, FileDown } from "lucide-react-native";
import { useState } from "react";
import { Linking, Platform, View } from "react-native";

import { AppText, BrandIcon, Button, Card, PaymentIcon, Screen } from "@/components";
import { customerPhoneOfSale, ensureReceipt, useReceipt } from "@/data/receipts";
import { paymentLine, receiptDate, receiptHtml, receiptLines, receiptText } from "@/domain/receipt";
import { useTranslation } from "@/i18n";
import { formatAmount, formatPhone } from "@/lib/format";
import { useTheme } from "@/theme";

/** Écran 19 · Reçu de vente : partage WhatsApp, SMS ou PDF (fonctionne sans internet). */
export default function ReceiptScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { saleId } = useLocalSearchParams<{ saleId: string }>();
  // Crée le reçu (numéro suivant de la boutique) à la première ouverture ; idempotent.
  useState(() => ensureReceipt(saleId));
  const m = useReceipt(saleId);
  if (!m) return <Screen title={t("receipt.title")} back>{null}</Screen>;

  const phone = customerPhoneOfSale(saleId);
  const text = receiptText(m);
  const whatsapp = () =>
    Linking.openURL(`https://wa.me/${phone ? phone.replace(/\D/g, "") : ""}?text=${encodeURIComponent(text)}`);
  const sms = () => Linking.openURL(`sms:${phone ?? ""}${Platform.OS === "ios" ? "&" : "?"}body=${encodeURIComponent(text)}`);
  const pdf = async () => {
    const { uri } = await Print.printToFileAsync({ html: receiptHtml(m) });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: t("receipt.share_hint") });
    }
  };

  const row = (label: string, value: number, strong = false, color: "text" | "primary" = "text") => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 }}>
      <AppText variant={strong ? "bodyLg" : "bodyMd"} style={strong ? { fontFamily: "Inter_700Bold" } : undefined}>{label}</AppText>
      <AppText variant={strong ? "bodyLg" : "bodyMd"} color={color} style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(value)}</AppText>
    </View>
  );

  return (
    <Screen
      title={t("receipt.title")}
      back
      speech={t("receipt.speech", { number: m.number, total: formatAmount(m.total) })}
      footer={
        <>
          <Button testID="receipt-whatsapp" leading={<BrandIcon brand="whatsapp" size={26} />} label={t("receipt.whatsapp")} onPress={() => void whatsapp()} />
          <Button testID="receipt-sms" variant="soft" leading={<BrandIcon brand="sms" size={26} />} label={t("receipt.sms")} onPress={() => void sms()} />
          <Button testID="receipt-pdf" variant="ghost" size="md" icon={FileDown} label={t("receipt.pdf")} onPress={() => void pdf()} />
        </>
      }
    >
      <Card testID="receipt-card" style={{ borderWidth: 1, borderColor: theme.colors.border }}>
        <AppText variant="h2" style={{ letterSpacing: 0.5 }}>{m.shopName.toUpperCase()}</AppText>
        {m.shopPlace ? <AppText variant="bodySm" color="textSecondary">{m.shopPlace}</AppText> : null}
        {m.shopPhone ? <AppText variant="bodySm" color="textSecondary">{formatPhone(m.shopPhone)}</AppText> : null}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{t("receipt.number", { number: m.number })}</AppText>
          <AppText variant="bodySm" color="textSecondary">{receiptDate(m.date)}</AppText>
        </View>
        {m.customerName ? <AppText variant="bodySm" color="textSecondary">{t("receipt.customer", { name: m.customerName })}</AppText> : null}
        <View style={{ height: 1, backgroundColor: theme.colors.border, marginVertical: 10 }} />
        {receiptLines(m).map((l, i) => (
          <View key={i} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyMd">{l.label}</AppText>
              <AppText variant="caption" color="textSecondary">{l.qty} × {formatAmount(l.unitPrice)}</AppText>
            </View>
            <AppText variant="bodyMd">{formatAmount(l.qty * l.unitPrice)}</AppText>
          </View>
        ))}
        <View style={{ height: 1, backgroundColor: theme.colors.border, marginVertical: 8 }} />
        {row(t("receipt.total"), m.total, true, "primary")}
        {row(t("receipt.paid"), m.paid)}
        {row(t("receipt.left"), m.remaining, false)}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6 }}>
          {!m.cancelled && (m.method === "wave" || m.method === "orange_money") ? (
            <PaymentIcon method={m.method} size={20} />
          ) : (
            <Check size={16} color={m.cancelled ? theme.colors.danger : theme.colors.primary} />
          )}
          <AppText variant="bodySm" color={m.cancelled ? "danger" : "primary"} style={{ fontFamily: "Inter_600SemiBold" }}>{paymentLine(m)}</AppText>
        </View>
        <AppText variant="bodySm" color="textSecondary" style={{ marginTop: 6 }}>{t("receipt.thanks")}</AppText>
      </Card>
    </Screen>
  );
}
