import { router, useFocusEffect, type Href } from "expo-router";
import { setStatusBarStyle } from "expo-status-bar";
import {
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Eye,
  EyeOff,
  HandCoins,
  Plus,
  Receipt,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { AppText, ListingMini, PaymentIcon, Screen } from "@/components";
import { useDebtsSummary, useLowStockCount, useSummary, useTodaySales, useYesterdayProfit } from "@/data/home";
import { useMarketPreview } from "@/data/market";
import type { RecentSale } from "@/data/reports";
import { initials, profitChange } from "@/domain/periods";
import { useBilingual, useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { ForceScheme, tokens, useTheme, type Theme } from "@/theme";

/** Couleurs de la marque, les mêmes quel que soit le thème : la carte reste verte. */
const BRAND = tokens.color.light;
const WHITE = "#FFFFFF";
const SOFT_WHITE = "rgba(255,255,255,0.78)";

/**
 * Écran 09 · Accueil, toujours sur fond sombre : la carte verte « Ce que j'ai gagné aujourd'hui »
 * (comparaison avec hier, montant masquable, 4 actions), les clients qui doivent, les ventes du
 * jour, l'alerte de stock et ce que vendent les autres sur la marketplace.
 */
export default function HomeScreen() {
  const outer = useTheme();
  // Barre d'état claire sur le fond sombre, puis celle du thème choisi en quittant l'accueil.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle("light");
      return () => setStatusBarStyle(outer.scheme === "dark" ? "light" : "dark");
    }, [outer.scheme]),
  );
  return (
    <ForceScheme scheme="dark">
      <HomeContent />
    </ForceScheme>
  );
}

function HomeContent() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop)!;
  const difficulty = useSettings((s) => s.mainDifficulty);
  const today = useSummary(shop.id, "day");
  const yesterday = useYesterdayProfit(shop.id);
  const debts = useDebtsSummary(shop.id);
  const sales = useTodaySales(shop.id);
  const lowStock = useLowStockCount(shop.id);
  const marketItems = useMarketPreview();

  const encourage =
    today.profit > 0 ? "home.encourage_positive" : today.profit < 0 ? "home.encourage_negative" : "home.encourage_zero";

  const profit = (
    <View style={{ gap: 10 }}>
      <BalanceCard profit={today.profit} sales={today.sales} expenses={today.expenses} yesterday={yesterday} />
      <View style={{ flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 4 }}>
        <AppText variant="bodySm" color="textSecondary">
          {t(encourage)}
        </AppText>
        {today.profit > 0 ? <Sparkles size={14} color={theme.colors.accent} /> : null}
      </View>
    </View>
  );

  const stock =
    lowStock > 0 ? (
      <Pressable accessibilityRole="button" onPress={() => router.navigate("/stock")} testID="home-low-stock">
        <View style={[styles.row, { gap: 10, padding: 14, borderRadius: theme.radius.lg, backgroundColor: theme.colors.accentSoft }]}>
          <CircleAlert size={18} color={theme.colors.accentText} />
          <AppText variant="bodyMd" color="accentText" style={[styles.semi, { flex: 1 }]}>
            {t("home.low_stock", { count: lowStock })}
          </AppText>
          <ChevronRight size={18} color={theme.colors.accentText} />
        </View>
      </Pressable>
    ) : null;

  // Annonces des autres : bande horizontale, cachée s'il n'y en a pas ou sans réseau.
  const market =
    marketItems && marketItems.length > 0 ? (
      <View style={{ gap: 10 }} testID="home-market">
        <SectionHeader
          title={t("home.market_title")}
          subtitle={t("home.market_subtitle")}
          icon={Store}
          onSeeAll={() => router.push("/marketplace")}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
          {marketItems.map((item) => (
            <ListingMini key={item.id} item={item} onPress={() => router.push({ pathname: "/marketplace/[id]", params: { id: item.id } })} />
          ))}
        </ScrollView>
      </View>
    ) : null;

  // Le module de la plus grande difficulté (question 12) passe en premier ; la marketplace à la fin.
  const sections: Record<string, ReactNode> = {
    profit,
    stock,
    debts: <Debtors total={debts.total} late={debts.late} customers={debts.byCustomer} />,
    sales: <TodaySales sales={sales} />,
    market,
  };
  const order = [
    ...(difficulty === "debts"
      ? ["debts", "profit", "stock", "sales"]
      : difficulty === "stock"
        ? ["stock", "profit", "debts", "sales"]
        : ["profit", "stock", "debts", "sales"]),
    "market",
  ];

  return (
    <Screen
      title={shop.name}
      speech={t("home.speech", { amount: formatAmount(today.profit), debts: formatAmount(debts.total) })}
    >
      {order.map((key) => (sections[key] ? <View key={key}>{sections[key]}</View> : null))}
    </Screen>
  );
}

