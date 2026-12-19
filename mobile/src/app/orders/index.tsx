import { router, useFocusEffect } from "expo-router";
import { ShoppingBag, Store } from "lucide-react-native";
import { useCallback, useState } from "react";

import { AppText, Button, EmptyState, ErrorText, OrderCard, Screen, Segmented } from "@/components";
import { useShopOrders } from "@/data/shopOrders";
import { useTranslation } from "@/i18n";
import { useRole } from "@/store/role";
import { useSession } from "@/store/session";

type Tab = "open" | "done";

/** Commandes en ligne : celles à préparer, puis les terminées. */
export default function OrdersScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const owner = useRole() === "owner";
  const [tab, setTab] = useState<Tab>("open");
  const { open, done, loading, error, refresh } = useShopOrders();
  useFocusEffect(useCallback(() => void refresh(true), [refresh]));
  const list = (tab === "open" ? open : done) ?? [];
  const closed = !shop.acceptsOrders || !shop.isPublic;

  return (
    <Screen title={t("orders.title")} back subtitle={null} speech={t("orders.speech")}>
      {closed ? (
        <EmptyState
          icon={Store}
          title={t("orders.off_title")}
          text={t(owner ? "orders.off_text" : "orders.off_text_staff")}
          action={owner ? <Button testID="orders-enable" variant="secondary" label={t("orders.enable")} onPress={() => router.push("/online-shop")} /> : undefined}
        />
      ) : null}
      {!closed || (open ?? []).length > 0 ? (
        <>
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: "open", label: t("orders.tab_open", { count: (open ?? []).length }) },
              { value: "done", label: t("orders.tab_done") },
            ]}
          />
          <ErrorText>{error ? t("orders.need_internet") : null}</ErrorText>
          {list.length === 0 && !loading && (tab === "done" ? done : open) ? (
            <EmptyState icon={ShoppingBag} title={t(tab === "open" ? "orders.empty" : "orders.empty_done")} text={t("orders.empty_text")} />
          ) : null}
          {list.map((o) => (
            <OrderCard key={o.id} order={o} onPress={() => router.push({ pathname: "/orders/[id]", params: { id: o.id } })} />
          ))}
          {tab === "open" && list.length > 0 ? (
            <AppText variant="caption" color="textSecondary" align="center">{t("orders.hint")}</AppText>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
