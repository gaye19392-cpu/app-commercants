import * as Print from "expo-print";
import { useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import { Check, FileDown, Gift, X } from "lucide-react-native";
import { useState } from "react";
import { Image, Linking, Platform, StyleSheet, View } from "react-native";

import { AppText, BrandIcon, Button, PaymentIcon, Screen } from "@/components";
import { customerPhoneOfSale, ensureReceipt, useReceipt } from "@/data/receipts";
import { paymentLine, receiptDate, receiptHtml, receiptLines, receiptSavings, receiptSubtotal, receiptText } from "@/domain/receipt";
import { useTranslation } from "@/i18n";
import { formatAmount, formatPhone } from "@/lib/format";
import { useTheme } from "@/theme";

/** Écran 19 · Reçu de vente en forme de ticket : partage WhatsApp, SMS ou PDF (fonctionne sans internet). */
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

  const status = m.cancelled ? "cancelled" : m.remaining > 0 ? "credit" : "paid";
  const lines = receiptLines(m);
  const contact = [m.shopPlace, m.shopPhone ? formatPhone(m.shopPhone) : null].filter(Boolean).join(" · ");

  return (
    <Screen
      title={t("receipt.title")}
      back
      speech={t("receipt.speech", { number: m.number, total: formatAmount(m.total) })}
      footer={
        <>
          <Button testID="receipt-whatsapp" leading={<BrandIcon brand="whatsapp" size={26} />} label={t("receipt.whatsapp")} onPress={() => void whatsapp()} />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button testID="receipt-sms" variant="secondary" size="md" leading={<BrandIcon brand="sms" size={22} />} label={t("receipt.sms_short")} onPress={() => void sms()} />
            </View>
            <View style={{ flex: 1 }}>
              <Button testID="receipt-pdf" variant="secondary" size="md" icon={FileDown} label={t("receipt.pdf_short")} onPress={() => void pdf()} />
            </View>
          </View>
        </>
      }
    >
      {/* Le reçu en forme de ticket : encoches, pointillés et bord dentelé, comme un ticket de caisse. */}
      <View testID="receipt-card" style={[styles.ticket, { backgroundColor: theme.colors.surface, ...theme.shadow("md") }]}>
        <View style={styles.head}>
          {m.shopLogo ? (
            <Image source={{ uri: m.shopLogo }} style={styles.logo} accessibilityIgnoresInvertColors />
          ) : (
            <View style={[styles.badge, { backgroundColor: status === "cancelled" ? theme.colors.dangerSoft : theme.colors.primarySoft }]}>
              <View style={[styles.badgeInner, { backgroundColor: status === "cancelled" ? theme.colors.danger : theme.colors.primary }]}>
                {status === "cancelled" ? <X size={26} color="#FFFFFF" strokeWidth={3} /> : <Check size={26} color="#FFFFFF" strokeWidth={3} />}
              </View>
            </View>
          )}
          <AppText variant="h2" align="center" style={{ letterSpacing: 0.4 }}>{m.shopName.toUpperCase()}</AppText>
          {m.shopAddress ? <AppText variant="caption" color="textSecondary" align="center">{m.shopAddress}</AppText> : null}
          {contact ? <AppText variant="caption" color="textSecondary" align="center">{contact}</AppText> : null}
          {m.shopIds ? <AppText variant="caption" color="textSecondary" align="center">{m.shopIds}</AppText> : null}
          <AppText
            variant="amountXl"
            align="center"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ marginTop: 10, textDecorationLine: m.cancelled ? "line-through" : "none" }}
          >
            {formatAmount(m.total)}
          </AppText>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: status === "cancelled" ? theme.colors.dangerSoft : status === "credit" ? theme.colors.ink : theme.colors.primarySoft },
            ]}
          >
            <AppText
              variant="bodySm"
              color={status === "cancelled" ? "danger" : status === "credit" ? "onInk" : "primary"}
              style={{ fontFamily: "Inter_700Bold" }}
            >
              {paymentLine(m)}
            </AppText>
          </View>
        </View>

        <Perforation />

        <View style={styles.section}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Info label={t("receipt.number_label")} value={m.number} />
            <Info label={t("receipt.date_label")} value={receiptDate(m.date)} right />
          </View>
          {m.customerName ? <Info label={t("receipt.customer_label")} value={m.customerName} /> : null}
          <AppText variant="caption" color="textSecondary" style={styles.label}>{t("receipt.items")}</AppText>
          {lines.map((l, i) => (
            <View key={i} style={{ flexDirection: "row", gap: 12 }}>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{l.label}</AppText>
                {l.originalPrice != null && l.originalPrice > l.unitPrice ? (
                  <AppText variant="caption" color="textSecondary">
                    {l.qty} × <AppText variant="caption" color="textSecondary" style={{ textDecorationLine: "line-through" }}>{formatAmount(l.originalPrice)}</AppText>{" "}
                    <AppText variant="caption" color="danger" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(l.unitPrice)}</AppText>
                  </AppText>
                ) : (
                  <AppText variant="caption" color="textSecondary">{l.qty} × {formatAmount(l.unitPrice)}</AppText>
                )}
              </View>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{formatAmount(l.qty * l.unitPrice)}</AppText>
            </View>
          ))}
        </View>

        <Perforation />

        <View style={[styles.section, { paddingBottom: 28 }]}>
          {(m.discount ?? 0) > 0 ? (
            <View testID="receipt-discount" style={{ gap: 6 }}>
              <Amount label={t("receipt.subtotal")} value={receiptSubtotal(m)} />
              <Amount label={t(m.loyaltyReward ? "receipt.discount_loyalty" : "receipt.discount")} value={-(m.discount ?? 0)} danger />
            </View>
          ) : null}
          <Amount label={t("receipt.total")} value={m.total} strong />
          {receiptSavings(m) > 0 && !m.cancelled ? (
            <AppText testID="receipt-savings" variant="bodySm" color="danger" align="center" style={{ fontFamily: "Inter_700Bold" }}>
              {t("receipt.savings", { amount: formatAmount(receiptSavings(m)) })}
            </AppText>
          ) : null}
          {m.remaining > 0 ? (
            <>
              <Amount label={t("receipt.paid")} value={m.paid} />
              <Amount label={t("receipt.left")} value={m.remaining} strong />
            </>
          ) : null}
          {m.method === "mixed" ? (
            <View testID="receipt-parts" style={[styles.methodBox, styles.partsBox, { backgroundColor: theme.colors.surfaceMuted }]}>
              <AppText variant="caption" color="textSecondary">{t("receipt.paid_with")}</AppText>
              {(m.parts ?? []).map((p) => (
                <View key={p.method} style={styles.partRow}>
                  <PaymentIcon method={p.method} size={28} />
                  <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
                    {p.method === "credit" ? t("receipt.credit_label") : t(`payment.${p.method}`)}
                  </AppText>
                  <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(p.amount)}</AppText>
                </View>
              ))}
            </View>
          ) : (
            <View style={[styles.methodBox, { backgroundColor: theme.colors.surfaceMuted }]}>
              <PaymentIcon method={m.method} size={34} />
              <View style={{ flex: 1 }}>
                <AppText variant="caption" color="textSecondary">{t("receipt.paid_with")}</AppText>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
                  {m.method === "credit" ? t("receipt.credit_label") : t(`payment.${m.method}`)}
                </AppText>
              </View>
            </View>
          )}
          {m.loyalty && !m.cancelled ? (
            <View testID="receipt-loyalty" style={[styles.loyalty, { backgroundColor: theme.colors.dangerSoft, borderRadius: theme.radius.md }]}>
              <Gift size={18} color={theme.colors.danger} />
              <AppText variant="bodySm" color="danger" style={{ flex: 1, fontFamily: "Inter_700Bold" }}>
                {m.loyalty.rewards > 0
                  ? t("receipt.loyalty_ready", { stamps: m.loyalty.stamps, every: m.loyalty.every, reward: formatAmount(m.loyalty.reward) })
                  : t("receipt.loyalty", { stamps: m.loyalty.stamps, every: m.loyalty.every })}
              </AppText>
            </View>
          ) : null}
          <AppText variant="bodySm" color="textSecondary" align="center" style={{ marginTop: 4 }}>{t("receipt.thanks")}</AppText>
        </View>

        <Scallops />
      </View>
    </Screen>
  );
}

