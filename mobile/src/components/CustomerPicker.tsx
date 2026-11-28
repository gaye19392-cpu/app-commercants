import { UserPlus } from "lucide-react-native";
import { useState } from "react";
import { TextInput, View } from "react-native";

import { useCustomerSearch } from "@/data/debtsQueries";
import { useTranslation } from "@/i18n";
import { formatAmount, formatPhone } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { DebtRow } from "./Debts";

/** Choix d'un client (recherche par nom). `remainingOf` affiche ce qu'il doit déjà. */
export function CustomerPicker({ shopId, onPick, onNew, remainingOf, onlyDebtors }: {
  shopId: string;
  onPick: (id: string, name: string) => void;
  onNew?: () => void;
  remainingOf: (id: string) => number;
  onlyDebtors?: boolean;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const found = useCustomerSearch(shopId, search).filter((c) => !onlyDebtors || remainingOf(c.id) > 0);
  return (
    <View style={{ gap: 12 }}>
      <TextInput
        testID="customer-search"
        accessibilityLabel={t("credit.search")}
        placeholder={`⌕  ${t("credit.search")}`}
        placeholderTextColor={theme.colors.textSecondary}
        value={search}
        onChangeText={setSearch}
        style={[theme.type.bodyMd, { minHeight: 48, borderWidth: 1, paddingHorizontal: 14, color: theme.colors.text, backgroundColor: theme.colors.surface, borderColor: theme.colors.border, borderRadius: theme.radius.md }]}
      />
      {onNew ? <Button testID="customer-new" variant="secondary" size="md" icon={UserPlus} label={t("credit.new_customer")} onPress={onNew} /> : null}
      {found.map((c) => {
        const owed = remainingOf(c.id);
        return (
          <DebtRow
            key={c.id}
            testID={`pick-${c.name}`}
            name={c.name}
            amount={owed}
            status={owed > 0 ? "open" : "paid"}
            dueLabel={c.phone ? formatPhone(c.phone) : ""}
            onPress={() => onPick(c.id, c.name)}
          />
        );
      })}
      {onlyDebtors && found.length === 0 ? (
        <AppText color="textSecondary" align="center">{t("payment_screen.no_debtors")}</AppText>
      ) : null}
      {!onlyDebtors && found.length > 0 ? (
        <AppText variant="caption" color="textSecondary">{t("customer.remaining")} : {formatAmount(found.reduce((s, c) => s + remainingOf(c.id), 0))}</AppText>
      ) : null}
    </View>
  );
}
