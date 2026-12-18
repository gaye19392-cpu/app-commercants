import { router, useFocusEffect } from "expo-router";
import { CircleCheckBig, Plus, Users } from "lucide-react-native";
import { useCallback, useState } from "react";
import { View } from "react-native";

import { AppText, Button, Card, DebtRow, EmptyState, FilterPills, Screen, SearchBar, useCountUp } from "@/components";
import { refreshLateLocal } from "@/data/debts";
import { useDebtBook } from "@/data/debtsQueries";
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
  const shownTotal = useCountUp(totals.total);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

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

  if (customers.length === 0) {
    return (
      <Screen title={t("debts.title")} speech={t("debts.empty_title")} footer={newCredit}>
        <EmptyState icon={CircleCheckBig} title={t("debts.empty_title")} text={t("debts.empty_text")} />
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
    </Screen>
  );
}
