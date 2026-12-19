import { Bike, ChevronRight, Store } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { ShopOrder, ShopOrderStatus } from "@/api/types";
import { orderCount, orderTime } from "@/domain/orders";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

const LOOK: Record<ShopOrderStatus, { bg: keyof Colors; fg: keyof Colors }> = {
  new: { bg: "dangerSoft", fg: "danger" },
  ready: { bg: "primarySoft", fg: "primary" },
  done: { bg: "surfaceMuted", fg: "textSecondary" },
  cancelled: { bg: "surfaceMuted", fg: "textSecondary" },
};

export function OrderStatusPill({ status }: { status: ShopOrderStatus }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const look = LOOK[status];
  return (
    <View style={[styles.pill, { backgroundColor: theme.colors[look.bg] }]} testID={`order-status-${status}`}>
      <AppText variant="caption" color={look.fg} style={{ fontFamily: "Inter_600SemiBold", fontSize: 11.5, lineHeight: 15 }}>
        {t(`orders.status_${status}`)}
      </AppText>
    </View>
  );
}

/** Commande de la liste : numéro, client, retrait ou livraison, articles, total, statut. */
export function OrderCard({ order, onPress }: { order: ShopOrder; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const Icon = order.delivery ? Bike : Store;
  const summary = order.items.map((i) => `${i.qty} × ${i.name}`).join(", ");
  return (
    <Tap
      testID={`order-${order.number}`}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") },
        order.status === "new" ? { borderLeftWidth: 4, borderLeftColor: theme.colors.danger } : null,
      ]}
    >
      <View style={styles.row}>
        <AppText variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_700Bold" }} numberOfLines={1}>
          {t("orders.number", { number: order.number })} · {order.customer_name}
        </AppText>
        <OrderStatusPill status={order.status} />
      </View>
      <AppText variant="bodySm" color="textSecondary" numberOfLines={2}>{summary}</AppText>
      <View style={styles.row}>
        <Icon size={16} color={theme.colors.textSecondary} />
        <AppText variant="caption" color="textSecondary" style={{ flex: 1 }}>
          {t(order.delivery ? "orders.delivery" : "orders.pickup")} · {orderTime(order.created_at)} · {t("orders.items", { count: orderCount(order) })}
        </AppText>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(order.total)}</AppText>
        <ChevronRight size={16} color={theme.colors.textSecondary} />
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});
