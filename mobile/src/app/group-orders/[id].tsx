import { router, useLocalSearchParams } from "expo-router";
import { MessageCircle } from "lucide-react-native";
import { useState } from "react";
import { Alert, Linking } from "react-native";

import { AppText, Button, Card, ErrorText, GroupOrderCard, QuantityStepper, Screen } from "@/components";
import { useGroupOrders } from "@/data/groupOrders";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";

/** Participer à un achat groupé : choisir sa quantité, contacter l'organisateur. */
export default function GroupOrderScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const order = useGroupOrders((s) => s.orders?.find((o) => o.id === id) ?? null);
  const { participate, cancel } = useGroupOrders();
  const [qty, setQty] = useState(order?.my_qty || 1);
  const [error, setError] = useState<string | null>(null);
  if (!order) return <Screen title={t("group.title")} back>{null}</Screen>;
  const active = order.status === "open" || order.status === "reached";

  const act = async (action: () => Promise<void>) => {
    setError(null);
    try {
      await action();
      haptic.success();
    } catch {
      setError(t("group.need_internet"));
    }
  };

  return (
    <Screen
      title={order.product_label}
      back
      subtitle={null}
      speech={t("group.progress", { joined: order.joined_qty, target: order.target_qty, count: order.participants })}
      footer={
        active ? (
          <Button testID="group-join" label={t(order.my_qty ? "group.update" : "group.join")} onPress={() => void act(() => participate(order.id, qty))} />
        ) : undefined
      }
    >
      <GroupOrderCard o={order} />
      {active ? (
        <Card>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("group.my_part")}</AppText>
          <QuantityStepper value={qty} onChange={(v) => setQty(Math.max(1, v))} label={t("group.my_part")} />
          <AppText variant="bodySm" color="textSecondary" style={{ marginTop: 6 }}>≈ {formatAmount(qty * order.target_price)}</AppText>
        </Card>
      ) : null}
      {order.organizer_whatsapp ? (
        <Button variant="soft" icon={MessageCircle} label={t("group.contact")} onPress={() => void Linking.openURL(order.organizer_whatsapp!)} />
      ) : null}
      {active && order.my_qty > 0 && !order.is_organizer ? (
        <Button variant="ghost" size="md" label={t("group.leave")} onPress={() => void act(() => participate(order.id, 0))} />
      ) : null}
      {active && order.is_organizer ? (
        <Button
          variant="ghost"
          size="md"
          label={t("group.cancel")}
          onPress={() =>
            Alert.alert(t("group.cancel"), t("group.cancel_confirm"), [
              { text: t("common.back"), style: "cancel" },
              { text: t("group.cancel"), style: "destructive", onPress: () => void act(() => cancel(order.id)).then(() => router.back()) },
            ])
          }
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
