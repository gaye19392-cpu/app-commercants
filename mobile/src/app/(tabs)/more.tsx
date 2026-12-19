import { router } from "expo-router";
import {
  Award,
  Bell,
  BookOpen,
  Building2,
  ChevronRight,
  Crown,
  DoorOpen,
  Download,
  FileText,
  Fingerprint,
  Gauge,
  HandCoins,
  HeartPulse,
  IdCard,
  Languages,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Store,
  SunMoon,
  Trash2,
  Truck,
  UserCog,
  Users,
  Vault,
  Wifi,
} from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { Alert, Image, Linking, View } from "react-native";

import { AppText, Button, Card, ListRow, OptionSheet, Screen, Tap } from "@/components";
import { applyLanguage, useTranslation } from "@/i18n";
import { config } from "@/lib/config";
import { exportMyData } from "@/lib/exportData";
import { enablePush, type PushResult } from "@/lib/notifications";
import { isPremium } from "@/domain/subscription";
import { useShops } from "@/data/shops";
import { useCan, useRole } from "@/store/role";
import { useSession } from "@/store/session";
import { useSettings, type ColorSchemePref, type Language, type UsageMode } from "@/store/settings";
import { useSubscription } from "@/store/subscription";
import { useSyncState } from "@/store/sync";
import { syncNow } from "@/sync/controller";
import { useTheme } from "@/theme";

type Sheet = "language" | "usage" | "theme" | null;

