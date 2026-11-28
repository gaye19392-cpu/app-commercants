import { router, useFocusEffect } from "expo-router";
import { Plus, Users } from "lucide-react-native";
import { useCallback } from "react";

import { AppText, Button, EmptyState, ErrorText, GroupOrderCard, Screen } from "@/components";
import { useGroupOrders } from "@/data/groupOrders";
import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";

/** Module 9 · Achats groupés. */
export default function GroupOrdersScreen() {
  const { t } = useTranslation();
  const demo = useSession((s) => s.demo);
  const { orders, loading, error, refresh } = useGroupOrders();
  useFocusEffect(useCallback(() => void refresh(), [refresh]));
  const sorted = [...(orders ?? [])].sort((a, b) => Number(b.is_organizer || b.my_qty > 0) - Number(a.is_organizer || a.my_qty > 0));

  return (
    <Screen
      title={t("group.title")}
      back
      subtitle={null}
      speech={t("group.speech")}
      footer={<Button testID="group-new" icon={Plus} label={t("group.new")} onPress={() => router.push("/group-orders/new")} />}
    >
      <AppText color="textSecondary">{t("group.intro")}</AppText>
      {demo ? <AppText variant="caption" color="accentText">{t("group.example")}</AppText> : null}
      <ErrorText>{error ? t("group.need_internet") : null}</ErrorText>
      {orders && orders.length === 0 && !loading ? <EmptyState icon={Users} title={t("group.empty")} text={t("group.intro")} /> : null}
      {sorted.map((o) => (
        <GroupOrderCard key={o.id} o={o} onPress={() => router.push({ pathname: "/group-orders/[id]", params: { id: o.id } })} />
      ))}
    </Screen>
  );
}
