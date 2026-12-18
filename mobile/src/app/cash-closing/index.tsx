import { router } from "expo-router";
import { History, Pencil, RefreshCw, Share2 } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, Share, StyleSheet, View } from "react-native";

import { AppText, Button, Card, closingStatusLabel, ClosingStatusCard, NumPad, PaymentIcon, Screen, Segmented, TextField } from "@/components";
import { dayStartIso, loadClosingDraft, recordClosing, useClosings, type ClosingDraft } from "@/data/cashClosing";
import { dateTime } from "@/domain/accounting";
import {
  billsTotal,
  closingResult,
  DENOMINATIONS,
  keptCash,
  todayClosing,
  type BillCounts,
  type ClosingRow,
  type Denomination,
} from "@/domain/cashClosing";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { appendDigits, formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Field = "counted" | "opening" | Denomination;
type Step = "count" | "result";

/**
 * Clôture de caisse : le soir, le commerçant compte l'argent liquide. L'écran montre ce qui
 * devrait être dans la caisse, il tape ce qu'il a compté (ou compte billet par billet), voit
 * l'écart, puis peut retirer de l'argent ; le reste est le fond de caisse de demain.
 */
export default function CashClosingScreen() {
  const shopId = useSession((s) => s.shop!.id);
  const closings = useClosings(shopId);
  const today = todayClosing(closings, dayStartIso());
  const [recounting, setRecounting] = useState<string | null>(null);
  const [counting, setCounting] = useState(false);

  if (today && !counting) {
    return (
      <ClosedView
        closing={today}
        onRecount={() => {
          setRecounting(today.id);
          setCounting(true);
        }}
      />
    );
  }
  return (
    <CountFlow
      key={recounting ?? "new"}
      shopId={shopId}
      recountId={recounting}
      onDone={() => {
        setCounting(false);
        setRecounting(null);
      }}
    />
  );
}

function CountFlow({ shopId, recountId, onDone }: { shopId: string; recountId: string | null; onDone: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const draft = useMemo<ClosingDraft>(() => loadClosingDraft(shopId, recountId), [shopId, recountId]);
  const [step, setStep] = useState<Step>("count");
  const [opening, setOpening] = useState(draft.opening);
  const [mode, setMode] = useState<"amount" | "bills">("amount");
  const [typed, setTyped] = useState<string>("");
  const [bills, setBills] = useState<BillCounts>({});
  const [active, setActive] = useState<Field>("counted");
  const [withdrawn, setWithdrawn] = useState(0);
  const [note, setNote] = useState("");

  const counted = mode === "bills" ? billsTotal(bills) : Number(typed || 0);
  const hasCount = mode === "bills" ? counted > 0 || Object.values(bills).some((n) => n !== undefined) : typed !== "";
  const { flows } = draft;
  const result = closingResult({ opening, cashIn: flows.cashIn, cashOut: flows.cashOut, counted });

  const type = (key: Parameters<typeof appendDigits>[1]) => {
    if (active === "opening") setOpening((v) => Number(appendDigits(v ? String(v) : "", key) || 0));
    else if (active === "counted") setTyped((v) => appendDigits(v, key));
    else setBills((b) => ({ ...b, [active]: Number(appendDigits(b[active] ? String(b[active]) : "", key, 5) || 0) }));
  };

  if (step === "result") {
    const tooMuch = withdrawn > counted;
    const save = () => {
      recordClosing({ shopId, draft, opening, counted, withdrawn, note: result.status === "exact" ? null : note });
      haptic.success();
      onDone();
    };
    return (
      <Screen
        title={t("closing.title")}
        back
        speech={t("closing.speech_result")}
        footer={<Button testID="closing-save" label={t("closing.save")} disabled={tooMuch} onPress={save} />}
      >
        <ClosingStatusCard status={result.status} difference={result.difference} counted={counted} expected={result.expected} />
        {result.status !== "exact" ? (
          <TextField
            testID="closing-note"
            label={t("closing.note")}
            placeholder={t("closing.note_placeholder")}
            value={note}
            onChangeText={setNote}
            maxLength={200}
          />
        ) : null}
        <WalletsCard flows={flows} />

        <Card style={{ gap: 10 }}>
          <View>
            <AppText variant="bodyMd" style={styles.semi}>{t("closing.withdraw")}</AppText>
            <AppText variant="bodySm" color="textSecondary">{t("closing.withdraw_hint")}</AppText>
          </View>
          <AppText testID="closing-withdrawn" variant="amountLg" color={tooMuch ? "danger" : "text"}>
            {formatAmount(withdrawn)}
          </AppText>
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <Button testID="withdraw-none" variant="secondary" size="md" label={t("closing.withdraw_none")} disabled={withdrawn === 0} onPress={() => setWithdrawn(0)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button testID="withdraw-all" variant="secondary" size="md" label={t("closing.withdraw_all")} disabled={withdrawn === counted} onPress={() => setWithdrawn(counted)} />
            </View>
          </View>
          {tooMuch ? (
            <AppText variant="bodySm" color="danger">{t("closing.too_much_withdrawn")}</AppText>
          ) : (
            <Line label={t("closing.kept")} value={formatAmount(counted - withdrawn)} strong testID="closing-kept" />
          )}
        </Card>
        <NumPad backLabel={t("common.back")} onKey={(k) => setWithdrawn((v) => Number(appendDigits(v ? String(v) : "", k) || 0))} />
      </Screen>
    );
  }

  return (
    <Screen
      title={t("closing.title")}
      back
      speech={t("closing.speech")}
      footer={<Button testID="closing-next" label={t("closing.see_result")} disabled={!hasCount} onPress={() => setStep("result")} />}
    >
      <Card style={{ gap: 6 }}>
        <AppText variant="caption" color="textSecondary">
          {draft.replaces
            ? t("closing.since_previous", { date: dateTime(draft.periodStart) })
            : draft.previous
              ? t("closing.since_previous", { date: dateTime(draft.previous.closedAt) })
              : t("closing.since_morning")}
        </AppText>
        <Pressable
          testID="closing-opening"
          accessibilityRole="button"
          accessibilityHint={t("closing.opening_hint")}
          onPress={() => setActive("opening")}
          style={[styles.openingRow, { borderColor: active === "opening" ? theme.colors.primary : "transparent", backgroundColor: theme.colors.surfaceMuted }]}
        >
          <AppText variant="bodyMd" style={{ flex: 1 }}>{t("closing.opening")}</AppText>
          <AppText variant="bodyMd" style={styles.bold}>{formatAmount(opening)}</AppText>
          <Pencil size={16} color={theme.colors.textSecondary} />
        </Pressable>
        <Line label={`+ ${t("closing.sales_in")}`} value={formatAmount(flows.salesIn)} />
        {flows.paymentsIn ? <Line label={`+ ${t("closing.payments_in")}`} value={formatAmount(flows.paymentsIn)} /> : null}
        <Line label={`− ${t("closing.business_out")}`} value={formatAmount(flows.businessOut)} />
        {flows.homeOut ? <Line label={`− ${t("closing.home_out")}`} value={formatAmount(flows.homeOut)} /> : null}
        <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
        <Line label={t("closing.expected")} value={formatAmount(result.expected)} strong testID="closing-expected" />
      </Card>

      <Pressable
        testID="closing-counted"
        accessibilityRole="button"
        onPress={() => setActive("counted")}
        style={[
          styles.countBox,
          { backgroundColor: theme.colors.surface, borderColor: active !== "opening" ? theme.colors.primary : theme.colors.surface, ...theme.shadow("sm") },
        ]}
      >
        <AppText variant="bodyMd" color="textSecondary">{t("closing.counted")}</AppText>
        <AppText testID="closing-counted-amount" variant="amountXl" color={hasCount ? "text" : "textSecondary"} numberOfLines={1} adjustsFontSizeToFit>
          {formatAmount(counted)}
        </AppText>
        <AppText variant="caption" color="textSecondary" align="center">{t("closing.counted_hint")}</AppText>
      </Pressable>

      <Segmented<"amount" | "bills">
        value={mode}
        onChange={(m) => {
          setMode(m);
          setActive(m === "bills" ? DENOMINATIONS[0] : "counted");
        }}
        options={[
          { value: "amount", label: t("closing.mode_amount") },
          { value: "bills", label: t("closing.mode_bills") },
        ]}
      />

      {mode === "bills" ? (
        <View style={[styles.billsTotal, { backgroundColor: theme.colors.primary }]}>
          <AppText variant="bodyMd" color="onPrimary" style={{ flex: 1 }}>{t("closing.counted")}</AppText>
          <AppText testID="bills-total" variant="bodyLg" color="onPrimary" style={styles.bold}>{formatAmount(counted)}</AppText>
        </View>
      ) : null}
      {mode === "bills" ? (
        <View style={styles.bills}>
          {DENOMINATIONS.map((d) => {
            const on = active === d;
            const n = bills[d] ?? 0;
            return (
              <Pressable
                key={d}
                testID={`bill-${d}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={t("closing.bill_row", { count: n, bill: formatAmount(d) })}
                onPress={() => setActive(d)}
                style={[styles.bill, { backgroundColor: theme.colors.surface, borderColor: on ? theme.colors.primary : theme.colors.surface }]}
              >
                <AppText variant="bodySm" style={styles.semi}>{formatAmount(d, false)}</AppText>
                <AppText variant="bodyMd" color={n ? "text" : "textSecondary"} style={styles.bold}>× {n}</AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <NumPad backLabel={t("common.back")} showTripleZero={active === "counted" || active === "opening"} onKey={type} />
    </Screen>
  );
}

/** La caisse est déjà comptée aujourd'hui : résultat, partage, recomptage, historique. */
function ClosedView({ closing, onRecount }: { closing: ClosingRow; onRecount: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const result = closingResult({ opening: closing.openingCash, cashIn: closing.cashIn, cashOut: closing.cashOut, counted: closing.countedCash });
  const statusText = closingStatusLabel(t, result.status, result.difference);
  const share = () =>
    void Share.share({
      message: t("closing.share_text", {
        date: dateTime(closing.closedAt),
        expected: formatAmount(closing.expectedCash),
        counted: formatAmount(closing.countedCash),
        status: statusText,
        withdrawn: formatAmount(closing.withdrawn),
        kept: formatAmount(keptCash(closing)),
      }),
    });
  return (
    <Screen
      title={t("closing.title")}
      back
      speech={`${t("closing.speech_done")} ${statusText}`}
      footer={<Button testID="closing-history" variant="secondary" icon={History} label={t("closing.history")} onPress={() => router.push("/cash-closing/history")} />}
    >
      <ClosingStatusCard status={result.status} difference={result.difference} counted={closing.countedCash} expected={closing.expectedCash} />
      <Card style={{ gap: 6 }}>
        <AppText variant="caption" color="textSecondary">
          {t("closing.closed_at", { time: dateTime(closing.closedAt) })}
        </AppText>
        <Line label={t("closing.opening")} value={formatAmount(closing.openingCash)} />
        <Line label={`+ ${t("closing.cash_in")}`} value={formatAmount(closing.cashIn)} />
        <Line label={`− ${t("closing.cash_out")}`} value={formatAmount(closing.cashOut)} />
        <Line label={t("closing.expected")} value={formatAmount(closing.expectedCash)} strong />
        <Line label={t("closing.counted")} value={formatAmount(closing.countedCash)} strong />
        <View style={[styles.divider, { backgroundColor: theme.colors.border }]} />
        <Line label={t("closing.withdraw")} value={formatAmount(closing.withdrawn)} />
        <Line label={t("closing.kept")} value={formatAmount(keptCash(closing))} strong testID="closed-kept" />
        {closing.note ? (
          <AppText variant="bodySm" color="textSecondary" style={{ marginTop: 4 }}>« {closing.note} »</AppText>
        ) : null}
      </Card>
      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button testID="closing-recount" variant="soft" size="md" icon={RefreshCw} label={t("closing.recount")} onPress={onRecount} />
        </View>
        <View style={{ flex: 1 }}>
          <Button testID="closing-share" variant="secondary" size="md" icon={Share2} label={t("closing.share")} onPress={share} />
        </View>
      </View>
    </Screen>
  );
}

function WalletsCard({ flows }: { flows: ClosingDraft["flows"] }) {
  const { t } = useTranslation();
  const lines = (["wave", "orange_money"] as const).filter((m) => flows.wallets[m].in || flows.wallets[m].out);
  if (!lines.length) return null;
  return (
    <Card style={{ gap: 8 }}>
      <AppText variant="bodyMd" style={styles.semi}>{t("closing.wallets")}</AppText>
      {lines.map((m) => (
        <View key={m} style={styles.walletRow}>
          <PaymentIcon method={m} size={28} />
          <AppText variant="bodyMd" style={{ flex: 1 }}>{t(`payment.${m}`)}</AppText>
          <AppText variant="bodySm" color="textSecondary">
            {t("closing.wallet_line", { in: formatAmount(flows.wallets[m].in), out: formatAmount(flows.wallets[m].out) })}
          </AppText>
        </View>
      ))}
      <AppText variant="caption" color="textSecondary">{t("closing.wallets_hint")}</AppText>
    </Card>
  );
}

function Line({ label, value, strong, testID }: { label: string; value: string; strong?: boolean; testID?: string }) {
  return (
    <View style={styles.line}>
      <AppText variant="bodyMd" color={strong ? "text" : "textSecondary"} style={[{ flex: 1 }, strong ? styles.semi : null]}>
        {label}
      </AppText>
      <AppText testID={testID} variant="bodyMd" style={strong ? styles.bold : styles.semi}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 },
  openingRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 2 },
  divider: { height: 1, marginVertical: 4 },
  countBox: { alignItems: "center", gap: 4, padding: 16, borderRadius: 20, borderWidth: 2 },
  billsTotal: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14 },
  bills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  bill: { width: "31.5%", flexGrow: 1, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 12, borderWidth: 2, gap: 2 },
  walletRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  actions: { flexDirection: "row", gap: 10 },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
});
