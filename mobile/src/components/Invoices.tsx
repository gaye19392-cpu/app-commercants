import { ChevronRight, FileText } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { dayLabel, invoiceState, type InvoiceState } from "@/domain/invoices";
import { todayIso } from "@/domain/debts";
import type { Invoice } from "@/data/invoices";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

const LOOK: Record<InvoiceState, { bg: keyof Colors; fg: keyof Colors }> = {
  open: { bg: "accentSoft", fg: "accentText" },
  expired: { bg: "surfaceMuted", fg: "textSecondary" },
  late: { bg: "dangerSoft", fg: "danger" },
  done: { bg: "primarySoft", fg: "primary" },
  cancelled: { bg: "surfaceMuted", fg: "textSecondary" },
};

export function InvoiceStatePill({ state, kind }: { state: InvoiceState; kind: Invoice["kind"] }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const look = LOOK[state];
  // Une facture acceptée est « payée ou à crédit » : on dit « Réglée » ; un devis, « Accepté ».
  const label = state === "done" ? t(kind === "quote" ? "invoices.state_accepted" : "invoices.state_settled") : t(`invoices.state_${state}`);
  return (
    <View style={[styles.pill, { backgroundColor: theme.colors[look.bg] }]} testID={`invoice-state-${state}`}>
      <AppText variant="caption" color={look.fg} style={{ fontFamily: "Inter_600SemiBold", fontSize: 11.5, lineHeight: 15 }}>
        {label}
      </AppText>
    </View>
  );
}

/** Devis ou facture de la liste : numéro, client, date, total, état. */
export function InvoiceCard({ invoice, onPress }: { invoice: Invoice; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const state = invoiceState(invoice, todayIso());
  return (
    <Tap
      testID={`invoice-${invoice.number}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: theme.colors.primarySoft }]}>
        <FileText size={20} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={styles.row}>
          <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_700Bold" }} numberOfLines={1}>
            {invoice.customerName}
          </AppText>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(invoice.total)}</AppText>
        </View>
        <View style={styles.row}>
          <AppText variant="caption" color="textSecondary" style={{ flex: 1 }} numberOfLines={1}>
            {invoice.number} · {dayLabel(invoice.issuedOn)}
            {invoice.dueOn && state === "open" ? ` · ${t(invoice.kind === "quote" ? "invoices.valid_until" : "invoices.due_before", { date: dayLabel(invoice.dueOn) })}` : ""}
          </AppText>
          <InvoiceStatePill state={state} kind={invoice.kind} />
        </View>
      </View>
      <ChevronRight size={16} color={theme.colors.textSecondary} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, flexDirection: "row", alignItems: "center", gap: 12 },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});