/** Ligne de découpe : encoches rondes sur les bords et pointillés au milieu. */
function Perforation() {
  const theme = useTheme();
  return (
    <View style={styles.perforation} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={[styles.notch, { left: -12, backgroundColor: theme.colors.background }]} />
      <View style={styles.dashes}>
        {Array.from({ length: 22 }, (_, i) => (
          <View key={i} style={[styles.dash, { backgroundColor: theme.colors.border }]} />
        ))}
      </View>
      <View style={[styles.notch, { right: -12, backgroundColor: theme.colors.background }]} />
    </View>
  );
}

/** Bord du bas dentelé, comme un ticket détaché. */
function Scallops() {
  const theme = useTheme();
  return (
    <View style={styles.scallops} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: 14 }, (_, i) => (
        <View key={i} style={[styles.scallop, { backgroundColor: theme.colors.background }]} />
      ))}
    </View>
  );
}

function Info({ label, value, right }: { label: string; value: string; right?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: right ? "flex-end" : "flex-start" }}>
      <AppText variant="caption" color="textSecondary" style={styles.label}>{label}</AppText>
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{value}</AppText>
    </View>
  );
}

function Amount({ label, value, strong, danger }: { label: string; value: number; strong?: boolean; danger?: boolean }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
      <AppText variant={strong ? "bodyLg" : "bodyMd"} color={danger ? "danger" : strong ? "text" : "textSecondary"} style={strong ? { fontFamily: "Inter_700Bold" } : undefined}>
        {label}
      </AppText>
      <AppText variant={strong ? "bodyLg" : "bodyMd"} color={danger ? "danger" : "text"} style={{ fontFamily: "Inter_700Bold" }}>
        {value < 0 ? `−${formatAmount(-value)}` : formatAmount(value)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  ticket: { borderRadius: 24, marginBottom: 16 },
  head: { alignItems: "center", paddingHorizontal: 20, paddingTop: 24, paddingBottom: 18, gap: 2 },
  logo: { width: 64, height: 64, borderRadius: 32, marginBottom: 10 },
  badge: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  badgeInner: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  statusPill: { marginTop: 8, paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  perforation: { height: 24, justifyContent: "center" },
  notch: { position: "absolute", width: 24, height: 24, borderRadius: 12, top: 0 },
  dashes: { flexDirection: "row", justifyContent: "space-between", marginHorizontal: 20 },
  dash: { width: 8, height: 2, borderRadius: 1 },
  section: { paddingHorizontal: 20, paddingVertical: 16, gap: 12 },
  label: { textTransform: "uppercase", letterSpacing: 0.6, marginBottom: 2 },
  methodBox: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, borderRadius: 16, marginTop: 4 },
  loyalty: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, marginTop: 4 },
  partsBox: { flexDirection: "column", alignItems: "stretch", gap: 8 },
  partRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  scallops: { position: "absolute", left: 10, right: 10, bottom: -10, flexDirection: "row", justifyContent: "space-between" },
  scallop: { width: 20, height: 20, borderRadius: 10 },
});
