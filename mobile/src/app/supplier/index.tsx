import { router } from "expo-router";
import { Plus, Truck } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, Card, EmptyState, Screen, SearchBar, SupplierRow, useCountUp } from "@/components";
import { useSupplierBook } from "@/data/suppliers";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Fournisseurs : ce que je dois au total, un fournisseur par ligne. */
export default function SuppliersScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const book = useSupplierBook(shopId);
  const shownTotal = useCountUp(book.totalOwed);
  const [search, setSearch] = useState("");
  const add = <Button testID="supplier-new" icon={Plus} label={t("suppliers.new")} onPress={() => router.push("/supplier/new")} />;

  if (book.lines.length === 0) {
    return (
      <Screen title={t("suppliers.title")} back speech={t("suppliers.empty_text")} footer={add}>
        <EmptyState icon={Truck} title={t("suppliers.empty_title")} text={t("suppliers.empty_text")} />
      </Screen>
    );
  }

  const q = search.trim().toLocaleLowerCase("fr");
  const shown = q ? book.lines.filter((l) => l.name.toLocaleLowerCase("fr").includes(q)) : book.lines;

  return (
    <Screen title={t("suppliers.title")} back speech={t("suppliers.speech", { total: formatAmount(book.totalOwed) })} footer={add}>
      <Card tone="primary" testID="suppliers-total">
        <AppText variant="bodyMd" color="onPrimary">{t("suppliers.total")}</AppText>
        <AppText variant="amountXl" color="onPrimary">{formatAmount(shownTotal)}</AppText>
        <AppText variant="caption" color="onPrimary">
          {book.owedCount > 0 ? t("suppliers.total_count", { count: book.owedCount }) : t("suppliers.nothing_owed")}
        </AppText>
      </Card>
      {book.lines.length > 4 ? (
        <SearchBar testID="suppliers-search" value={search} onChange={setSearch} placeholder={t("suppliers.search")} />
      ) : null}
      {shown.length === 0 ? (
        <View style={{ alignItems: "center", gap: 8, padding: 24 }}>
          <Truck size={32} color={theme.colors.textSecondary} />
          <AppText color="textSecondary">{t("suppliers.no_result")}</AppText>
        </View>
      ) : (
        shown.map((line) => (
          <SupplierRow
            key={line.id}
            testID={`supplier-row-${line.name}`}
            line={line}
            onPress={() => router.push({ pathname: "/supplier/[id]", params: { id: line.id } })}
          />
        ))
      )}
    </Screen>
  );
}
