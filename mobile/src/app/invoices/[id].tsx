import * as Print from "expo-print";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { FileDown, FileText, MessageCircle, Pencil, Receipt, X } from "lucide-react-native";
import { useState } from "react";
import { Image, Linking, Platform, Share, StyleSheet, View } from "react-native";

import { AppText, Button, Card, EmptyState, ErrorText, InvoiceStatePill, PaymentPicker, Screen } from "@/components";
import { acceptInvoice, cancelInvoice, invoiceFromQuote, useInvoice, useInvoiceDoc } from "@/data/invoices";
import type { PaymentMethod } from "@/data/sales";
import { amountInWords, dayLabel, invoiceHtml, invoiceSubtotal, invoiceText, lineTotal } from "@/domain/invoices";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatPhone } from "@/lib/format";
import { useTheme } from "@/theme";

const METHODS = ["cash", "wave", "orange_money", "credit"] as const;
const waPhone = (phone: string) => phone.replace(/\D/g, "");

/** Un devis ou une facture : aperçu, PDF, WhatsApp, et « le client accepte ». */
export default function InvoiceScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const invoice = useInvoice(id);
  const doc = useInvoiceDoc(invoice);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!invoice || !doc) {
    return (
      <Screen title={t("invoices.title")} back>
        <EmptyState icon={FileText} title={t("invoices.not_found")} text="" />
      </Screen>
    );
  }

  const open = invoice.status === "open";
  const quote = invoice.kind === "quote";
  const title = t(quote ? "invoices.quote_number" : "invoices.invoice_number", { number: invoice.number });

  const pdf = async () => {
    haptic.tap();
    try {
      if (Platform.OS === "web") {
        await Print.printAsync({ html: invoiceHtml(doc) });
        return;
      }
      const { uri } = await Print.printToFileAsync({ html: invoiceHtml(doc) });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: title });
      }
    } catch {
      setError(t("common.error_generic"));
    }
  };

  const whatsapp = async () => {
    const text = invoiceText(doc);
    haptic.tap();
    try {
      await Linking.openURL(doc.customerPhone ? `https://wa.me/${waPhone(doc.customerPhone)}?text=${encodeURIComponent(text)}` : `whatsapp://send?text=${encodeURIComponent(text)}`);
    } catch {
      await Share.share({ message: text }).catch(() => undefined);
    }
  };

  const accept = () => {
    try {
      const saleId = acceptInvoice(invoice.id, method);
      haptic.success();
      router.replace({ pathname: "/receipt/[saleId]", params: { saleId } });
    } catch {
      haptic.error();
      setError(t("common.error_generic"));
    }
  };

  const toInvoice = () => {
    try {
      const newId = invoiceFromQuote(invoice.id);
      haptic.success();
      router.replace({ pathname: "/invoices/[id]", params: { id: newId } });
    } catch {
      haptic.error();
      setError(t("common.error_generic"));
    }
  };

  const subtotal = invoiceSubtotal(doc.lines);

  return (
    <Screen
      title={title}
      back
      speech={t("invoices.detail_speech", { total: formatAmount(doc.total) })}
      footer={
        open ? (
          <Button
            testID="invoice-accept"
            label={t(method === "credit" ? "invoices.accept_credit" : "invoices.accept_paid", { amount: formatAmount(doc.total) })}
            onPress={accept}
          />
        ) : invoice.saleId ? (
          <Button testID="invoice-receipt" variant="secondary" icon={Receipt} label={t("invoices.see_receipt")} onPress={() => router.push({ pathname: "/receipt/[saleId]", params: { saleId: invoice.saleId! } })} />
        ) : undefined
      }
    >
      {/* Aperçu du document, comme sur le PDF. */}
      <Card style={{ gap: 12 }} testID="invoice-preview">
        <View style={styles.row}>
          {doc.shopLogo ? <Image source={{ uri: doc.shopLogo }} style={styles.logo} accessibilityIgnoresInvertColors /> : null}
          <View style={{ flex: 1 }}>
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }} numberOfLines={1}>{doc.shopName}</AppText>
            {doc.shopIds ? <AppText variant="caption" color="textSecondary">{doc.shopIds}</AppText> : null}
          </View>
          <InvoiceStatePill state={doc.state} kind={invoice.kind} />
        </View>
        <View style={[styles.boxes]}>
          <View style={[styles.box, { backgroundColor: theme.colors.surfaceMuted }]}>
            <AppText variant="caption" color="textSecondary">{t("invoices.customer")}</AppText>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={2}>{doc.customerName}</AppText>
            {doc.customerPhone ? <AppText variant="caption" color="textSecondary">{formatPhone(doc.customerPhone)}</AppText> : null}
          </View>
          <View style={[styles.box, { backgroundColor: theme.colors.surfaceMuted }]}>
            <AppText variant="caption" color="textSecondary">{t("invoices.date")}</AppText>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{dayLabel(doc.issuedOn)}</AppText>
            {doc.dueOn ? (
              <AppText variant="caption" color={doc.state === "late" ? "danger" : "textSecondary"}>
                {t(quote ? "invoices.valid_until" : "invoices.due_before", { date: dayLabel(doc.dueOn) })}
              </AppText>
            ) : null}
          </View>
        </View>
        {doc.lines.map((l, i) => (
          <View key={i} style={styles.row}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{l.label}</AppText>
              <AppText variant="caption" color="textSecondary">{l.qty} × {formatAmount(l.unitPrice)}</AppText>
            </View>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{formatAmount(lineTotal(l))}</AppText>
          </View>
        ))}
        <View style={[styles.totals, { borderTopColor: theme.colors.border }]}>
          {doc.discount > 0 ? (
            <>
              <View style={styles.row}>
                <AppText variant="bodySm" color="textSecondary" style={{ flex: 1 }}>{t("invoices.subtotal_label")}</AppText>
                <AppText variant="bodySm" color="textSecondary">{formatAmount(subtotal)}</AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="bodySm" color="danger" style={{ flex: 1 }}>{t("invoices.discount")}</AppText>
                <AppText variant="bodySm" color="danger">−{formatAmount(doc.discount)}</AppText>
              </View>
            </>
          ) : null}
          <View style={styles.row}>
            <AppText variant="bodyLg" style={{ flex: 1, fontFamily: "Inter_700Bold" }}>{t("invoices.total")}</AppText>
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }} testID="invoice-total">{formatAmount(doc.total)}</AppText>
          </View>
          <AppText variant="caption" color="textSecondary">{t("invoices.in_words", { words: amountInWords(doc.total) })}</AppText>
        </View>
        {doc.note ? <AppText variant="bodySm" color="textSecondary">{doc.note}</AppText> : null}
      </Card>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Button testID="invoice-pdf" variant="secondary" size="md" icon={FileDown} label={t("invoices.pdf")} onPress={() => void pdf()} />
        </View>
        <View style={{ flex: 1 }}>
          <Button testID="invoice-whatsapp" variant="secondary" size="md" icon={MessageCircle} label={t("invoices.whatsapp")} onPress={() => void whatsapp()} />
        </View>
      </View>

      {open ? (
        <>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("invoices.accept_title")}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t(quote ? "invoices.accept_hint_quote" : "invoices.accept_hint_invoice")}</AppText>
          <PaymentPicker value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={setMethod} />
          {method === "credit" ? (
            <AppText variant="caption" color="textSecondary">
              {doc.dueOn ? t("invoices.credit_hint_due", { date: dayLabel(doc.dueOn) }) : t("invoices.credit_hint")}
            </AppText>
          ) : null}
          <ErrorText>{error}</ErrorText>
          {quote ? <Button testID="invoice-to-invoice" variant="soft" icon={FileText} label={t("invoices.to_invoice")} onPress={toInvoice} /> : null}
          <Button testID="invoice-edit" variant="ghost" icon={Pencil} label={t("invoices.edit")} onPress={() => router.push({ pathname: "/invoices/edit", params: { id: invoice.id } })} />
          {confirmCancel ? (
            <Button testID="invoice-cancel-confirm" variant="danger" icon={X} label={t(quote ? "invoices.cancel_quote_confirm" : "invoices.cancel_invoice_confirm")} onPress={() => cancelInvoice(invoice.id)} />
          ) : (
            <Button testID="invoice-cancel" variant="ghost" label={t(quote ? "invoices.cancel_quote" : "invoices.cancel_invoice")} onPress={() => setConfirmCancel(true)} />
          )}
        </>
      ) : (
        <ErrorText>{error}</ErrorText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  logo: { width: 44, height: 44, borderRadius: 22 },
  boxes: { flexDirection: "row", gap: 10 },
  box: { flex: 1, borderRadius: 14, padding: 10, gap: 2 },
  totals: { borderTopWidth: 1, paddingTop: 10, gap: 6 },
});
