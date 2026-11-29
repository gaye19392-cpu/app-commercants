import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { BadgeCheck, Flag, Truck } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import type { ListingDetail } from "@/api";
import { AppText, Avatar, Button, Card, ErrorText, ListingImage, Screen } from "@/components";
import { errorCode, market } from "@/data/market";
import { useTranslation } from "@/i18n";
import { useAgo } from "@/lib/useAgo";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

/** Détail d'une annonce : photos, prix, vendeur, Discuter / Acheter. */
export default function ListingScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const ago = useAgo();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<ListingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      market
        .listing(id)
        .then(setItem)
        .catch((e: unknown) => setError(t(`market.error_${errorCode(e) === "network" ? "network" : "generic"}`)));
    }, [id, t]),
  );

  if (!item) return <Screen title={t("market.detail")} back subtitle={null}><ErrorText>{error}</ErrorText></Screen>;
  const photoWidth = Math.min(width, 600) - 32;

  const chat = async () => {
    setBusy(true);
    try {
      const conv = await market.openConversation(item.id);
      router.push({ pathname: "/marketplace/chat/[id]", params: { id: conv.id } });
    } catch (e) {
      setError(t(`market.error_${errorCode(e) === "network" ? "network" : "generic"}`));
    } finally {
      setBusy(false);
    }
  };

  const report = () =>
    Alert.alert(t("market.report"), t("market.report_question"), [
      { text: t("common.cancel"), style: "cancel" },
      ...(["scam", "forbidden", "wrong_info"] as const).map((reason) => ({
        text: t(`market.report_${reason}`),
        onPress: () => void market.report(item.id, reason).then(() => Alert.alert(t("market.report"), t("market.reported"))),
      })),
    ]);

  const footer = item.is_mine ? (
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ flex: 1 }}>
        <Button variant="soft" label={t("market.edit")} onPress={() => router.push({ pathname: "/marketplace/publish", params: { id: item.id } })} />
      </View>
      {item.status === "active" ? (
        <View style={{ flex: 1 }}>
          <Button label={t("market.mark_sold")} onPress={() => void market.setStatus(item.id, "sold").then((l) => { haptic.success(); setItem(l); })} />
        </View>
      ) : null}
    </View>
  ) : item.status === "active" ? (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button testID="market-chat" variant="soft" label={t("market.chat")} loading={busy} onPress={() => void chat()} />
        </View>
        <View style={{ flex: 1 }}>
          <Button testID="market-buy" label={t("market.buy")} onPress={() => router.push({ pathname: "/marketplace/order/[id]", params: { id: item.id } })} />
        </View>
      </View>
      <AppText variant="caption" color="textSecondary" align="center">
        {t(item.accepts_online && item.accepts_cash_on_delivery ? "market.pay_both_hint" : item.accepts_online ? "market.pay_online_hint" : "market.pay_on_delivery_hint")}
      </AppText>
    </View>
  ) : undefined;

  return (
    <Screen title={t("market.detail")} back subtitle={null} speech={`${item.title}, ${formatAmount(item.price)}. ${item.description}`} footer={footer}>
      {item.photos.length > 1 ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ borderRadius: theme.radius.lg }}>
          {item.photos.map((p) => (
            <ListingImage key={p} url={p} category={item.category} size={photoWidth} radius={0} />
          ))}
        </ScrollView>
      ) : (
        <ListingImage url={item.photo} category={item.category} size="100%" radius={theme.radius.lg} />
      )}
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <AppText variant="amountLg" color="primary">{formatAmount(item.price)}</AppText>
        <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t(`market.condition_${item.condition}`)}</AppText>
      </View>
      <AppText variant="h2">{item.title}</AppText>
      <AppText variant="bodySm" color="textSecondary">
        {[item.city, item.zone].filter(Boolean).join(", ")} · {ago(item.published_at ?? item.created_at)}
        {item.status !== "active" ? ` · ${t(`market.status_${item.status}`)}` : ""}
      </AppText>
      {item.description ? <AppText color="textSecondary">{item.description}</AppText> : null}
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Avatar name={item.seller.name} size={44} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{item.seller.name}</AppText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {item.seller.phone_verified ? <BadgeCheck size={14} color={theme.colors.primary} /> : null}
            <AppText variant="caption" color="textSecondary">
              {item.seller.phone_verified ? `${t("market.phone_verified")} · ` : ""}
              {t("market.seller_listings", { count: item.seller.active_listings })}
            </AppText>
          </View>
        </View>
      </Card>
      <Card style={{ backgroundColor: theme.colors.primarySoft, flexDirection: "row", gap: 10 }}>
        <Truck size={20} color={theme.colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.your_pace")}</AppText>
          <AppText variant="bodySm">
            {item.delivery_fee ? t("market.delivery_fee", { fee: formatAmount(item.delivery_fee) }) : t("market.delivery_free")}
          </AppText>
        </View>
      </Card>
      {!item.is_mine ? (
        <Pressable accessibilityRole="button" onPress={report} style={{ flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "center", padding: 8 }}>
          <Flag size={14} color={theme.colors.textSecondary} />
          <AppText variant="caption" color="textSecondary">{t("market.report")}</AppText>
        </Pressable>
      ) : null}
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
