import { router, useFocusEffect, type Href } from "expo-router";
import {
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  ClipboardList,
  Eye,
  EyeOff,
  HandCoins,
  Plus,
  Receipt,
  ShoppingBag,
  Sparkles,
  Store,
  TrendingDown,
  TrendingUp,
  Vault,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, type ReactNode } from "react";
import { Image, ScrollView, StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { AppText, GoalHomeCard, HEALTH_ACTION, HEALTH_ICON, healthMessage, ListingMini, PaymentIcon, Screen, Tap, useCountUp } from "@/components";
import { dayStartIso, useClosings } from "@/data/cashClosing";
import { useShopHealth } from "@/data/health";
import { useExpiryAlerts } from "@/data/expiry";
import { useMarginAlerts } from "@/data/priceChanges";
import { useDebtReminders } from "@/data/debtReminders";
import { useSalesGoal } from "@/data/salesGoal";
import { useDebtsSummary, useLowStockCount, useSummary, useTodaySales, useYesterdayProfit } from "@/data/home";
import { useMarketPreview } from "@/data/market";
import { useRestock } from "@/data/restock";
import { useShopOrders, useNewOrdersCount } from "@/data/shopOrders";
import { useShops } from "@/data/shops";
import type { RecentSale } from "@/data/reports";
import { todayClosing } from "@/domain/cashClosing";
import type { Health } from "@/domain/health";
import { monthKey, monthLabel } from "@/domain/monthly";
import { initials, profitChange } from "@/domain/periods";
import { useBilingual, useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { refreshDebtReminder } from "@/lib/debtReminder";
import { refreshExpiryReminder } from "@/lib/expiryReminder";
import { refreshMonthlyReminder } from "@/lib/monthlyReminder";
import { refreshRestockReminder } from "@/lib/restockReminder";
import { useCan, useRole } from "@/store/role";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useSyncState } from "@/store/sync";
import { tokens, useTheme, type Colors, type Theme } from "@/theme";

/** Couleurs de la marque, les mêmes quel que soit le thème : la carte reste verte. */
const BRAND = tokens.color.light;
const WHITE = "#FFFFFF";
const SOFT_WHITE = "rgba(255,255,255,0.78)";
/** Blanc de la carte : met en avant l'action principale (« Nouvelle vente »). Palette vert, noir, blanc. */
const LIME = WHITE;
const DEEP = "#0B4D2E";

/**
 * Écran 09 · Accueil (fond clair) : « Bonjour » et la boutique, la carte verte « Ce que j'ai
 * gagné aujourd'hui » (montant masquable, 4 actions), trois tuiles (ventes, dépenses, à
 * recouvrer), l'alerte de stock, qui vous doit, les ventes du jour et la marketplace.
 */
export default function HomeScreen() {
  return <HomeContent />;
}

function HomeContent() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop)!;
  const profile = useSession((s) => s.profile);
  const shopCount = useShops().length;
  const difficulty = useSettings((s) => s.mainDifficulty);
  const today = useSummary(shop.id, "day");
  const yesterday = useYesterdayProfit(shop.id);
  const debts = useDebtsSummary(shop.id);
  const sales = useTodaySales(shop.id);
  const lowStock = useLowStockCount(shop.id);
  const marketItems = useMarketPreview();
  const closings = useClosings(shop.id);
  const health = useShopHealth(shop.id);
  // Commandes en ligne à préparer (relues à chaque retour sur l'accueil).
  const newOrders = useNewOrdersCount();
  const takesOrders = shop.acceptsOrders && shop.isPublic;
  // Patron et gérant : produits à racheter (ventes des 14 derniers jours) et rappel du matin.
  const canRestock = useCan("products");
  // Patron et gérant, du 1er au 7 : le bilan du mois passé attend tant qu'il n'a pas été ouvert.
  const seesReports = useCan("reports");
  const lastMonth = monthKey(new Date(), -1);
  const monthlySeen = useSettings((s) => s.monthlySeen);
  const monthlyDue = seesReports && new Date().getUTCDate() <= 7 && monthlySeen !== lastMonth ? lastMonth : null;
  const restockCount = useRestock(shop.id).lines.length;
  const expiring = useExpiryAlerts(shop.id).length;
  // Patron et gérant : produits dont la marge a baissé (prix d'achat monté, prix de vente inchangé).
  const marginDrops = useMarginAlerts(shop.id).alerts.length;
  // Clients en retard à relancer aujourd'hui (pas relancés depuis 3 jours).
  const toRemind = useDebtReminders(shop.id).toRemind.length;
  // Patron et gérant : objectif de ventes du mois (fêté par BadgeWatcher quand il est atteint).
  const salesGoal = useSalesGoal(shop.id);
  useFocusEffect(
    useCallback(() => {
      if (takesOrders) void useShopOrders.getState().refresh();
      if (canRestock) void refreshRestockReminder();
      if (canRestock) void refreshExpiryReminder();
      void refreshDebtReminder();
      if (seesReports) void refreshMonthlyReminder();
    }, [takesOrders, canRestock, seesReports]),
  );
  // Le soir (à partir de 17 h, heure de Dakar), s'il y a eu des ventes : rappel de compter la caisse.
  const closingDue = new Date().getUTCHours() >= 17 && today.count > 0 && !todayClosing(closings, dayStartIso());

  const encourage =
    today.profit > 0 ? "home.encourage_positive" : today.profit < 0 ? "home.encourage_negative" : "home.encourage_zero";

  // Vendeur : ni bénéfice, ni « Mes chiffres », ni santé de la boutique (prix d'achat cachés).
  const seesProfit = useCan("profit");
  const role = useRole();
  // Employé : l'abonnement premium du patron est arrêté, ses ventes attendent sur le téléphone.
  const suspended = useSyncState((s) => s.lastErrorCode === "premium_required") && role !== "owner";
  const hidden = useSettings((s) => s.hideAmounts);
  const money = (n: number) => (hidden ? "••••" : formatAmount(n));
  const profit = (
    <View style={{ gap: 12 }}>
      <BalanceCard profit={today.profit} sales={today.sales} expenses={today.expenses} yesterday={yesterday} salesOnly={!seesProfit} />
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile testID="tile-sales" icon={TrendingUp} tone="primary" soft="primarySoft" label={t("home.tile_sales")} value={money(today.sales)} onPress={seesProfit ? () => router.navigate("/sales") : undefined} />
        <StatTile testID="tile-expenses" icon={Wallet} tone="accentText" soft="accentSoft" label={t("home.tile_expenses")} value={money(today.expenses)} onPress={seesProfit ? () => router.navigate("/sales") : undefined} />
        <StatTile testID="tile-debts" icon={HandCoins} tone="info" soft="infoSoft" label={t("home.tile_debts")} value={money(debts.total)} onPress={() => router.navigate("/debts")} />
      </View>
      {seesProfit ? (
        <View style={{ flexDirection: "row", gap: 6, alignItems: "center", paddingHorizontal: 4 }}>
          <AppText variant="bodySm" color="textSecondary">
            {t(encourage)}
          </AppText>
          {today.profit > 0 ? <Sparkles size={14} color={theme.colors.accent} /> : null}
        </View>
      ) : (
        <AppText variant="bodySm" color="textSecondary" style={{ paddingHorizontal: 4 }} testID="home-role">
          {t(`staff.working_as_${role}`)}
        </AppText>
      )}
    </View>
  );

  // Annonces des autres : bande horizontale, cachée s'il n'y en a pas ou sans réseau.
  const market =
    marketItems && marketItems.length > 0 ? (
      <View style={{ gap: 10 }} testID="home-market">
        <SectionHeader title={t("home.market_title")} icon={Store} onSeeAll={() => router.push("/marketplace")} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
          {marketItems.map((item) => (
            <ListingMini key={item.id} item={item} onPress={() => router.push({ pathname: "/marketplace/[id]", params: { id: item.id } })} />
          ))}
        </ScrollView>
      </View>
    ) : null;

  // Le module de la plus grande difficulté (question 12) passe en premier ; la marketplace à la fin.
  const sections: Record<string, ReactNode> = {
    suspended: suspended ? (
      <View testID="home-staff-suspended" style={[styles.row, { gap: 10, padding: 12, borderRadius: theme.radius.lg, backgroundColor: theme.colors.dangerSoft }]}>
        <CircleAlert size={18} color={theme.colors.danger} />
        <AppText variant="bodySm" color="danger" style={{ flex: 1 }}>
          {t("staff.suspended")}
        </AppText>
      </View>
    ) : null,
    profit,
    goal: seesReports ? <GoalHomeCard pace={salesGoal.pace} money={money} /> : null,
    todo: <TodoCard orders={newOrders} closingDue={closingDue} late={toRemind} lowStock={lowStock} restock={canRestock ? restockCount : null} health={seesProfit ? health : null} monthly={monthlyDue} expiring={canRestock ? expiring : 0} margins={canRestock ? marginDrops : 0} />,
    debts: <Debtors total={debts.total} customers={debts.byCustomer} />,
    sales: <TodaySales sales={sales} />,
    market,
  };
  const order = [
    "suspended",
    ...(difficulty === "debts"
      ? ["debts", "profit", "goal", "todo", "sales"]
      : difficulty === "stock"
        ? ["todo", "profit", "goal", "debts", "sales"]
        : ["profit", "goal", "todo", "debts", "sales"]),
    "market",
  ];

  const greeting = profile?.fullName?.split(" ")[0];
  // Plusieurs boutiques : le nom en haut ouvre la liste pour passer de l'une à l'autre.
  const severalShops = shopCount > 1;
  // Le profil de la boutique est au patron : l'employé ouvre « Mes boutiques ».
  const headerHref = severalShops || role !== "owner" ? "/shops" : "/shop-profile";
  return (
    <Screen
      title={shop.name}
      speech={t("home.speech", { amount: formatAmount(today.profit), debts: formatAmount(debts.total) })}
      header={
        <Tap
          accessibilityRole="button"
          accessibilityLabel={severalShops ? `${shop.name}, ${t("shops.switch")}` : shop.name}
          onPress={() => router.push(headerHref)}
          style={[styles.row, { flex: 1, gap: 12 }]}
          testID="home-header"
        >
          {shop.logo ? (
            <Image source={{ uri: shop.logo }} style={[styles.logo, { backgroundColor: theme.colors.surface }]} />
          ) : (
            <View style={[styles.logo, { backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center" }]}>
              <AppText variant="bodyLg" style={{ color: WHITE, fontFamily: "Inter_700Bold" }}>
                {initials(shop.name)}
              </AppText>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <AppText variant="bodySm" color="textSecondary" numberOfLines={1}>
              {greeting ? `${t("home.hello")} ${greeting} 👋` : `${t("home.hello")} 👋`}
            </AppText>
            <View style={[styles.row, { gap: 4 }]}>
              <AppText variant="h2" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>
                {shop.name}
              </AppText>
              {severalShops ? <ChevronDown size={22} color={theme.colors.textSecondary} strokeWidth={2.4} /> : null}
            </View>
          </View>
        </Tap>
      }
    >
      {order.map((key) => (sections[key] ? <View key={key}>{sections[key]}</View> : null))}
    </Screen>
  );
}

/** La grande carte verte, inspirée des cartes « solde » des applications de paiement. */
function BalanceCard({
  profit,
  sales,
  expenses,
  yesterday,
  salesOnly,
}: {
  profit: number;
  sales: number;
  expenses: number;
  yesterday: number;
  /** Vendeur : les ventes du jour à la place du bénéfice. */
  salesOnly?: boolean;
}) {
  const { t } = useTranslation();
  const bi = useBilingual();
  const hidden = useSettings((s) => s.hideAmounts);
  const setHidden = useSettings((s) => s.setHideAmounts);
  const earned = bi(salesOnly ? "home.sold_today" : "home.earned_today");
  const change = salesOnly ? null : profitChange(profit, yesterday);
  const go = (href: Href) => () => router.push(href);
  const shownProfit = useCountUp(salesOnly ? sales : profit);

  return (
    <View style={styles.card} testID="card-profit">
      <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 100">
        <Defs>
          <LinearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#1E9A5C" />
            <Stop offset="0.55" stopColor={BRAND.primary} />
            <Stop offset="1" stopColor={DEEP} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill="url(#g)" />
        <Circle cx="100" cy="0" r="42" fill="rgba(255,255,255,0.07)" />
        <Circle cx="92" cy="100" r="26" fill="rgba(255,255,255,0.05)" />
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
        <Tap
          accessibilityRole="button"
          accessibilityLabel={hidden ? t("home.show_amount") : t("home.hide_amount")}
          hitSlop={10}
          onPress={() => setHidden(!hidden)}
          style={styles.eye}
          testID="toggle-amount"
        >
          {hidden ? <EyeOff size={18} color={WHITE} /> : <Eye size={18} color={WHITE} />}
        </Tap>
      </View>

      <AppText variant="amountXl" style={{ color: WHITE, marginTop: 6 }} testID="profit-amount" numberOfLines={1} adjustsFontSizeToFit>
        {hidden ? "•••••• F" : formatAmount(shownProfit)}
      </AppText>

      <View style={[styles.row, { gap: 8, flexWrap: "wrap", marginTop: 6 }]}>
        {change ? (
          <View
            style={[styles.pill, { backgroundColor: WHITE }]}
            testID="profit-change"
          >
            {change.up ? <TrendingUp size={14} color={BRAND.primary} /> : <TrendingDown size={14} color={BRAND.text} />}
            <AppText variant="caption" style={{ color: change.up ? BRAND.primary : BRAND.text, fontFamily: "Inter_600SemiBold" }}>
              {`${change.up ? "+" : "−"}${t("home.vs_yesterday", { percent: change.percent })}`}
            </AppText>
          </View>
        ) : null}
        {hidden || change || salesOnly ? null : (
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
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label.secondary ? `${label.primary}, ${label.secondary}` : label.primary}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.action, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.actionCircle, { backgroundColor: highlight ? LIME : "rgba(255,255,255,0.15)" }]}>
        <Icon size={24} color={highlight ? BRAND.primary : WHITE} strokeWidth={2.4} />
      </View>
      <AppText variant="caption" align="center" numberOfLines={2} style={{ color: WHITE }}>
        {label.primary}
      </AppText>
      {label.secondary ? (
        <AppText variant="caption" align="center" numberOfLines={2} style={{ color: SOFT_WHITE, fontSize: 11, lineHeight: 14 }}>
          {label.secondary}
        </AppText>
      ) : null}
    </Tap>
  );
}

/** Petite tuile chiffrée (ventes, dépenses, à recouvrer), comme les compteurs des maquettes. */
function StatTile({ icon: Icon, tone, soft, label, value, onPress, testID }: {
  icon: LucideIcon;
  tone: keyof Colors;
  soft: keyof Colors;
  label: string;
  value: string;
  onPress?: () => void;
  testID: string;
}) {
  const theme = useTheme();
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${label} : ${value}`}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.tile, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") }]}
    >
      <View style={[styles.tileIcon, { backgroundColor: theme.colors[soft] }]}>
        <Icon size={16} color={theme.colors[tone]} strokeWidth={2.4} />
      </View>
      <AppText variant="bodyMd" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: "Inter_700Bold", letterSpacing: -0.3 }}>
        {value}
      </AppText>
      <AppText variant="caption" color="textSecondary" numberOfLines={1}>
        {label}
      </AppText>
    </Tap>
  );
}

function SectionHeader({ title, subtitle, icon: Icon, onSeeAll }: { title: string; subtitle?: string; icon?: LucideIcon; onSeeAll: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${t("home.see_all")}`}
      onPress={onSeeAll}
      style={[styles.row, { gap: 8 }]}
    >
      {Icon ? <Icon size={20} color={theme.colors.text} /> : null}
      <View style={{ flex: 1 }}>
        <AppText variant="h2">
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="caption" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <AppText variant="bodySm" color="textSecondary" style={styles.semi}>
        {t("home.see_all")}
      </AppText>
      <ChevronRight size={16} color={theme.colors.textSecondary} />
    </Tap>
  );
}

type Todo = { key: string; icon: LucideIcon; tone: keyof Colors; soft: keyof Colors; title: string; hint?: string; href: Href };

/**
 * « À faire aujourd'hui » : les alertes de la journée réunies dans une seule carte (caisse à
 * fermer, clients en retard, stock bas, le conseil santé le plus urgent). Rien à faire : on le dit.
 */
function TodoCard({
  orders,
  closingDue,
  late,
  lowStock,
  restock,
  health,
  monthly,
  expiring,
  margins,
}: {
  orders: number;
  closingDue: boolean;
  late: number;
  lowStock: number;
  /** null : le vendeur (pas de liste de réassort) ; l'alerte de stock bas reste. */
  restock: number | null;
  health: Health | null;
  /** Mois dont le bilan est prêt et pas encore vu (du 1er au 7). */
  monthly: string | null;
  /** Produits qui périment bientôt (patron et gérant). */
  expiring: number;
  margins: number;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const items: Todo[] = [];
  if (monthly)
    items.push({ key: "monthly", icon: CalendarCheck, tone: "primary", soft: "primarySoft", title: t("monthly.home_todo", { month: monthLabel(monthly, (k, v) => t(k, v ?? {})) }), hint: t("monthly.home_todo_hint"), href: "/monthly" });
  if (orders > 0)
    items.push({ key: "orders", icon: ShoppingBag, tone: "danger", soft: "dangerSoft", title: t("home.todo_orders", { count: orders }), hint: t("home.todo_orders_hint"), href: "/orders" });
  if (closingDue)
    items.push({ key: "closing", icon: Vault, tone: "primary", soft: "primarySoft", title: t("closing.home_reminder"), hint: t("closing.home_reminder_hint"), href: "/cash-closing" });
  if (late > 0)
    items.push({ key: "late", icon: HandCoins, tone: "danger", soft: "dangerSoft", title: t("home.todo_late", { count: late }), hint: t("home.todo_late_hint"), href: "/reminders" });
  if (expiring > 0)
    items.push({ key: "expiry", icon: CalendarClock, tone: "danger", soft: "dangerSoft", title: t("expiry.home_todo", { count: expiring }), hint: t("expiry.home_todo_hint"), href: "/expiry" });
  if (margins > 0)
    items.push({ key: "margins", icon: TrendingDown, tone: "danger", soft: "dangerSoft", title: t("prices.home_todo", { count: margins }), hint: t("prices.home_todo_hint"), href: "/prices" });
  if (restock !== null && restock > 0)
    items.push({ key: "restock", icon: CircleAlert, tone: "accentText", soft: "accentSoft", title: t("home.todo_restock", { count: restock }), hint: t("home.todo_restock_hint"), href: "/restock" });
  else if (restock === null && lowStock > 0)
    items.push({ key: "low-stock", icon: CircleAlert, tone: "accentText", soft: "accentSoft", title: t("home.low_stock", { count: lowStock }), hint: t("home.todo_stock_hint"), href: "/stock" });
  // Le conseil santé, seulement s'il est mauvais et ne répète pas une ligne déjà là.
  const tip = health?.tip;
  const covered = { cash: closingDue, debts: late > 0, stock: lowStock > 0 || (restock ?? 0) > 0 } as Record<string, boolean>;
  if (tip && tip.status === "bad" && !covered[tip.key])
    items.push({ key: "health-tip", icon: HEALTH_ICON[tip.key], tone: "danger", soft: "dangerSoft", title: healthMessage(t, tip), href: HEALTH_ACTION[tip.key] });

  const score = health?.score ?? null;
  return (
    <View style={[styles.panel, { gap: 4, paddingVertical: 12, backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]} testID="home-todo">
      <View style={[styles.row, { gap: 8, marginBottom: 4 }]}>
        <AppText variant="bodyLg" accessibilityRole="header" style={[styles.bold, { flex: 1 }]}>
          {t("home.todo_title")}
        </AppText>
        {score !== null && health ? (
          <Tap
            testID="home-health"
            accessibilityRole="button"
            accessibilityLabel={`${t("health.title")}, ${score} / 100${health.level ? `, ${t(`health.level_${health.level}`)}` : ""}`}
            onPress={() => router.push("/health")}
            hitSlop={8}
            style={[styles.row, styles.healthChip, { backgroundColor: theme.colors.surfaceMuted }]}
          >
            <View style={[styles.dot, { backgroundColor: score >= 70 ? theme.colors.primary : score >= 40 ? theme.colors.accent : theme.colors.danger }]} />
            <AppText variant="caption" style={styles.semi}>
              {`${t("home.health_short")} ${score}/100`}
            </AppText>
            <ChevronRight size={14} color={theme.colors.textSecondary} />
          </Tap>
        ) : null}
      </View>
      {items.length === 0 ? (
        <View style={[styles.row, { gap: 10, paddingVertical: 6 }]} testID="home-todo-empty">
          <CheckCircle2 size={22} color={theme.colors.primary} />
          <AppText variant="bodyMd" color="textSecondary" style={{ flex: 1 }}>
            {t("home.todo_none")}
          </AppText>
        </View>
      ) : (
        items.map((item, i) => (
          <Tap
            key={item.key}
            testID={`home-${item.key}`}
            accessibilityRole="button"
            accessibilityLabel={item.hint ? `${item.title}. ${item.hint}` : item.title}
            onPress={() => router.push(item.href)}
            style={({ pressed }) => [
              styles.row,
              {
                gap: 12,
                paddingVertical: 10,
                opacity: pressed ? 0.7 : 1,
                borderTopWidth: i === 0 ? 0 : StyleSheet.hairlineWidth,
                borderTopColor: theme.colors.border,
              },
            ]}
          >
            <View style={[styles.iconCircle, { backgroundColor: theme.colors[item.soft] }]}>
              <item.icon size={18} color={theme.colors[item.tone]} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText variant="bodyMd" style={styles.semi} numberOfLines={2}>
                {item.title}
              </AppText>
              {item.hint ? (
                <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                  {item.hint}
                </AppText>
              ) : null}
            </View>
            <ChevronRight size={18} color={theme.colors.textSecondary} />
          </Tap>
        ))
      )}
    </View>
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
  customers,
}: {
  total: number;
  customers: { customerId: string; name: string; remaining: number; late: boolean }[];
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  const colors = avatarColors(theme);
  return (
    <View style={{ gap: 10 }} testID="card-debts">
      <SectionHeader title={t("home.debtors_title")} onSeeAll={() => router.navigate("/debts")} />
      <View style={[styles.panel, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
        <AppText variant="caption" color="textSecondary" testID="debts-total" accessibilityLabel={`${t("home.debts_to_collect")} : ${formatAmount(total)}`}>
          {`${t("home.debts_to_collect")} · ${formatAmount(total)}`}
        </AppText>
        {customers.length === 0 ? (
          <AppText variant="bodySm" color="textSecondary">
            {t("home.no_debts")}
          </AppText>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingRight: 4 }}>
            {customers.slice(0, 10).map((c, i) => {
              const color = colors[i % colors.length]!;
              return (
                <Tap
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
                </Tap>
              );
            })}
          </ScrollView>
        )}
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
      <View style={{ gap: 8 }}>
        {sales.length === 0 ? (
          <View style={[styles.panel, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
            <AppText variant="bodySm" color="textSecondary">
              {t("home.no_sales_today")}
            </AppText>
          </View>
        ) : (
          sales.slice(0, 3).map((s) => (
            <Tap
              key={s.id}
              accessibilityRole="button"
              onPress={() => router.push({ pathname: "/receipt/[saleId]", params: { saleId: s.id } })}
              style={({ pressed }) => [
                styles.row,
                styles.saleRow,
                { backgroundColor: theme.colors.surface, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") },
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
            </Tap>
          ))
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  semi: { fontFamily: "Inter_600SemiBold" },
  bold: { fontFamily: "Inter_700Bold" },
  healthChip: { gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  card: { borderRadius: 30, padding: 20, overflow: "hidden", backgroundColor: BRAND.primary },
  logo: { width: 46, height: 46, borderRadius: 23, overflow: "hidden" },
  iconCircle: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  tile: { flex: 1, borderRadius: 20, padding: 12, gap: 6 },
  tileIcon: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  saleRow: { gap: 12, padding: 12, borderRadius: 20 },
  eye: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.15)" },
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
