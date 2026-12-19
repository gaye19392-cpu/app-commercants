import { router } from "expo-router";
import { Check, ChevronRight, Crown, KeyRound, Plus, Store } from "lucide-react-native";
import { useEffect } from "react";
import { Image, StyleSheet, View } from "react-native";

import { AppText, Avatar, Button, Card, Notice, RolePill, Screen, Tap, useCountUp } from "@/components";
import { useShopsOverview } from "@/data/shops";
import { isPremium } from "@/domain/subscription";
import { canAddShop, type ShopCard } from "@/domain/shops";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useSubscription } from "@/store/subscription";
import { syncNow } from "@/sync/controller";
import { useTheme } from "@/theme";

/** Mes boutiques : ventes du jour de chacune, la boutique ouverte, en ajouter une. */
export default function ShopsScreen() {
  const { t } = useTranslation();
  const activeId = useSession((s) => s.shop?.id ?? null);
  const overview = useShopsOverview(activeId);
  const premium = useSubscription((s) => isPremium(s.sub));
  const shownTotal = useCountUp(overview.total);
  // Seules les boutiques à soi comptent (celles où l'on est employé sont au patron).
  const owned = overview.cards.filter((c) => c.role === "owner").length;
  const allowed = canAddShop(owned, premium);

  useEffect(() => {
    // Formule à jour (essai commencé sur un autre téléphone…) ; hors ligne : la dernière connue.
    useSubscription.getState().refresh().catch(() => undefined);
    // Rôles à jour, boutiques quittées ou dont on a été retiré.
    useSession.getState().refreshShops().catch(() => undefined);
  }, []);

  const open = (card: ShopCard) => {
    if (card.active) return router.back();
    useSession.getState().switchShop(card.id);
    haptic.success();
    void syncNow();
    router.dismissTo("/");
  };

  const footer = allowed ? (
    <Button testID="shops-add" icon={Plus} label={t("shops.add")} onPress={() => router.push("/shops/new")} />
  ) : (
    <Button testID="shops-premium" icon={Crown} label={t("shops.see_premium")} onPress={() => router.push("/subscription")} />
  );

  return (
    <Screen title={t("shops.title")} back speech={t("shops.speech", { total: formatAmount(overview.total) })} footer={footer}>
      {overview.cards.length > 1 ? (
        <Card tone="primary" testID="shops-total">
          <AppText variant="bodyMd" color="onPrimary">{t("shops.total")}</AppText>
          <AppText variant="amountXl" color="onPrimary">{formatAmount(shownTotal)}</AppText>
          <AppText variant="caption" color="onPrimary">
            {t("shops.total_count", { count: overview.count, shops: overview.cards.length })}
          </AppText>
        </Card>
      ) : null}
      {overview.cards.map((card) => (
        <ShopRow key={card.id} card={card} onPress={() => open(card)} />
      ))}
      <Button testID="shops-join" variant="ghost" icon={KeyRound} label={t("staff.have_code")} onPress={() => router.push("/join")} />
      {allowed ? (
        overview.cards.length === 1 && owned === 1 ? <Notice icon={Store}>{t("shops.one_hint")}</Notice> : null
      ) : (
        <Card testID="shops-premium-card" style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Crown size={20} color="#B7791F" />
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", flex: 1 }}>{t("shops.premium_title")}</AppText>
          </View>
          <AppText variant="bodySm" color="textSecondary">{t("shops.premium_text")}</AppText>
        </Card>
      )}
    </Screen>
  );
}

function ShopRow({ card, onPress }: { card: ShopCard; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const sales = card.salesCount > 0 ? t("shops.sales_today", { count: card.salesCount }) : t("shops.no_sale_today");
  return (
    <Tap
      testID={`shop-row-${card.name}`}
      accessibilityRole="button"
      accessibilityState={{ selected: card.active }}
      accessibilityLabel={`${card.name}, ${card.active ? t("shops.open_now") : t("shops.open_it")}, ${formatAmount(card.salesToday)}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.colors.surface,
          borderRadius: theme.radius.lg,
          borderWidth: 2,
          borderColor: card.active ? theme.colors.primary : "transparent",
          opacity: pressed ? 0.85 : 1,
          ...theme.shadow("sm"),
        },
      ]}
    >
      {card.logo ? (
        <Image source={{ uri: card.logo }} style={styles.logo} accessibilityIgnoresInvertColors />
      ) : (
        <Avatar name={card.name} size={48} />
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{card.name}</AppText>
        {card.role !== "owner" ? <RolePill role={card.role} /> : null}
        {card.active ? (
          <View style={[styles.pill, { backgroundColor: theme.colors.primarySoft }]}>
            <Check size={12} color={theme.colors.primary} strokeWidth={3} />
            <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("shops.open_now")}</AppText>
          </View>
        ) : card.place ? (
          <AppText variant="caption" color="textSecondary" numberOfLines={1}>{card.place}</AppText>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText variant="caption" color="textSecondary" numberOfLines={1} style={{ flex: 1 }}>{sales}</AppText>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(card.salesToday)}</AppText>
        </View>
      </View>
      {card.active ? null : <ChevronRight size={18} color={theme.colors.textSecondary} />}
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
  logo: { width: 48, height: 48, borderRadius: 24 },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
});