/** La grande carte verte, inspirée des cartes « solde » des applications de paiement. */
function BalanceCard({ profit, sales, expenses, yesterday }: { profit: number; sales: number; expenses: number; yesterday: number }) {
  const { t } = useTranslation();
  const bi = useBilingual();
  const hidden = useSettings((s) => s.hideAmounts);
  const setHidden = useSettings((s) => s.setHideAmounts);
  const earned = bi("home.earned_today");
  const change = profitChange(profit, yesterday);
  const go = (href: Href) => () => router.push(href);

  return (
    <View style={styles.card} testID="card-profit">
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#22975B" />
            <Stop offset="1" stopColor={BRAND.primaryPressed} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill="url(#g)" />
        <Circle cx="96" cy="4" r="34" fill="rgba(255,255,255,0.07)" />
        <Circle cx="104" cy="12" r="20" fill="rgba(255,255,255,0.06)" />
      </Svg>

      <View style={[styles.row, { alignItems: "flex-start" }]}>
        <View style={{ flex: 1 }}>
          <AppText variant="bodyMd" style={{ color: SOFT_WHITE }}>
            {earned.primary}
          </AppText>
          {earned.secondary ? (
            <AppText variant="caption" style={{ color: SOFT_WHITE }}>
              {earned.secondary}
            </AppText>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hidden ? t("home.show_amount") : t("home.hide_amount")}
          hitSlop={10}
          onPress={() => setHidden(!hidden)}
          style={styles.eye}
          testID="toggle-amount"
        >
          {hidden ? <EyeOff size={18} color={WHITE} /> : <Eye size={18} color={WHITE} />}
        </Pressable>
      </View>

      <AppText variant="amountXl" style={{ color: WHITE, marginTop: 6 }} testID="profit-amount" numberOfLines={1} adjustsFontSizeToFit>
        {hidden ? "•••••• F" : formatAmount(profit)}
      </AppText>

      <View style={[styles.row, { gap: 8, flexWrap: "wrap", marginTop: 6 }]}>
        {change ? (
          <View
            style={[styles.pill, { backgroundColor: change.up ? BRAND.primarySoft : BRAND.accentSoft }]}
            testID="profit-change"
          >
            {change.up ? <TrendingUp size={14} color={BRAND.primary} /> : <TrendingDown size={14} color={BRAND.accentText} />}
            <AppText variant="caption" style={{ color: change.up ? BRAND.primary : BRAND.accentText, fontFamily: "Inter_600SemiBold" }}>
              {`${change.up ? "+" : "−"}${t("home.vs_yesterday", { percent: change.percent })}`}
            </AppText>
          </View>
        ) : null}
        {hidden ? null : (
          <AppText variant="caption" style={{ color: SOFT_WHITE }}>
            {t("home.summary", { sales: formatAmount(sales), expenses: formatAmount(expenses) })}
          </AppText>
        )}
      </View>

      <View style={styles.actions}>
        <RoundAction testID="action-sale" icon={Plus} highlight label={bi("home.new_sale")} onPress={go("/sale/new")} />
        <RoundAction testID="action-expense" icon={Receipt} label={bi("home.expense")} onPress={go("/expense/new")} />
        <RoundAction testID="action-credit" icon={ClipboardList} label={bi("home.credit_sale")} onPress={go("/debt/credit")} />
        <RoundAction testID="action-payment" icon={HandCoins} label={bi("home.payment_received")} onPress={go("/debt/payment")} />
      </View>
    </View>
  );
}

function RoundAction({
  icon: Icon,
  label,
  onPress,
  highlight,
  testID,
}: {
  icon: LucideIcon;
  label: { primary: string; secondary?: string | null };
  onPress: () => void;
  highlight?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label.secondary ? `${label.primary}, ${label.secondary}` : label.primary}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.actionCircle, { backgroundColor: highlight ? BRAND.accent : "rgba(255,255,255,0.16)" }]}>
        <Icon size={24} color={WHITE} strokeWidth={2.2} />
      </View>
      <AppText variant="caption" align="center" numberOfLines={2} style={{ color: WHITE }}>
        {label.primary}
      </AppText>
      {label.secondary ? (
        <AppText variant="caption" align="center" numberOfLines={2} style={{ color: SOFT_WHITE, fontSize: 11, lineHeight: 14 }}>
          {label.secondary}
        </AppText>
      ) : null}
    </Pressable>
  );
}

