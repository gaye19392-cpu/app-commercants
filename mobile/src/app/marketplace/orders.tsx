import { useFocusEffect } from "expo-router";
import { Package, Phone } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Linking, View } from "react-native";

import { api, type MarketOrder, type OrderStatus } from "@/api";
import { AppText, Button, Card, EmptyState, ErrorText, ListingLine, Screen, Segmented } from "@/components";
import { errorCode, market } from "@/data/market";
import { orderActions } from "@/domain/marketplace";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { openCheckout } from "@/lib/onlinePayment";
import { useSession } from "@/store/session";

type Tab = "sold" | "bought";

/** Mes commandes : ventes à traiter (confirmer, livrée, annuler) et achats. */
export default function OrdersScreen() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("sold");
  const [data, setData] = useState<{ bought: MarketOrder[]; sold: MarketOrder[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      let d = await market.orders();
      // Commandes payées en ligne pas encore confirmées : le serveur vérifie chez PayDunya.
      const unpaid = d.bought.filter((o) => o.status === "unpaid" && o.payment_id);
      if (unpaid.length && !useSession.getState().demo) {
        await Promise.all(unpaid.map((o) => api.payment(o.payment_id!).catch(() => null)));
        d = await market.orders();
      }
      setData(d);
      if (d.sold.length === 0 && d.bought.length > 0) setTab("bought");
    } catch (e) {
      setError(t(`market.error_${errorCode(e) === "network" ? "network" : "generic"}`));
    }
  }, [t]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const act = async (order: MarketOrder, status: Exclude<OrderStatus, "pending" | "unpaid">) => {
    try {
      await market.setOrderStatus(order.id, status);
      haptic.success();
      void load();
    } catch {
      setError(t("market.error_network"));
    }
  };

  const list = data?.[tab] ?? [];
  return (
    <Screen title={t("market.orders")} back subtitle={null}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: "sold", label: t("market.my_sales") }, { value: "bought", label: t("market.my_purchases") }]} />
      <ErrorText>{error}</ErrorText>
      {data && list.length === 0 ? <EmptyState icon={Package} title={t("market.no_orders")} text={t(tab === "sold" ? "market.no_sales_text" : "market.no_purchases_text")} /> : null}
      {list.map((o) => (
        <Card key={o.id} style={{ gap: 10 }}>
          <ListingLine item={o.listing} />
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <AppText variant="bodySm" color="textSecondary">{t(o.my_role === "seller" ? "market.buyer" : "market.seller", { name: o.other_name })}</AppText>
            <AppText variant="bodySm" style={{ fontFamily: "Inter_600SemiBold" }} color={o.status === "cancelled" ? "danger" : o.status === "completed" ? "primary" : "accentText"}>
              {t(`market.order_${o.status}`)}
            </AppText>
          </View>
          <AppText variant="bodySm">
            {t(o.payment_method === "online" ? "market.total_line_online" : "market.total_line", { total: formatAmount(o.total), fee: formatAmount(o.delivery_fee) })}
            {o.paid_online ? ` · ${t("market.paid_online")}` : ""}
          </AppText>
          <AppText variant="bodySm" color="textSecondary">{o.delivery_address}</AppText>
          {o.my_role === "seller" && o.status !== "cancelled" ? (
            <Button variant="ghost" size="md" icon={Phone} label={t("market.call_buyer", { phone: o.buyer_phone })} onPress={() => void Linking.openURL(`tel:${o.buyer_phone}`)} />
          ) : null}
          {o.my_role === "buyer" && o.status === "unpaid" && o.checkout_url ? (
            <Button testID="order-pay" label={t("market.pay_now", { total: formatAmount(o.total) })} onPress={() => void openCheckout(o.checkout_url!)} />
          ) : null}
          <View style={{ flexDirection: "row", gap: 10 }}>
            {orderActions(o).map((a) => (
              <View key={a} style={{ flex: 1 }}>
                <Button size="md" variant={a === "cancelled" ? "soft" : "primary"} label={t(`market.action_${a}`)} onPress={() => void act(o, a)} />
              </View>
            ))}
          </View>
        </Card>
      ))}
    </Screen>
  );
}