/** Écran 20 · Plus et réglages. */
export default function MoreScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const profile = useSession((s) => s.profile);
  const shop = useSession((s) => s.shop);
  const shopCount = useShops().length;
  const settings = useSettings();
  const lastSyncAt = useSyncState((s) => s.lastSyncAt);
  const syncing = useSyncState((s) => s.phase === "syncing");
  const [sheet, setSheet] = useState<Sheet>(null);
  const premium = useSubscription((s) => isPremium(s.sub));
  const [exporting, setExporting] = useState(false);
  const [pushState, setPushState] = useState<PushResult | null>(null);
  const role = useRole();
  const owner = role === "owner";
  const seesReports = useCan("reports");
  const runExport = async () => {
    setExporting(true);
    try {
      const { source } = await exportMyData();
      if (source === "phone") Alert.alert(t("more.export"), t("more.export_local"));
    } catch {
      Alert.alert(t("more.export"), t("common.error_generic"));
    } finally {
      setExporting(false);
    }
  };

  const provider = profile?.authProviders[0] ?? "phone";
  const languageLabel = settings.language ? t(`language.${settings.language}`) : "";
  const themeLabel = t(`more.theme_${settings.colorScheme}`);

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

  const confirmSignOut = () =>
    Alert.alert(t("more.sign_out"), t("more.sign_out_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("more.sign_out"), style: "destructive", onPress: () => void useSession.getState().signOut() },
    ]);

  return (
    <Screen title={t("more.title")} speech={t("more.title")}>
      <Card onPress={() => router.push(owner ? "/shop-profile" : "/shops")} accessibilityLabel={shop?.name} style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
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

      {/* Abonnement : carte sombre mise en avant, comme « Passer au Pro » des maquettes. */}
      {owner ? (
      <Tap
        testID="row-subscription"
        accessibilityRole="button"
        accessibilityLabel={`${t("more.subscription")}, ${premium ? t("subscription.premium") : t("subscription.free")}`}
        onPress={() => router.push("/subscription")}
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
          <AppText variant="bodySm" color="onPrimary" style={{ opacity: 0.7 }}>
            {premium ? t("subscription.premium") : t("subscription.free")}
          </AppText>
        </View>
        <ChevronRight size={20} color={theme.colors.onPrimary} />
      </Tap>
      ) : null}

      <Group title={t("more.my_business")}>
        <ListRow
          testID="row-shops"
          icon={Building2}
          label={t("shops.title")}
          value={shopCount > 1 ? t("shops.count", { count: shopCount }) : undefined}
          onPress={() => router.push("/shops")}
        />
        {owner ? (
          <ListRow
            testID="row-employees"
            icon={UserCog}
            label={t("staff.title")}
            value={premium ? undefined : t("subscription.premium")}
            onPress={() => router.push("/employees")}
          />
        ) : null}
        {owner ? <ListRow testID="row-shop-profile" icon={IdCard} label={t("shop_profile.open")} onPress={() => router.push("/shop-profile")} /> : null}
        {seesReports ? <ListRow testID="row-reports" icon={FileText} label={t("reports.open")} onPress={() => router.push("/reports")} /> : null}
        {seesReports ? <ListRow testID="row-health" icon={HeartPulse} label={t("health.open")} onPress={() => router.push("/health")} /> : null}
        <ListRow testID="row-closing" icon={Vault} label={t("closing.open")} onPress={() => router.push("/cash-closing")} />
        {!owner && shop ? <ListRow testID="row-leave" icon={DoorOpen} label={t("staff.leave")} danger onPress={() => confirmLeave(shop.id, shop.name)} /> : null}
        {seesReports ? <ListRow testID="row-suppliers" icon={Truck} label={t("more.suppliers")} onPress={() => router.push("/supplier")} /> : null}
        {owner ? (
          <ListRow testID="row-online-shop" icon={Store} label={t("more.online_shop")} value={shop?.isPublic ? t("more.enabled") : undefined} onPress={() => router.push("/online-shop")} />
        ) : null}
        <ListRow testID="row-marketplace" icon={ShoppingBag} label={t("more.marketplace")} onPress={() => router.push("/marketplace")} />
        <ListRow testID="row-directory" icon={MapPin} label={t("more.directory")} onPress={() => router.push("/directory")} last />
      </Group>

      <Group title={t("more.services")}>
        {owner ? <ListRow testID="row-tontine" icon={HandCoins} label={t("more.tontine")} onPress={() => router.push("/tontine")} /> : null}
        {owner ? <ListRow testID="row-trust" icon={Gauge} label={t("more.trust_score")} onPress={() => router.push("/trust-score")} /> : null}
        {seesReports ? (
          <ListRow testID="row-group-orders" icon={Users} label={t("more.group_orders")} onPress={() => router.push("/group-orders")} />
        ) : null}
        <ListRow testID="row-trainings" icon={BookOpen} label={t("more.trainings")} onPress={() => router.push("/trainings")} />
        <ListRow testID="row-badges" icon={Award} label={t("more.badges")} onPress={() => router.push("/badges")} last />
      </Group>

      <Group title={t("more.settings")}>
        <ListRow testID="row-language" icon={Languages} label={t("more.language")} value={languageLabel} onPress={() => setSheet("language")} />
        <ListRow icon={Smartphone} label={t("more.usage_mode")} value={t(`usageMode.${settings.usageMode}`)} onPress={() => setSheet("usage")} />
        <ListRow icon={SunMoon} label={t("more.theme")} value={themeLabel} onPress={() => setSheet("theme")} />
        <ListRow
          icon={Fingerprint}
          label={t("pin.biometrics")}
          toggle={{ value: settings.biometricsEnabled, onChange: settings.setBiometricsEnabled }}
        />
        <ListRow
          testID="row-notifications"
          icon={Bell}
          label={t("more.notifications")}
          value={pushState === "enabled" ? t("more.enabled") : pushState === "denied" ? t("more.notif_denied") : undefined}
          onPress={() =>
            void enablePush().then((r) => {
              setPushState(r);
              if (r === "denied") void Linking.openSettings();
              if (r === "unavailable") Alert.alert(t("more.notifications"), t("more.notif_unavailable"));
            })
          }
        />
        <ListRow icon={Wifi} label={t("more.wifi_only")} toggle={{ value: settings.wifiOnlySync, onChange: settings.setWifiOnlySync }} />
        <ListRow icon={ShieldCheck} label={t("more.privacy")} onPress={() => router.push("/privacy")} />
        <ListRow testID="row-export" icon={Download} label={t("more.export")} value={exporting ? t("more.exporting") : undefined} onPress={() => void runExport()} />
        <ListRow testID="row-delete" icon={Trash2} label={t("more.delete_account")} danger onPress={() => router.push("/delete-account")} last />
      </Group>

      <Button
        variant="soft"
        icon={RefreshCw}
        label={t("more.sync_now")}
        loading={syncing}
        onPress={() => void syncNow()}
      />
      {lastSyncAt ? (
        <AppText variant="caption" color="textSecondary" align="center">
          {t("more.last_sync", { time: new Date(lastSyncAt).toLocaleTimeString("fr-SN", { hour: "2-digit", minute: "2-digit" }) })}
        </AppText>
      ) : null}
      <Button variant="ghost" icon={LogOut} label={t("more.sign_out")} onPress={confirmSignOut} />
      <AppText variant="caption" color="textSecondary" align="center">
        {t("more.version", { version: config.appVersion })}
      </AppText>

      <OptionSheet<Language>
        visible={sheet === "language"}
        title={t("more.language")}
        value={settings.language ?? "fr"}
        options={(["fr", "wo", "both"] as const).map((v) => ({ value: v, label: t(`language.${v}`) }))}
        onChange={(v) => {
          settings.setLanguage(v);
          applyLanguage(v);
          useSession.getState().updatePreferences({});
        }}
        onClose={() => setSheet(null)}
      />
      <OptionSheet<UsageMode>
        visible={sheet === "usage"}
        title={t("more.usage_mode")}
        value={settings.usageMode}
        options={(["icons", "voice", "text"] as const).map((v) => ({ value: v, label: t(`usageMode.${v}`) }))}
        onChange={(v) => useSession.getState().updatePreferences({ usageMode: v })}
        onClose={() => setSheet(null)}
      />
      <OptionSheet<ColorSchemePref>
        visible={sheet === "theme"}
        title={t("more.theme")}
        value={settings.colorScheme}
        options={(["system", "light", "dark"] as const).map((v) => ({ value: v, label: t(`more.theme_${v}`) }))}
        onChange={settings.setColorScheme}
        onClose={() => setSheet(null)}
      />
    </Screen>
  );
}

/** Groupe de réglages : petit titre gris au-dessus d'une carte blanche. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <AppText variant="caption" color="textSecondary" style={{ textTransform: "uppercase", letterSpacing: 0.8, paddingHorizontal: 4 }}>
        {title}
      </AppText>
      <Card style={{ paddingVertical: 2 }}>{children}</Card>
    </View>
  );
}
