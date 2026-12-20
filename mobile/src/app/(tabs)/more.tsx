import { router } from "expo-router";
import {
  Award,
  BookOpen,
  Building2,
  ChevronRight,
  Crown,
  DoorOpen,
  FileText,
  Gift,
  Gauge,
  HandCoins,
  HeartPulse,
  MapPin,
  Megaphone,
  RefreshCw,
  Settings,
  ClipboardList,
  PackageSearch,
  ReceiptText,
  ShoppingBag,
  Store,
  Truck,
  UserCog,
  Users,
  Vault,
  CalendarCheck,
  CalendarClock,
  Tags,
  Target,
} from "lucide-react-native";
import { Alert, Image, View } from "react-native";

import { AppText, Card, ListRow, MenuGrid, MenuList, Screen, Tap } from "@/components";
import { useExpiryAlerts } from "@/data/expiry";
import { useMarginAlerts } from "@/data/priceChanges";
import { useShops } from "@/data/shops";
import { isPremium } from "@/domain/subscription";
import { useTranslation } from "@/i18n";
import { useNewOrdersCount } from "@/data/shopOrders";
import { useCan, useRole } from "@/store/role";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";
import { useSubscription } from "@/store/subscription";
import { useSyncState } from "@/store/sync";
import { syncNow } from "@/sync/controller";
import { useTheme } from "@/theme";

/**
 * Écran 20 · Plus : tout le reste de l'application en tuiles (une icône, un mot), rangées
 * par usage. Les réglages ont leur propre écran.
 */
