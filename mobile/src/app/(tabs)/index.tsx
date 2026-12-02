import { router, type Href } from "expo-router";
import { ChevronRight, CircleAlert, ClipboardList, HandCoins, Plus, Receipt, Sparkles, Store } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { AppText, BigActionButton, Card, ListingMini, Screen } from "@/components";
import { useDebtsSummary, useLowStockCount, useSummary } from "@/data/home";
import { useMarketPreview } from "@/data/market";
import { useBilingual, useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useTheme } from "@/theme";

/** Écran 09 · Accueil : ce que j'ai gagné aujourd'hui, actions rapides, dettes, stock, et ce que
 *  vendent les autres sur la marketplace. */
export default function HomeScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const bi = useBilingual();
  const shop = useSession((s) => s.shop)!;
  const difficulty = useSettings((s) => s.mainDifficulty);
  const today = useSummary(shop.id, "day");
  const debts = useDebtsSummary(shop.id);
  const lowStock = useLowStockCount(shop.id);
  const marketItems = useMarketPreview();

  const earned = bi("home.earned_today");
  const encourage =
    today.profit > 0 ? "home.encourage_positive" : today.profit < 0 ? "home.encourage_negative" : "home.encourage_zero";
  const tile = (key: string) => bi(`home.${key}`);
  const go = (href: Href) => () => router.push(href);

  const profitCard = (
    <Card tone={today.profit < 0 ? "accentSoft" : "primary"} testID="card-profit">
      <AppText variant="bodyMd" color={today.profit < 0 ? "text" : "onPrimary"}>
        {earned.primary}
      </AppText>
      {earned.secondary ? (
        <AppText variant="bodySm" color={today.profit < 0 ? "textSecondary" : "onPrimary"}>
          {earned.secondary}
        </AppText>
      ) : null}
      <AppText variant="amountXl" color={today.profit < 0 ? "accentText" : "onPrimary"} testID="profit-amount">
        {formatAmount(today.profit)}
      </AppText>
      <AppText variant="caption" color={today.profit < 0 ? "textSecondary" : "onPrimary"}>
        {t("home.summary", { sales: formatAmount(today.sales), expenses: formatAmount(today.expenses) })}
      </AppText>
    </Card>
  );

  const actions = (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <BigActionButton testID="action-sale" icon={Plus} tone="green" label={tile("new_sale").primary} secondary={tile("new_sale").secondary} onPress={go("/sale/new")} />
        <BigActionButton testID="action-expense" icon={Receipt} tone="orange" label={tile("expense").primary} secondary={tile("expense").secondary} onPress={go("/expense/new")} />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <BigActionButton testID="action-credit" icon={ClipboardList} tone="blue" label={tile("credit_sale").primary} secondary={tile("credit_sale").secondary} onPress={go("/debt/credit")} />
        <BigActionButton testID="action-payment" icon={HandCoins} tone="green" label={tile("payment_received").primary} secondary={tile("payment_received").secondary} onPress={go("/debt/payment")} />
      </View>
    </View>
  );

  const debtsCard = (
    <Card onPress={() => router.navigate("/debts")} accessibilityLabel={t("home.debts_to_collect")} testID="card-debts">
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
        {t("home.debts_to_collect")}
      </AppText>
      <AppText variant="amountLg" color="primary">
        {formatAmount(debts.total)}
      </AppText>
      {debts.top.length === 0 ? (
        <AppText variant="bodySm" color="textSecondary">
          {t("home.no_debts")}
        </AppText>
      ) : (
        debts.top.map((d) => (
          <View key={d.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
            <AppText variant="bodySm">{d.name}</AppText>
            <AppText variant="bodySm">{formatAmount(d.remaining)}</AppText>
          </View>
        ))
      )}
      {debts.late > 0 ? (
        <AppText variant="bodySm" color="danger">
          {t("home.late_clients", { count: debts.late })} →
        </AppText>
      ) : null}
    </Card>
  );

  const stockAlert =
    lowStock > 0 ? (
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/stock")}>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center", padding: 14, borderRadius: theme.radius.md, backgroundColor: theme.colors.accentSoft }}>
          <CircleAlert size={18} color={theme.colors.accentText} />
          <AppText variant="bodyMd" color="accentText" style={{ fontFamily: "Inter_600SemiBold" }}>
            {t("home.low_stock", { count: lowStock })}
          </AppText>
        </View>
      </Pressable>
    ) : null;

  // Annonces des autres : bande horizontale, cachée s'il n'y en a pas ou sans réseau.
  const marketStrip =
    marketItems && marketItems.length > 0 ? (
      <View style={{ gap: 10 }} testID="home-market">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("home.market_title")}, ${t("home.market_see_all")}`}
          onPress={() => router.push("/marketplace")}
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        >
          <Store size={20} color={theme.colors.primary} />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("home.market_title")}</AppText>
            <AppText variant="caption" color="textSecondary">{t("home.market_subtitle")}</AppText>
          </View>
          <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("home.market_see_all")}</AppText>
          <ChevronRight size={16} color={theme.colors.primary} />
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
          {marketItems.map((item) => (
            <ListingMini key={item.id} item={item} onPress={() => router.push({ pathname: "/marketplace/[id]", params: { id: item.id } })} />
          ))}
        </ScrollView>
      </View>
    ) : null;

  // Le module de la plus grande difficulté (question 12) passe en premier ; la marketplace à la fin.
  const sections: Record<string, ReactNode> = { profit: profitCard, actions, debts: debtsCard, stock: stockAlert, market: marketStrip };
  const order = [
    ...(difficulty === "debts"
      ? ["debts", "actions", "profit", "stock"]
      : difficulty === "stock"
        ? ["stock", "profit", "actions", "debts"]
        : ["profit", "actions", "debts", "stock"]),
    "market",
  ];

  return (
    <Screen
      title={shop.name}
      speech={t("home.speech", { amount: formatAmount(today.profit), debts: formatAmount(debts.total) })}
    >
      {order.map((key) => (
        <View key={key} style={{ gap: 8 }}>
          {sections[key]}
          {key === "profit" ? (
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <AppText variant="bodyMd">{t(encourage)}</AppText>
              {today.profit > 0 ? <Sparkles size={16} color={theme.colors.accent} /> : null}
            </View>
          ) : null}
        </View>
      ))}
    </Screen>
  );
}
