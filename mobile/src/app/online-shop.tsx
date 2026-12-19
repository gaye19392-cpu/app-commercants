import { ExternalLink, MapPin, MessageCircle, Store } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Linking, View } from "react-native";

import { AppText, Button, Card, ErrorText, ListRow, Notice, Screen } from "@/components";
import { ApiError } from "@/api";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { currentPosition } from "@/lib/location";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

/** Module 5 · Ma boutique en ligne : visibilité (avec consentement), lien à partager, position. */
export default function OnlineShopScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const info = useSession((s) => s.publicInfo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void useSession.getState().refreshPublicInfo().catch(() => undefined);
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(t(e instanceof ApiError && !e.retryable ? "common.error_generic" : "online.need_internet"));
    } finally {
      setBusy(false);
    }
  };

  const setVisible = (visible: boolean) => run(() => useSession.getState().updateShop({ is_public: visible }));
  const saveLocation = () =>
    run(async () => {
      const pos = await currentPosition();
      if (!pos) throw new Error("denied");
      await useSession.getState().updateShop({ latitude: pos.latitude, longitude: pos.longitude });
    }).catch(() => setError(t("online.location_denied")));
  const url = info?.url ?? null;
  const share = () =>
    url && Linking.openURL(`https://wa.me/?text=${encodeURIComponent(t("online.share_text", { name: shop.name, url }))}`);

  return (
    <Screen title={t("online.title")} back subtitle={null} speech={t("online.speech")}>
      <Card style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
        <Store size={28} color={theme.colors.primary} />
        <AppText style={{ flex: 1 }}>{t("online.intro")}</AppText>
      </Card>

      <Card>
        <ListRow
          testID="online-visible"
          label={t("online.visible")}
          toggle={{ value: shop.isPublic, onChange: (v) => void setVisible(v) }}
        />
        <AppText variant="bodySm" color="textSecondary" style={{ marginTop: 8 }}>{t("online.consent")}</AppText>
      </Card>

      {shop.isPublic ? (
        <Card testID="online-orders">
          <ListRow
            testID="online-accept-orders"
            label={t("online.accept_orders")}
            toggle={{ value: shop.acceptsOrders, onChange: (v) => void run(() => useSession.getState().updateShop({ accepts_orders: v })) }}
          />
          <AppText variant="bodySm" color="textSecondary" style={{ marginTop: 8 }}>{t("online.accept_orders_text")}</AppText>
        </Card>
      ) : null}

      {shop.isPublic && url ? (
        <Card tone="primarySoft" testID="online-link">
          <AppText variant="bodySm" color="primary">{t("online.link")}</AppText>
          <AppText variant="bodyMd" selectable style={{ fontFamily: "Inter_600SemiBold", marginVertical: 6 }}>{url}</AppText>
          <View style={{ gap: 8 }}>
            <Button testID="online-share" icon={MessageCircle} label={t("online.share")} onPress={() => void share()} />
            <Button variant="ghost" size="md" icon={ExternalLink} label={t("online.open")} onPress={() => void Linking.openURL(url)} />
          </View>
        </Card>
      ) : null}

      <Card>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <MapPin size={20} color={theme.colors.primary} />
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{t("online.directory_title")}</AppText>
        </View>
        <AppText variant="bodySm" color="textSecondary" style={{ marginVertical: 8 }}>{t("online.directory_text")}</AppText>
        {info?.hasLocation ? <Notice>{t("online.location_saved")}</Notice> : <AppText variant="bodySm">{t("online.no_location")}</AppText>}
        <View style={{ gap: 8, marginTop: 8 }}>
          <Button testID="online-location" variant="soft" size="md" icon={MapPin} label={t("online.use_location")} loading={busy} onPress={() => void saveLocation()} />
          {info?.hasLocation ? (
            <Button variant="ghost" size="md" label={t("online.remove_location")} onPress={() => void run(() => useSession.getState().updateShop({ latitude: null, longitude: null }))} />
          ) : null}
        </View>
      </Card>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
