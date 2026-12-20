/** Plafond de crédit par client : alerte à la vente à crédit et réglage sur la fiche client. */
import { ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { setCustomerCreditLimit } from "@/data/debts";
import { LIMIT_CHOICES, suggestedLimit, type CustomerCredit, type CustomerCreditCheck } from "@/domain/customerCredit";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { Card } from "./Card";
import { ProgressBar } from "./Debts";
import { TextField } from "./Field";
import { ListRow } from "./Misc";
import { ChipGroup } from "./Sales";
import { Tap } from "./Tap";

const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/**
 * Alerte affichée pendant une vente à crédit : retard de paiement, ou plafond dépassé
 * (le patron ou le gérant confirme ; le vendeur ne peut pas).
 */
export function CustomerCreditNotice({ name, credit, check, confirmed, onConfirm }: {
  name: string;
  credit: CustomerCredit;
  check: CustomerCreditCheck;
  confirmed: boolean;
  onConfirm: (v: boolean) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const who = first(name);
  const late = credit.daysLate > 0 ? t("limit.late", { name: who, count: credit.daysLate, amount: formatAmount(credit.owed) }) : null;

  if (check.status === "over" || check.status === "block") {
    return (
      <View testID={`customer-limit-${check.status}`} style={{ gap: 10, padding: 14, borderRadius: theme.radius.lg, backgroundColor: theme.colors.dangerSoft }}>
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <ShieldAlert size={20} color={theme.colors.danger} />
          <AppText variant="bodyMd" color="danger" style={{ flex: 1, fontFamily: "Inter_700Bold" }}>
            {t("limit.over_title", { amount: formatAmount(check.over) })}
          </AppText>
        </View>
        <AppText variant="bodySm" color="danger">
          {t("limit.over_text", { name: who, owed: formatAmount(credit.owed), after: formatAmount(check.after), limit: formatAmount(credit.limit ?? 0) })}
        </AppText>
        {late ? <AppText variant="bodySm" color="danger">{late}</AppText> : null}
        {check.status === "block" ? (
          <AppText variant="bodySm" color="danger" style={{ fontFamily: "Inter_600SemiBold" }}>{t("limit.blocked")}</AppText>
        ) : (
          <ListRow testID="customer-limit-confirm" label={t("limit.confirm")} toggle={{ value: confirmed, onChange: onConfirm }} />
        )}
      </View>
    );
  }
  if (check.status === "late") {
    return (
      <View testID="customer-limit-late" style={{ flexDirection: "row", gap: 10, padding: 14, borderRadius: theme.radius.lg, backgroundColor: theme.colors.dangerSoft }}>
        <TriangleAlert size={18} color={theme.colors.danger} />
        <AppText variant="bodySm" color="danger" style={{ flex: 1 }}>{late}</AppText>
      </View>
    );
  }
  if (check.room !== null) {
    return (
      <AppText testID="customer-limit-room" variant="caption" color="textSecondary">
        {t("limit.room", { name: who, amount: formatAmount(check.room), limit: formatAmount(credit.limit ?? 0) })}
      </AppText>
    );
  }
  return null;
}

type Choice = "none" | `${(typeof LIMIT_CHOICES)[number]}` | "other";

/** Carte « Plafond de crédit » de la fiche client. Modifiable par le patron et le gérant. */
export function CustomerLimitCard({ customerId, name, credit, canEdit }: { customerId: string; name: string; credit: CustomerCredit; canEdit: boolean }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState<Choice>("none");
  const [digits, setDigits] = useState("");
  const { limit, owed } = credit;
  const over = limit !== null && owed > limit;
  const suggestion = suggestedLimit(credit.biggestPaid);

  const open = () => {
    const preset = LIMIT_CHOICES.find((v) => v === limit);
    setChoice(limit === null ? "none" : preset ? (String(preset) as Choice) : "other");
    setDigits(limit !== null && !preset ? String(limit) : "");
    setEditing(true);
  };
  const picked = choice === "none" ? null : choice === "other" ? Number(digits || 0) || null : Number(choice);
  const save = (value: number | null) => {
    setCustomerCreditLimit(customerId, value);
    haptic.success();
    setEditing(false);
  };

  return (
    <Card testID="customer-limit" style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: over ? theme.colors.dangerSoft : theme.colors.primarySoft }}>
          {over ? <ShieldAlert size={18} color={theme.colors.danger} /> : <ShieldCheck size={18} color={theme.colors.primary} />}
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("limit.title")}</AppText>
          <AppText variant="caption" color="textSecondary">{limit === null ? t("limit.none_hint") : canEdit ? t("limit.hint") : t("limit.set_by_owner")}</AppText>
        </View>
        <AppText testID="customer-limit-value" variant="bodyLg" color={over ? "danger" : "text"} style={{ fontFamily: "Inter_700Bold" }}>
          {limit === null ? t("limit.none") : formatAmount(limit)}
        </AppText>
      </View>

      {limit !== null ? (
        <View style={{ gap: 6 }}>
          <ProgressBar value={limit > 0 ? owed / limit : 1} color={over ? "danger" : "primary"} />
          <AppText variant="caption" color={over ? "danger" : "textSecondary"}>
            {over
              ? t("limit.card_over", { owed: formatAmount(owed), amount: formatAmount(owed - limit) })
              : t("limit.card_room", { owed: formatAmount(owed), amount: formatAmount(limit - owed) })}
          </AppText>
        </View>
      ) : null}

      {canEdit && !editing ? (
        <Button testID="customer-limit-edit" variant="ghost" size="md" label={limit === null ? t("limit.set") : t("limit.change")} onPress={open} />
      ) : null}

      {editing ? (
        <View style={{ gap: 10, padding: 12, borderRadius: theme.radius.md, backgroundColor: theme.colors.surfaceMuted }}>
          <ChipGroup<Choice>
            wrap
            value={choice}
            onChange={setChoice}
            options={[
              { value: "none", label: t("limit.none") },
              ...LIMIT_CHOICES.map((v) => ({ value: String(v) as Choice, label: formatAmount(v) })),
              { value: "other", label: t("limit.other") },
            ]}
          />
          {choice === "other" ? (
            <TextField
              testID="customer-limit-amount"
              label={t("limit.amount")}
              value={digits}
              onChangeText={(v) => setDigits(v.replace(/\D/g, "").slice(0, 9))}
              keyboardType="number-pad"
              placeholder="30000"
            />
          ) : null}
          {suggestion ? (
            <Tap
              testID="customer-limit-suggest"
              accessibilityRole="button"
              onPress={() => save(suggestion)}
              style={({ pressed }) => ({ padding: 12, borderRadius: theme.radius.md, backgroundColor: theme.colors.primarySoft, opacity: pressed ? 0.85 : 1 })}
            >
              <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{t("limit.suggest", { amount: formatAmount(suggestion) })}</AppText>
              <AppText variant="caption" color="primary">{t("limit.suggest_why", { name: first(name), amount: formatAmount(credit.biggestPaid) })}</AppText>
            </Tap>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Button variant="ghost" size="md" label={t("common.cancel")} onPress={() => setEditing(false)} />
            </View>
            <View style={{ flex: 1 }}>
              <Button testID="customer-limit-save" size="md" label={t("common.save")} disabled={choice === "other" && !picked} onPress={() => save(picked)} />
            </View>
          </View>
        </View>
      ) : null}
    </Card>
  );
}
