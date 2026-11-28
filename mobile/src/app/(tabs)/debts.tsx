import { CircleCheckBig, Hammer } from "lucide-react-native";

import { EmptyState, Screen } from "@/components";
import { useDebtsSummary } from "@/data/home";
import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";

/** Onglet Dettes : état vide de la maquette 14. La liste complète arrive en Phase 4. */
export default function DebtsTab() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop)!;
  const debts = useDebtsSummary(shop.id);
  return (
    <Screen title={t("tabs.debts")} speech={t("home.no_debts")}>
      <EmptyState
        icon={debts.top.length === 0 ? CircleCheckBig : Hammer}
        title={debts.top.length === 0 ? t("home.no_debts") : t("comingSoon.title")}
        text={t("comingSoon.text")}
      />
    </Screen>
  );
}
