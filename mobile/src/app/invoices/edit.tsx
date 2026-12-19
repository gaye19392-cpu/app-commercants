import { router, useLocalSearchParams } from "expo-router";
import { Minus, PackagePlus, PenLine, Plus, UserRound, X } from "lucide-react-native";
import { useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AppText, Button, Card, ChipGroup, CustomerSheet, ErrorText, ProductVisual, Screen, SearchBar, Tap, TextField } from "@/components";
import { db } from "@/db/client";
import { customers } from "@/db/schema";
import { createInvoice, updateInvoice, useInvoice, type Invoice } from "@/data/invoices";
import { useStock } from "@/data/products";
import { addDays, todayIso } from "@/domain/debts";
import { DUE_CHOICES, invoiceSubtotal, MAX_LINES, parseItems, type DueChoice, type InvoiceKind, type InvoiceLine } from "@/domain/invoices";
import { linePrice } from "@/domain/promo";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatLocalPhone, isValidSenegalMobile } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";
import { eq } from "drizzle-orm";

const toInt = (v: string) => Number(v.replace(/\D/g, "").slice(0, 9) || 0);
const localDigits = (phone: string | null) => (phone ?? "").replace(/\D/g, "").slice(-9);
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Nouveau devis / nouvelle facture, ou modification d'un document en attente. */
export default function InvoiceEditScreen() {
  const { id, kind } = useLocalSearchParams<{ id?: string; kind?: InvoiceKind }>();
  const existing = useInvoice(id ?? "");
  if (id && !existing) return <Screen title="" back>{null}</Screen>;
  return <InvoiceForm key={existing?.id ?? "new"} invoice={existing} kind={existing?.kind ?? (kind === "invoice" ? "invoice" : "quote")} />;
}

type Line = InvoiceLine & { key: string };
let keySeq = 0;
const withKey = (l: InvoiceLine): Line => ({ ...l, key: `l${++keySeq}` });

function initialDue(invoice: Invoice | null, kind: InvoiceKind): DueChoice {
  if (!invoice) return kind === "quote" ? 30 : 15;
  if (!invoice.dueOn) return null;
  const days = daysBetween(invoice.issuedOn, invoice.dueOn);
  return (DUE_CHOICES as readonly DueChoice[]).includes(days as DueChoice) ? (days as DueChoice) : 30;
}

