import { router } from "expo-router";
import {
  Award,
  Crown,
  BookOpen,
  FileText,
  IdCard,
  Gauge,
  HandCoins,
  LogOut,
  MapPin,
  RefreshCw,
  ShoppingBag,
  Store,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { Alert, Image, Linking, View } from "react-native";

import { AppText, Button, Card, ListRow, OptionSheet, Screen } from "@/components";
import { applyLanguage, useTranslation } from "@/i18n";
import { config } from "@/lib/config";
import { exportMyData } from "@/lib/exportData";
import { enablePush, type PushResult } from "@/lib/notifications";
import { isPremium } from "@/domain/subscription";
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
  const settings = useSettings();
  const lastSyncAt = useSyncState((s) => s.lastSyncAt);
  const syncing = useSyncState((s) => s.phase === "syncing");
  const [sheet, setSheet] = useState<Sheet>(null);
  const premium = useSubscription((s) => isPremium(s.sub));
  const [exporting, setExporting] = useState(false);
  const [pushState, setPushState] = useState<PushResult | null>(null);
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

  const confirmSignOut = () =>
    Alert.alert(t("more.sign_out"), t("more.sign_out_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("more.sign_out"), style: "destructive", onPress: () => void useSession.getState().signOut() },
    ]);

  return (
    <Screen title={t("more.title")} speech={t("more.title")}>
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        {shop?.logo ? (
          <Image source={{ uri: shop.logo }} style={{ width: 48, height: 48, borderRadius: 12 }} />
        ) : profile?.avatarUrl ? (
          <Image source={{ uri: profile.avatarUrl }} style={{ width: 48, height: 48, borderRadius: 24 }} />
        ) : (
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
            <AppText variant="h2" color="primary">
              {(profile?.fullName ?? shop?.name ?? "?").slice(0, 1).toUpperCase()}
            </AppText>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <AppText variant="bodyLg">{profile?.fullName ?? profile?.phone ?? ""}</AppText>
          <AppText variant="bodySm" color="textSecondary">
            {shop?.name}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {t("more.connected_with", { provider: t(`more.provider_${provider}`) })}
          </AppText>
        </View>
      </Card>

      <Card>
        <AppText variant="h2">{t("more.my_business")}</AppText>
        <ListRow testID="row-shop-profile" icon={IdCard} label={t("shop_profile.open")} onPress={() => router.push("/shop-profile")} />
        <ListRow testID="row-reports" icon={FileText} label={t("reports.open")} onPress={() => router.push("/reports")} />
        <ListRow testID="row-marketplace" icon={ShoppingBag} label={t("more.marketplace")} onPress={() => router.push("/marketplace")} />
        <ListRow testID="row-online-shop" icon={Store} label={t("more.online_shop")} value={shop?.isPublic ? t("more.enabled") : undefined} onPress={() => router.push("/online-shop")} />
        <ListRow testID="row-directory" icon={MapPin} label={t("more.directory")} onPress={() => router.push("/directory")} />
        <ListRow testID="row-tontine" icon={HandCoins} label={t("more.tontine")} onPress={() => router.push("/tontine")} />
        <ListRow testID="row-trust" icon={Gauge} label={t("more.trust_score")} onPress={() => router.push("/trust-score")} />
        <ListRow testID="row-subscription" icon={Crown} label={t("more.subscription")} value={premium ? t("subscription.premium") : t("subscription.free")} onPress={() => router.push("/subscription")} />
        <ListRow testID="row-group-orders" icon={Users} label={t("more.group_orders")} onPress={() => router.push("/group-orders")} />
        <ListRow testID="row-trainings" icon={BookOpen} label={t("more.trainings")} onPress={() => router.push("/trainings")} />
        <ListRow testID="row-badges" icon={Award} label={t("more.badges")} onPress={() => router.push("/badges")} />
      </Card>

      <Card>
        <AppText variant="h2">{t("more.settings")}</AppText>
        <ListRow testID="row-language" label={t("more.language")} value={languageLabel} onPress={() => setSheet("language")} />
        <ListRow label={t("more.usage_mode")} value={t(`usageMode.${settings.usageMode}`)} onPress={() => setSheet("usage")} />
        <ListRow label={t("more.theme")} value={themeLabel} onPress={() => setSheet("theme")} />
        <ListRow
          label={t("pin.biometrics")}
          toggle={{ value: settings.biometricsEnabled, onChange: settings.setBiometricsEnabled }}
        />
        <ListRow
          testID="row-notifications"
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
        <ListRow label={t("more.wifi_only")} toggle={{ value: settings.wifiOnlySync, onChange: settings.setWifiOnlySync }} />
        <ListRow label={t("more.privacy")} onPress={() => router.push("/privacy")} />
        <ListRow testID="row-export" label={t("more.export")} value={exporting ? t("more.exporting") : undefined} onPress={() => void runExport()} />
        <ListRow testID="row-delete" label={t("more.delete_account")} danger onPress={() => router.push("/delete-account")} />
      </Card>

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
