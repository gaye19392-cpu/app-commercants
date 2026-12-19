import { router, useLocalSearchParams } from "expo-router";
import { Bike, CheckCircle2, MessageCircle, Phone, Store, X } from "lucide-react-native";
import { useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { AppText, Button, Card, EmptyState, ErrorText, OrderStatusPill, PaymentPicker, Screen } from "@/components";
import type { PaymentMethod } from "@/data/sales";
import { useShopOrders } from "@/data/shopOrders";
import { orderMessage, orderTime, whatsappUrl } from "@/domain/orders";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount, formatPhone } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const METHODS: PaymentMethod[] = ["cash", "wave", "orange_money", "credit"];

/** Détail d'une commande : appeler le client, la préparer, l'encaisser en un geste. */
export default function OrderScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const shopName = useSession((s) => s.shop!.name);
  const order = useShopOrders((s) => [...(s.open ?? []), ...(s.done ?? [])].find((o) => o.id === id));
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (!order) {
    return (
      <Screen title={t("orders.title")} back subtitle={null}>
        <EmptyState icon={Store} title={t("orders.not_found")} text={t("orders.need_internet")} />
      </Screen>
    );
  }

  const open = order.status === "new" || order.status === "ready";
  const whatsapp = (kind: "confirm" | "ready") => void Linking.openURL(whatsappUrl(order.customer_phone, orderMessage(kind, order, shopName)));
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      haptic.success();
    } catch {
      haptic.error();
      setError(t("orders.need_internet"));
    } finally {
      setBusy(false);
    }
  };
  const ready = () =>
    act(async () => {
      await useShopOrders.getState().setStatus(order, "ready");
      whatsapp("ready");
    });
  const cancel = () => act(() => useShopOrders.getState().setStatus(order, "cancelled")).then(() => router.back());
  const cash = () => {
    try {
      const saleId = useShopOrders.getState().complete(order, method);
      haptic.success();
      router.replace({ pathname: "/receipt/[saleId]", params: { saleId } });
    } catch {
      haptic.error();
      setError(t("common.error_generic"));
    }
  };

  return (
    <Screen
      title={t("orders.number", { number: order.number })}
      back
      subtitle={null}
      footer={
        open ? (
          <Button testID="order-cash" label={t("orders.cash", { amount: formatAmount(order.total) })} loading={busy} onPress={cash} />
        ) : undefined
      }
    >
      <Card style={{ gap: 10 }}>
        <View style={styles.row}>
          <AppText variant="bodyLg" style={{ flex: 1, fontFamily: "Inter_700Bold" }}>{order.customer_name}</AppText>
          <OrderStatusPill status={order.status} />
        </View>
        <AppText variant="bodySm" color="textSecondary">{formatPhone(order.customer_phone)} · {orderTime(order.created_at)}</AppText>
        <View style={styles.row}>
          {order.delivery ? <Bike size={18} color={theme.colors.primary} /> : <Store size={18} color={theme.colors.primary} />}
          <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
            {order.delivery ? `${t("orders.delivery")} : ${order.address ?? ""}` : t("orders.pickup")}
          </AppText>
        </View>
        {order.note ? (
          <View style={[styles.note, { backgroundColor: theme.colors.accentSoft, borderRadius: theme.radius.md }]}>
            <AppText variant="bodySm">« {order.note} »</AppText>
          </View>
        ) : null}
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Button testID="order-call" variant="secondary" size="md" icon={Phone} label={t("orders.call")} onPress={() => void Linking.openURL(`tel:${order.customer_phone}`)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button testID="order-whatsapp" variant="secondary" size="md" icon={MessageCircle} label={t("orders.whatsapp")} onPress={() => whatsapp(order.status === "ready" ? "ready" : "confirm")} />
          </View>
        </View>
      </Card>

      <Card style={{ gap: 8 }} testID="order-items">
        {order.items.map((i) => (
          <View key={i.product_id} style={styles.row}>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{i.name}</AppText>
              <AppText variant="caption" color="textSecondary">
                {i.qty} × {formatAmount(i.unit_price)}
                {i.original_price ? <AppText variant="caption" color="textSecondary" style={{ textDecorationLine: "line-through" }}> {formatAmount(i.original_price)}</AppText> : null}
              </AppText>
            </View>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{formatAmount(i.qty * i.unit_price)}</AppText>
          </View>
        ))}
        <View style={[styles.row, styles.total, { borderTopColor: theme.colors.border }]}>
          <AppText variant="bodyLg" style={{ flex: 1, fontFamily: "Inter_700Bold" }}>{t("receipt.total")}</AppText>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(order.total)}</AppText>
        </View>
      </Card>

      {open ? (
        <>
          {order.status === "new" ? (
            <Button testID="order-ready" variant="soft" icon={CheckCircle2} label={t("orders.mark_ready")} loading={busy} onPress={() => void ready()} />
          ) : null}
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("orders.paid_with")}</AppText>
          <PaymentPicker value={method} methods={METHODS} labelOf={(m) => t(`payment.${m}`)} onChange={setMethod} />
          {method === "credit" ? <AppText variant="caption" color="textSecondary">{t("orders.credit_hint")}</AppText> : null}
          <ErrorText>{error}</ErrorText>
          {confirmCancel ? (
            <Button testID="order-cancel-confirm" variant="danger" icon={X} label={t("orders.cancel_confirm")} disabled={busy} onPress={() => void cancel()} />
          ) : (
            <Button testID="order-cancel" variant="ghost" label={t("orders.cancel")} onPress={() => setConfirmCancel(true)} />
          )}
        </>
      ) : order.sale_id ? (
        <Button testID="order-receipt" variant="secondary" label={t("receipt.view")} onPress={() => router.push({ pathname: "/receipt/[saleId]", params: { saleId: order.sale_id! } })} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  note: { padding: 10 },
  total: { borderTopWidth: 1, borderStyle: "dashed", paddingTop: 10, marginTop: 4 },
});