function InvoiceForm({ invoice, kind }: { invoice: Invoice | null; kind: InvoiceKind }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const [customerId, setCustomerId] = useState<string | null>(invoice?.customerId ?? null);
  const [name, setName] = useState(invoice?.customerName ?? "");
  const [phone, setPhone] = useState(localDigits(invoice?.customerPhone ?? null));
  const [lines, setLines] = useState<Line[]>(() => parseItems(invoice?.items).map(withKey));
  const [discount, setDiscount] = useState(invoice?.discount ? String(invoice.discount) : "");
  const [due, setDue] = useState<DueChoice>(() => initialDue(invoice, kind));
  const [note, setNote] = useState(invoice?.note ?? "");
  const [picker, setPicker] = useState<"customer" | "product" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const subtotal = invoiceSubtotal(lines);
  const total = Math.max(subtotal - toInt(discount), 0);
  const issuedOn = invoice?.issuedOn ?? todayIso();

  const patchLine = (key: string, patch: Partial<InvoiceLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const addLine = (l: InvoiceLine) => {
    setError(null);
    setLines((ls) => {
      // Même produit : on ajoute 1 à la ligne existante.
      const same = l.productId ? ls.find((x) => x.productId === l.productId) : undefined;
      if (same) return ls.map((x) => (x === same ? { ...x, qty: x.qty + 1 } : x));
      return ls.length >= MAX_LINES ? ls : [...ls, withKey(l)];
    });
  };

  const pickCustomer = (cid: string, cname: string) => {
    setCustomerId(cid);
    setName(cname);
    setPhone(localDigits(db.select({ phone: customers.phone }).from(customers).where(eq(customers.id, cid)).get()?.phone ?? null));
    setError(null);
  };

  const save = () => {
    if (phone && !isValidSenegalMobile(phone)) return setError(t("credit.phone_invalid"));
    const input = {
      shopId,
      kind,
      customerId,
      customerName: name,
      customerPhone: phone ? `+221${phone}` : null,
      lines: lines.map(({ key: _key, ...l }) => l),
      discount: toInt(discount),
      issuedOn,
      dueOn: due === null ? null : addDays(issuedOn, due),
      note,
    };
    try {
      const savedId = invoice ? (updateInvoice(invoice.id, input), invoice.id) : createInvoice(input);
      haptic.success();
      if (invoice) router.back();
      else router.replace({ pathname: "/invoices/[id]", params: { id: savedId } });
    } catch (e) {
      haptic.error();
      setError(t(`invoices.error_${(e as Error).message}`));
    }
  };

  const dueLabel = (d: DueChoice) =>
    d === null ? t("invoices.due_none") : t(kind === "quote" ? "invoices.due_quote" : "invoices.due_invoice", { count: d });

  return (
    <Screen
      title={invoice ? t("invoices.edit_title", { number: invoice.number }) : t(kind === "quote" ? "invoices.new_quote" : "invoices.new_invoice")}
      back
      speech={t("invoices.form_speech")}
      footer={
        <View style={{ gap: 6 }}>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <View style={[styles.footer, { backgroundColor: theme.colors.surface, ...theme.shadow("md") }]}>
            <View style={{ flex: 1, paddingLeft: 8 }}>
              <AppText variant="caption" color="textSecondary">{t("invoices.total")}</AppText>
              <AppText variant="bodyLg" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter_700Bold" }} testID="invoice-form-total">
                {formatAmount(total)}
              </AppText>
            </View>
            <View style={{ flex: 1.3 }}>
              <Button testID="invoice-save" label={t("invoices.save")} onPress={save} />
            </View>
          </View>
        </View>
      }
    >
      <Card style={{ gap: 12 }}>
        <View style={styles.row}>
          <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>{t("invoices.customer")}</AppText>
          <Button testID="invoice-pick-customer" variant="ghost" size="md" icon={UserRound} label={t("invoices.pick_customer")} onPress={() => setPicker("customer")} />
        </View>
        <TextField
          testID="invoice-customer"
          label={t("invoices.customer_name")}
          placeholder={t("invoices.customer_placeholder")}
          value={name}
          onChangeText={(v) => {
            setName(v);
            setCustomerId(null);
            setError(null);
          }}
          maxLength={80}
          autoCapitalize="words"
        />
        <TextField
          testID="invoice-phone"
          label={t("invoices.customer_phone")}
          secondary={t("invoices.optional")}
          value={formatLocalPhone(phone)}
          onChangeText={(v) => setPhone(v.replace(/\D/g, "").slice(0, 9))}
          keyboardType="phone-pad"
          placeholder="77 123 45 67"
        />
      </Card>

      <Card style={{ gap: 12 }} testID="invoice-lines">
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("invoices.lines")}</AppText>
        {lines.length === 0 ? <AppText variant="bodySm" color="textSecondary">{t("invoices.lines_empty")}</AppText> : null}
        {lines.map((l, i) => (
          <LineEditor
            key={l.key}
            index={i}
            line={l}
            onChange={(patch) => patchLine(l.key, patch)}
            onRemove={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
          />
        ))}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Button testID="invoice-add-product" variant="secondary" size="md" icon={PackagePlus} label={t("invoices.add_product")} onPress={() => setPicker("product")} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              testID="invoice-add-free"
              variant="ghost"
              size="md"
              icon={PenLine}
              label={t("invoices.add_free")}
              onPress={() => addLine({ productId: null, label: "", qty: 1, unitPrice: 0 })}
            />
          </View>
        </View>
      </Card>

      <Card style={{ gap: 12 }}>
        <TextField
          testID="invoice-discount"
          label={t("invoices.discount")}
          secondary={subtotal > 0 ? t("invoices.subtotal", { amount: formatAmount(subtotal) }) : t("invoices.optional")}
          value={discount ? formatAmount(toInt(discount), false) : ""}
          onChangeText={(v) => setDiscount(v.replace(/\D/g, "").slice(0, 9))}
          keyboardType="number-pad"
          placeholder="0"
        />
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t(kind === "quote" ? "invoices.validity" : "invoices.due")}</AppText>
        <ChipGroup<string>
          wrap
          value={String(due)}
          options={DUE_CHOICES.map((d) => ({ value: String(d), label: dueLabel(d) }))}
          onChange={(v) => setDue(v === "null" ? null : (Number(v) as DueChoice))}
        />
        <TextField
          testID="invoice-note"
          label={t("invoices.note")}
          secondary={t("invoices.optional")}
          placeholder={t(kind === "quote" ? "invoices.note_placeholder_quote" : "invoices.note_placeholder_invoice")}
          value={note}
          onChangeText={setNote}
          maxLength={300}
          multiline
        />
      </Card>

      {picker === "customer" ? <CustomerSheet shopId={shopId} hasCustomer={false} onPick={pickCustomer} onRemove={() => undefined} onClose={() => setPicker(null)} /> : null}
      {picker === "product" ? <ProductSheet shopId={shopId} onPick={addLine} onClose={() => setPicker(null)} /> : null}
    </Screen>
  );
}