function SectionHeader({ title, subtitle, icon: Icon, onSeeAll }: { title: string; subtitle?: string; icon?: LucideIcon; onSeeAll: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${t("home.see_all")}`}
      onPress={onSeeAll}
      style={[styles.row, { gap: 8 }]}
    >
      {Icon ? <Icon size={20} color={theme.colors.primary} /> : null}
      <View style={{ flex: 1 }}>
        <AppText variant="bodyLg" style={styles.semi}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <AppText variant="bodySm" color="primary" style={styles.semi}>
        {t("home.see_all")}
      </AppText>
      <ChevronRight size={16} color={theme.colors.primary} />
    </Pressable>
  );
}

const avatarColors = (theme: Theme) => [
  { bg: theme.colors.primarySoft, fg: theme.colors.primary },
  { bg: theme.colors.accentSoft, fg: theme.colors.accent },
  { bg: theme.colors.infoSoft, fg: theme.colors.info },
];

/** Les clients qui doivent de l'argent, en pastilles (retards marqués d'un point rouge). */
function Debtors({
  total,
  late,
  customers,
}: {
  total: number;
  late: number;
  customers: { customerId: string; name: string; remaining: number; late: boolean }[];
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const colors = avatarColors(theme);
  return (
    <View style={{ gap: 10 }} testID="card-debts">
      <SectionHeader title={t("home.debtors_title")} onSeeAll={() => router.navigate("/debts")} />
      <View style={[styles.panel, { backgroundColor: theme.colors.surface }]}>
        <View style={styles.row}>
          <AppText variant="bodySm" color="textSecondary" style={{ flex: 1 }}>
            {t("home.debts_to_collect")}
          </AppText>
          <AppText variant="bodyLg" color="primary" style={{ fontFamily: "Inter_700Bold" }} testID="debts-total">
            {formatAmount(total)}
          </AppText>
        </View>
        {customers.length === 0 ? (
          <AppText variant="bodySm" color="textSecondary">
            {t("home.no_debts")}
          </AppText>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 4 }}>
            {customers.slice(0, 10).map((c, i) => {
              const color = colors[i % colors.length]!;
              return (
                <Pressable
                  key={c.customerId}
                  accessibilityRole="button"
                  accessibilityLabel={`${c.name}, ${formatAmount(c.remaining)}${c.late ? `, ${t("home.late")}` : ""}`}
                  onPress={() => router.push({ pathname: "/customer/[id]", params: { id: c.customerId } })}
                  style={styles.debtor}
                  testID={`home-debtor-${c.customerId}`}
                >
                  <View style={[styles.avatar, { backgroundColor: color.bg }]}>
                    <AppText variant="bodyLg" style={{ color: color.fg, fontFamily: "Inter_700Bold" }}>
                      {initials(c.name)}
                    </AppText>
                    {c.late ? <View style={[styles.lateDot, { backgroundColor: theme.colors.danger, borderColor: theme.colors.surface }]} /> : null}
                  </View>
                  <AppText variant="caption" numberOfLines={1} align="center">
                    {c.name.split(" ")[0]}
                  </AppText>
                  <AppText variant="caption" color={c.late ? "danger" : "textSecondary"} numberOfLines={1} align="center">
                    {formatAmount(c.remaining)}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
        {late > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/debts")}>
            <AppText variant="bodySm" color="danger" style={styles.semi}>
              {t("home.late_clients", { count: late })} ›
            </AppText>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Les dernières ventes du jour, comme une liste de transactions. */
function TodaySales({ sales }: { sales: RecentSale[] }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const label = (s: RecentSale) =>
    s.customer ?? (s.firstItem ? (s.items > 1 ? `${s.firstItem} +${s.items - 1}` : s.firstItem) : (s.note ?? t("home.sale_generic")));
  return (
    <View style={{ gap: 10 }} testID="home-sales">
      <SectionHeader title={t("home.today_sales")} onSeeAll={() => router.navigate("/sales")} />
      <View style={[styles.panel, { backgroundColor: theme.colors.surface, gap: 0, paddingVertical: sales.length ? 6 : 16 }]}>
        {sales.length === 0 ? (
          <AppText variant="bodySm" color="textSecondary">
            {t("home.no_sales_today")}
          </AppText>
        ) : (
          sales.map((s, i) => (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/receipt/[saleId]", params: { saleId: s.id } })}
              style={[
                styles.row,
                { gap: 12, paddingVertical: 10 },
                i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.border },
              ]}
              testID={`home-sale-${s.id}`}
            >
              <View style={[styles.saleIcon, { backgroundColor: theme.colors.surfaceMuted }]}>
                <PaymentIcon method={s.method} size={28} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMd" numberOfLines={1} style={styles.semi}>
                  {label(s)}
                </AppText>
                <AppText variant="caption" color="textSecondary">
                  {`${s.soldAt.slice(11, 16)} · ${t(`payment.${s.method}`)}`}
                </AppText>
              </View>
              <AppText variant="bodyMd" color={s.method === "credit" ? "accentText" : "primary"} style={{ fontFamily: "Inter_700Bold" }}>
                {`+${formatAmount(s.total)}`}
              </AppText>
            </Pressable>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  semi: { fontFamily: "Inter_600SemiBold" },
  card: { borderRadius: 28, padding: 20, overflow: "hidden", backgroundColor: BRAND.primary },
  eye: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)" },
  pill: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  actions: { flexDirection: "row", marginTop: 20, gap: 4 },
  action: { flex: 1, alignItems: "center", gap: 6 },
  actionCircle: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  panel: { borderRadius: 20, padding: 16, gap: 14 },
  debtor: { width: 68, alignItems: "center", gap: 4 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  lateDot: { position: "absolute", top: 1, right: 1, width: 14, height: 14, borderRadius: 7, borderWidth: 2 },
  saleIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