export default function MoreScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const shop = useSession((s) => s.shop);
  const shopCount = useShops().length;
  const language = useSettings((s) => s.language);
  const premium = useSubscription((s) => isPremium(s.sub));
  const role = useRole();
  const owner = role === "owner";
  const seesReports = useCan("reports");
  const newOrders = useNewOrdersCount();
  const expiring = useExpiryAlerts(shop?.id ?? "").length;
  const marginDrops = useMarginAlerts(shop?.id ?? "").alerts.length;
  const go = (href: Parameters<typeof router.push>[0]) => () => router.push(href);

  const provider = profile?.authProviders[0] ?? "phone";

  const confirmLeave = (shopId: string, name: string) =>
    Alert.alert(t("staff.leave_title", { shop: name }), t("staff.leave_text"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("staff.leave"),
        style: "destructive",
        onPress: () =>
          void useSession
            .getState()
            .leaveShop(shopId)
            .then(() => router.dismissTo("/"))
            .catch(() => Alert.alert(t("staff.leave"), t("staff.error_need_internet"))),
      },
    ]);

  return (
    <Screen title={t("more.title")} speech={t("more.title")}>
      <Card testID={owner ? "row-shop-profile" : "row-profile"} onPress={go(owner ? "/shop-profile" : "/shops")} accessibilityLabel={shop?.name} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        {shop?.logo ? (
          <Image source={{ uri: shop.logo }} style={{ width: 56, height: 56, borderRadius: 28 }} />
        ) : profile?.avatarUrl ? (
          <Image source={{ uri: profile.avatarUrl }} style={{ width: 56, height: 56, borderRadius: 28 }} />
        ) : (
          <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: theme.colors.primary, alignItems: "center", justifyContent: "center" }}>
            <AppText variant="h2" color="onPrimary">
              {(profile?.fullName ?? shop?.name ?? "?").slice(0, 1).toUpperCase()}
            </AppText>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }} numberOfLines={1}>
            {profile?.fullName ?? profile?.phone ?? ""}
          </AppText>
          <AppText variant="bodySm" color="textSecondary" numberOfLines={1}>
            {owner ? shop?.name : t("staff.role_at", { role: t(`staff.role_${role}`), shop: shop?.name ?? "" })}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {t("more.connected_with", { provider: t(`more.provider_${provider}`) })}
          </AppText>
        </View>
        <ChevronRight size={20} color={theme.colors.textSecondary} />
      </Card>

      {/* Abonnement : carte verte mise en avant, comme « Passer au Pro » des maquettes. */}
      {owner ? (
        <Tap
          testID="row-subscription"
          accessibilityRole="button"
          accessibilityLabel={`${t("more.subscription")}, ${premium ? t("subscription.premium") : t("subscription.free")}`}
          onPress={go("/subscription")}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            padding: 16,
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.primary,
            opacity: pressed ? 0.9 : 1,
          })}
        >
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" }}>
            <Crown size={22} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="bodyLg" color="onPrimary" style={{ fontFamily: "Inter_700Bold" }}>
              {t("more.subscription")}
            </AppText>
            <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.75 }}>
              {premium ? t("subscription.premium") : t("more.premium_pitch")}
            </AppText>
          </View>
          <ChevronRight size={20} color={theme.colors.onPrimary} />
        </Tap>
      ) : null}

      <MenuGrid
        title={t("more.manage")}
        testID="more-manage"
        items={[
          { key: "reports", icon: FileText, label: t("more.tile_reports"), tone: "blue", onPress: go("/reports"), hidden: !seesReports },
          { key: "closing", icon: Vault, label: t("more.tile_closing"), tone: "green", onPress: go("/cash-closing") },
          { key: "monthly", icon: CalendarCheck, label: t("more.tile_monthly"), tone: "orange", onPress: go("/monthly"), hidden: !seesReports },
          { key: "goal", icon: Target, label: t("more.tile_goal"), tone: "green", onPress: go("/goal"), hidden: !seesReports },
          { key: "health", icon: HeartPulse, label: t("more.tile_health"), tone: "red", onPress: go("/health"), hidden: !seesReports },
          { key: "invoices", icon: ReceiptText, label: t("more.tile_invoices"), tone: "green", onPress: go("/invoices"), hidden: !seesReports },
          { key: "expiry", icon: CalendarClock, label: t("more.tile_expiry"), tone: "red", onPress: go("/expiry"), hidden: !seesReports, badge: expiring > 0 ? String(expiring) : undefined },
          { key: "prices", icon: Tags, label: t("more.tile_prices"), tone: "orange", onPress: go("/prices"), hidden: !seesReports, badge: marginDrops > 0 ? String(marginDrops) : undefined },
          { key: "restock", icon: PackageSearch, label: t("more.tile_restock"), tone: "blue", onPress: go("/restock"), hidden: !seesReports },
          { key: "suppliers", icon: Truck, label: t("more.suppliers"), tone: "orange", onPress: go("/supplier"), hidden: !seesReports },
          {
            key: "employees",
            icon: UserCog,
            label: t("staff.title"),
            tone: "blue",
            onPress: go("/employees"),
            badge: premium ? undefined : t("subscription.premium"),
            hidden: !owner,
          },
          {
            key: "shops",
            icon: Building2,
            label: t("shops.title"),
            tone: "green",
            onPress: go("/shops"),
            badge: shopCount > 1 ? String(shopCount) : undefined,
          },
        ]}
      />

      <MenuGrid
        title={t("more.sell_more")}
        testID="more-sell"
        items={[
          {
            key: "online-shop",
            icon: Store,
            label: t("more.tile_online_shop"),
            tone: "green",
            onPress: go("/online-shop"),
            badge: shop?.isPublic ? t("more.on") : undefined,
            hidden: !owner,
          },
          {
            key: "orders",
            icon: ClipboardList,
            label: t("more.tile_orders"),
            tone: "orange",
            onPress: go("/orders"),
            badge: newOrders > 0 ? String(newOrders) : shop?.acceptsOrders && shop.isPublic ? t("more.on") : undefined,
            hidden: !owner && !(shop?.acceptsOrders && shop.isPublic),
          },
          {
            key: "loyalty",
            icon: Gift,
            label: t("more.tile_loyalty"),
            tone: "red",
            onPress: go("/loyalty"),
            badge: shop?.loyaltyEvery ? t("more.on") : undefined,
            hidden: !owner,
          },
          { key: "broadcast", icon: Megaphone, label: t("more.tile_broadcast"), tone: "blue", onPress: go("/broadcast"), hidden: !seesReports },
          { key: "marketplace", icon: ShoppingBag, label: t("more.marketplace"), tone: "orange", onPress: go("/marketplace") },
          { key: "directory", icon: MapPin, label: t("more.directory"), tone: "blue", onPress: go("/directory") },
          { key: "group-orders", icon: Users, label: t("more.group_orders"), tone: "red", onPress: go("/group-orders"), hidden: !seesReports },
        ]}
      />

      <MenuGrid
        title={t("more.grow")}
        testID="more-grow"
        items={[
          { key: "tontine", icon: HandCoins, label: t("more.tontine"), tone: "orange", onPress: go("/tontine"), hidden: !owner },
          { key: "trust", icon: Gauge, label: t("more.tile_trust"), tone: "blue", onPress: go("/trust-score"), hidden: !owner },
          { key: "trainings", icon: BookOpen, label: t("more.tile_trainings"), tone: "green", onPress: go("/trainings") },
          { key: "badges", icon: Award, label: t("more.badges"), tone: "red", onPress: go("/badges") },
        ]}
      />

      <MenuList>
        <ListRow testID="row-settings" icon={Settings} label={t("more.settings")} value={language ? t(`language.${language}`) : undefined} onPress={go("/settings")} />
        <SyncRow last={owner || !shop} />
        {!owner && shop ? <ListRow testID="row-leave" icon={DoorOpen} label={t("staff.leave")} danger onPress={() => confirmLeave(shop.id, shop.name)} last /> : null}
      </MenuList>
    </Screen>
  );
}

/** Synchronisation : dernière heure, et la relancer d'un geste. */
function SyncRow({ last }: { last?: boolean }) {
  const { t } = useTranslation();
  const lastSyncAt = useSyncState((s) => s.lastSyncAt);
  const syncing = useSyncState((s) => s.phase === "syncing");
  const time = lastSyncAt ? new Date(lastSyncAt).toLocaleTimeString("fr-SN", { hour: "2-digit", minute: "2-digit" }) : null;
  return (
    <ListRow
      testID="row-sync"
      icon={RefreshCw}
      label={syncing ? t("more.syncing") : t("more.sync_now")}
      value={time ? t("more.synced_at", { time }) : undefined}
      onPress={() => void syncNow()}
      last={last}
    />
  );
}