function LineEditor({ line, index, onChange, onRemove }: { line: Line; index: number; onChange: (p: Partial<InvoiceLine>) => void; onRemove: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View style={[styles.line, { borderColor: theme.colors.border }]} testID={`invoice-line-${index}`}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          {line.productId ? (
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={2}>{line.label}</AppText>
          ) : (
            <TextField
              testID={`invoice-line-label-${index}`}
              label={t("invoices.line_label")}
              placeholder={t("invoices.line_placeholder")}
              value={line.label}
              onChangeText={(v) => onChange({ label: v })}
              maxLength={120}
            />
          )}
        </View>
        <Tap accessibilityRole="button" accessibilityLabel={t("invoices.remove_line")} onPress={onRemove} hitSlop={8} style={[styles.round, { backgroundColor: theme.colors.surfaceMuted }]}>
          <X size={16} color={theme.colors.textSecondary} />
        </Tap>
      </View>
      <View style={styles.row}>
        <View style={[styles.stepper, { backgroundColor: theme.colors.surfaceMuted }]}>
          <Tap accessibilityRole="button" accessibilityLabel={t("restock.less")} disabled={line.qty <= 1} onPress={() => onChange({ qty: line.qty - 1 })} style={[styles.round, { backgroundColor: theme.colors.surface, opacity: line.qty <= 1 ? 0.4 : 1 }]}>
            <Minus size={16} color={theme.colors.text} />
          </Tap>
          <AppText variant="bodyMd" align="center" style={{ minWidth: 28, fontFamily: "Inter_700Bold" }} testID={`invoice-line-qty-${index}`}>{line.qty}</AppText>
          <Tap accessibilityRole="button" accessibilityLabel={t("restock.more")} onPress={() => onChange({ qty: line.qty + 1 })} style={[styles.round, { backgroundColor: theme.colors.surface }]}>
            <Plus size={16} color={theme.colors.text} />
          </Tap>
        </View>
        <View style={{ flex: 1 }}>
          <TextField
            testID={`invoice-line-price-${index}`}
            label={t("invoices.unit_price")}
            value={line.unitPrice ? formatAmount(line.unitPrice, false) : ""}
            onChangeText={(v) => onChange({ unitPrice: toInt(v) })}
            keyboardType="number-pad"
            placeholder="0"
          />
        </View>
      </View>
      <AppText variant="bodySm" color="textSecondary" align="right">
        {t("invoices.line_total", { amount: formatAmount(line.qty * line.unitPrice) })}
      </AppText>
    </View>
  );
}

/** Choix d'un produit du stock (prix du jour : promotion comprise). */
function ProductSheet({ shopId, onPick, onClose }: { shopId: string; onPick: (l: InvoiceLine) => void; onClose: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const list = useStock(shopId, search);
  const today = todayIso();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t("invoices.add_product")} />
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <SafeAreaView edges={["bottom"]} style={[styles.sheet, { backgroundColor: theme.colors.background, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl }]}>
          <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
          <AppText variant="h2">{t("invoices.add_product")}</AppText>
          <SearchBar testID="invoice-product-search" value={search} onChange={setSearch} placeholder={t("stock.search")} />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 4, paddingVertical: 8 }}>
            {list.length === 0 ? <AppText variant="bodySm" color="textSecondary">{t("invoices.no_product")}</AppText> : null}
            {list.map((p) => {
              const price = linePrice(p, 1, false, today).unitPrice;
              return (
                <Tap
                  key={p.id}
                  testID={`invoice-product-${p.id}`}
                  accessibilityRole="button"
                  onPress={() => {
                    onPick({ productId: p.id, label: p.name, qty: 1, unitPrice: price });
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
  footer: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: 999, padding: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  line: { borderWidth: 1, borderRadius: 16, padding: 12, gap: 10 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 22, padding: 3, alignSelf: "flex-end", marginBottom: 2 },
  round: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16, gap: 8, maxHeight: 620 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 4 },
  productRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 14 },
});
