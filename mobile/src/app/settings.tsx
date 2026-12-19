import { router } from "expo-router";
import { Bell, Download, Fingerprint, Languages, LogOut, ShieldCheck, Smartphone, SunMoon, Trash2, Wifi } from "lucide-react-native";
import { useState } from "react";
import { Alert, Linking } from "react-native";

import { AppText, Button, ListRow, MenuList, OptionSheet, Screen } from "@/components";
import { applyLanguage, useTranslation } from "@/i18n";
import { config } from "@/lib/config";
import { exportMyData } from "@/lib/exportData";
import { enablePush, type PushResult } from "@/lib/notifications";
import { useSession } from "@/store/session";
import { useSettings, type ColorSchemePref, type Language, type UsageMode } from "@/store/settings";

type Sheet = "language" | "usage" | "theme" | null;

/** Réglages : langue, affichage, sécurité, synchronisation, données et compte. */
export default function SettingsScreen() {
  const { t } = useTranslation();
  const settings = useSettings();
  const [sheet, setSheet] = useState<Sheet>(null);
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

  const confirmSignOut = () =>
    Alert.alert(t("more.sign_out"), t("more.sign_out_confirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("more.sign_out"), style: "destructive", onPress: () => void useSession.getState().signOut() },
    ]);

  const languageLabel = settings.language ? t(`language.${settings.language}`) : "";
  return (
    <Screen title={t("more.settings")} back speech={t("more.settings")}>
      <MenuList title={t("more.display")}>
        <ListRow testID="row-language" icon={Languages} label={t("more.language")} value={languageLabel} onPress={() => setSheet("language")} />
        <ListRow icon={Smartphone} label={t("more.usage_mode")} value={t(`usageMode.${settings.usageMode}`)} onPress={() => setSheet("usage")} />
        <ListRow icon={SunMoon} label={t("more.theme")} value={t(`more.theme_${settings.colorScheme}`)} onPress={() => setSheet("theme")} last />
      </MenuList>

      <MenuList title={t("more.phone_section")}>
        <ListRow icon={Fingerprint} label={t("pin.biometrics")} toggle={{ value: settings.biometricsEnabled, onChange: settings.setBiometricsEnabled }} />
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
        <ListRow icon={Wifi} label={t("more.wifi_only")} toggle={{ value: settings.wifiOnlySync, onChange: settings.setWifiOnlySync }} last />
      </MenuList>

      <MenuList title={t("more.data_section")}>
        <ListRow icon={ShieldCheck} label={t("more.privacy")} onPress={() => router.push("/privacy")} />
        <ListRow testID="row-export" icon={Download} label={t("more.export")} value={exporting ? t("more.exporting") : undefined} onPress={() => void runExport()} />
        <ListRow testID="row-delete" icon={Trash2} label={t("more.delete_account")} danger onPress={() => router.push("/delete-account")} last />
      </MenuList>

      <Button testID="sign-out" variant="ghost" icon={LogOut} label={t("more.sign_out")} onPress={confirmSignOut} />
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
