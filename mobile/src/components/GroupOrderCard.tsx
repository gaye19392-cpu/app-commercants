/** Carte d'un achat groupé (liste et détail). */
import { View } from "react-native";

import type { GroupOrder } from "@/api";
import { useTranslation } from "@/i18n";
import { formatAmount, formatDay } from "@/lib/format";
import type { Colors } from "@/theme";

import { AppText } from "./AppText";
import { Card } from "./Card";
import { ProgressBar } from "./Debts";

const STATUS_COLOR: Record<GroupOrder["status"], keyof Colors> = { open: "info", reached: "primary", closed: "textSecondary", cancelled: "danger" };

export function GroupOrderCard({ o, onPress }: { o: GroupOrder; onPress?: () => void }) {
  const { t } = useTranslation();
  return (
    <Card onPress={onPress} accessibilityLabel={o.product_label} testID={`group-${o.product_label}`}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
        <AppText variant="bodyLg" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>{o.product_label}</AppText>
        <AppText variant="caption" color={STATUS_COLOR[o.status]} style={{ fontFamily: "Inter_600SemiBold" }}>{t(`group.status_${o.status}`)}</AppText>
      </View>
      <AppText variant="bodySm" color="textSecondary">{t("group.price", { price: formatAmount(o.target_price) })} · {t("group.deadline", { date: formatDay(o.deadline) })}</AppText>
      <View style={{ marginVertical: 8 }}>
        <ProgressBar value={o.joined_qty / o.target_qty} />
      </View>
      <AppText variant="bodySm">{t("group.progress", { joined: o.joined_qty, target: o.target_qty, count: o.participants })}</AppText>
      <AppText variant="caption" color={o.is_organizer || o.my_qty ? "primary" : "textSecondary"}>
        {o.is_organizer ? t("group.you_organize") : t("group.organizer", { name: o.organizer_name })}
        {o.my_qty ? ` · ${t("group.my_qty", { qty: o.my_qty })}` : ""}
      </AppText>
    </Card>
  );
}
