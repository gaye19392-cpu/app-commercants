import { router, useFocusEffect } from "expo-router";
import { BellRing, ChevronRight, CircleCheckBig, Plus, Truck, Users } from "lucide-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { AppText, Button, Card, DebtRow, EmptyState, FilterPills, Screen, SearchBar, Tap, useCountUp } from "@/components";
import { refreshLateLocal } from "@/data/debts";
import { useDebtReminders } from "@/data/debtReminders";
import { useDebtBook } from "@/data/debtsQueries";
import { useSupplierBook } from "@/data/suppliers";
import type { DebtStatus } from "@/domain/debts";
import { useTranslation } from "@/i18n";
import { formatAmount, formatDay } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Filter = "all" | Exclude<DebtStatus, "open">;
const FILTERS: Filter[] = ["all", "late", "partial", "paid"];

/** Écran 14 · Dettes : total à recouvrer, filtres, un client par ligne. */
export default function DebtsScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const { customers, totals } = useDebtBook(shopId);
  // Rappels du jour : clients en retard pas relancés depuis 3 jours, ou bientôt à payer.
  const reminders = useDebtReminders(shopId);
  const toRemind = reminders.toRemind.length + reminders.soon.length;
  const shownTotal = useCountUp(totals.total);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const supplierBook = useSupplierBook(shopId);

  // À chaque ouverture : les échéances dépassées passent « en retard », même sans réseau.
  useFocusEffect(useCallback(() => refreshLateLocal(shopId), [shopId]));

  const unpaid = customers.filter((c) => c.status !== "paid");
  const q = search.trim().toLocaleLowerCase("fr");
  const byStatus = filter === "all" ? unpaid : customers.filter((c) => c.status === filter);
  // La recherche cherche dans tous les clients (même soldés), sinon dans le filtre choisi.
  const shown = q ? customers.filter((c) => c.name.toLocaleLowerCase("fr").includes(q)) : byStatus;
  const newCredit = (
    <Button testID="debts-new-credit" icon={Plus} label={t("debts.new_credit")} onPress={() => router.push("/debt/credit")} />
  );

  // Dans l'autre sens : ce que je dois, moi, à mes fournisseurs.
  const suppliersLink = (
    <Tap
      testID="debts-suppliers"
      accessibilityRole="button"
      accessibilityLabel={`${t("suppliers.debts_link")} ${formatAmount(supplierBook.totalOwed)}`}
      onPress={() => router.push("/supplier")}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 14,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.surface,
        opacity: pressed ? 0.85 : 1,
        ...theme.shadow("sm"),
      })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.accentSoft }}>
        <Truck size={20} color={theme.colors.text} />
      </View>
      <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>{t("suppliers.debts_link")}</AppText>
      {supplierBook.totalOwed > 0 ? (
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(supplierBook.totalOwed)}</AppText>
      ) : null}
      <ChevronRight size={18} color={theme.colors.textSecondary} />
    </Tap>
  );

  if (customers.length === 0) {
    return (
      <Screen title={t("debts.title")} speech={t("debts.empty_title")} footer={newCredit}>
        <EmptyState icon={CircleCheckBig} title={t("debts.empty_title")} text={t("debts.empty_text")} />
        {suppliersLink}
      </Screen>
    );
  }

  const bucket = (amount: number, label: string) => (
    <View style={{ flex: 1 }}>
      <AppText variant="bodyMd" color="onPrimary" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(amount)}</AppText>
      <AppText variant="caption" color="onPrimary">{label}</AppText>
    </View>
  );

  return (
    <Screen
      title={t("debts.title")}
      speech={t("debts.speech", { total: formatAmount(totals.total), late: formatAmount(totals.late) })}
      footer={newCredit}
    >
      <Card tone="primary" testID="debts-total">
        <AppText variant="bodyMd" color="onPrimary">{t("debts.total")}</AppText>
        <AppText variant="amountXl" color="onPrimary">{formatAmount(shownTotal)}</AppText>
        <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
          {bucket(totals.late, t("debts.late"))}
          {bucket(totals.thisWeek, t("debts.this_week"))}
          {bucket(totals.later, t("debts.later"))}
        </View>
      </Card>
      {toRemind > 0 ? (
        <Tap
          testID="debts-reminders"
          accessibilityRole="button"
          onPress={() => router.push("/reminders")}
          style={({ pressed }) => [
            { flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderRadius: theme.radius.lg, backgroundColor: theme.colors.dangerSoft, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <BellRing size={20} color={theme.colors.danger} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyMd" color="danger" style={{ fontFamily: "Inter_700Bold" }}>{t("reminders.debts_banner", { count: toRemind })}</AppText>
            <AppText variant="caption" color="danger">{t("reminders.debts_banner_hint")}</AppText>
          </View>
          <ChevronRight size={18} color={theme.colors.danger} />
        </Tap>
      ) : null}
      <SearchBar testID="debts-search" value={search} onChange={setSearch} placeholder={t("debts.search")} />
      <FilterPills<Filter>
        value={filter}
        onChange={setFilter}
        options={FILTERS.map((f) => ({
          value: f,
          label: t(`debts.filter_${f}`),
          count: f === "all" ? unpaid.length : customers.filter((c) => c.status === f).length,
        }))}
      />
      {shown.length === 0 ? (
        <View style={{ alignItems: "center", gap: 8, padding: 24 }}>
          <Users size={32} color={theme.colors.textSecondary} />
          <AppText color="textSecondary">{q ? t("debts.no_result") : t("debts.empty_filter")}</AppText>
        </View>
      ) : (
        shown.map((c) => (
          <DebtRow
            key={c.customerId}
            testID={`debt-row-${c.name}`}
            name={c.name}
            amount={c.remaining}
            initial={c.initial}
            status={c.status}
            dueLabel={c.nextDue ? t("debts.due", { date: formatDay(c.nextDue) }) : t("debts.no_due")}
            onPress={() => router.push({ pathname: "/customer/[id]", params: { id: c.customerId } })}
          />
        ))
      )}
      {suppliersLink}
    </Screen>
  );
}
