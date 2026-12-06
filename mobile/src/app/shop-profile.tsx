import { router } from "expo-router";
import { Camera, ImageIcon, Store, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Image, View } from "react-native";

import type { ActivityType } from "@/api";
import { AppText, Button, Card, ErrorText, Screen, SelectField, TextField } from "@/components";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { pickShopLogo, type PhotoSource } from "@/lib/photos";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

const ACTIVITIES: ActivityType[] = ["food", "clothing", "tailoring", "restaurant", "phones", "services", "other"];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** « +221771234567 » → « 771234567 » (numéro sénégalais saisi sans l'indicatif). */
const localDigits = (phone: string | null) => (phone ?? "").replace(/^\+221/, "").replace(/\D/g, "");
const clean = (s: string) => s.trim() || null;

/** Profil de la boutique : logo, coordonnées et identifiants, imprimés sur les reçus et les rapports. */
export default function ShopProfileScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop)!;
  const [logo, setLogo] = useState<string | null>(shop.logo);
  const [name, setName] = useState(shop.name);
  const [activity, setActivity] = useState<ActivityType>(shop.activityType);
  const [address, setAddress] = useState(shop.address ?? "");
  const [zone, setZone] = useState(shop.zone ?? "");
  const [city, setCity] = useState(shop.city ?? "");
  const [phone, setPhone] = useState(localDigits(shop.phone));
  const [email, setEmail] = useState(shop.email ?? "");
  const [ninea, setNinea] = useState(shop.ninea ?? "");
  const [rccm, setRccm] = useState(shop.rccm ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const emailError = email.trim() && !EMAIL.test(email.trim()) ? t("shop_profile.email_invalid") : undefined;
  const phoneError = phone && !/^[37]\d{8}$/.test(phone) ? t("shop_profile.phone_invalid") : undefined;

  const chooseLogo = async (source: PhotoSource) => {
    setError(null);
    try {
      const uri = await pickShopLogo(source); // null : annulé ou permission refusée
      if (uri) setLogo(uri);
    } catch {
      setError(t("shop_profile.logo_error"));
    }
  };

  const save = async () => {
    if (!name.trim()) return setError(t("shop_profile.name_required"));
    if (emailError || phoneError) return;
    setBusy(true);
    setError(null);
    try {
      await useSession.getState().saveShopProfile({
        name: name.trim(),
        activityType: activity,
        address: clean(address),
        zone: clean(zone),
        city: clean(city),
        phone: phone ? `+221${phone}` : null,
        email: clean(email),
        ninea: clean(ninea),
        rccm: clean(rccm),
        logo,
      });
      haptic.success();
      router.back();
    } catch {
      haptic.error();
      setError(t("common.error_generic"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t("shop_profile.title")}
      back
      speech={t("shop_profile.speech")}
      footer={<Button testID="shop-profile-save" label={t("shop_profile.save")} loading={busy} onPress={() => void save()} />}
    >
      <Card style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <View
          style={{
            width: 88,
            height: 88,
            borderRadius: theme.radius.lg,
            overflow: "hidden",
            backgroundColor: theme.colors.surfaceMuted,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {logo ? (
            <Image testID="shop-logo" source={{ uri: logo }} style={{ width: 88, height: 88 }} accessibilityLabel={t("shop_profile.logo")} />
          ) : (
            <Store size={36} color={theme.colors.textSecondary} />
          )}
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("shop_profile.logo")}</AppText>
          <AppText variant="bodySm" color="textSecondary">{t("shop_profile.logo_hint")}</AppText>
        </View>
      </Card>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Button variant="soft" size="md" icon={Camera} label={t("shop_profile.take_photo")} onPress={() => void chooseLogo("camera")} />
        </View>
        <View style={{ flex: 1 }}>
          <Button variant="soft" size="md" icon={ImageIcon} label={t("shop_profile.choose_photo")} onPress={() => void chooseLogo("library")} />
        </View>
      </View>
      {logo ? <Button variant="ghost" size="md" icon={Trash2} label={t("shop_profile.remove_logo")} onPress={() => setLogo(null)} /> : null}

      <TextField testID="shop-profile-name" label={t("shop_profile.name")} value={name} onChangeText={setName} maxLength={80} autoCapitalize="words" />
      <SelectField
        label={t("shop_profile.activity")}
        value={activity}
        onChange={setActivity}
        options={ACTIVITIES.map((a) => ({ value: a, label: t(`activity.${a}`) }))}
      />
      <TextField
        testID="shop-profile-address"
        label={t("shop_profile.address")}
        placeholder={t("shop_profile.address_placeholder")}
        value={address}
        onChangeText={setAddress}
        maxLength={160}
      />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <TextField label={t("shop_profile.zone")} value={zone} onChangeText={setZone} maxLength={80} autoCapitalize="words" />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label={t("shop_profile.city")} value={city} onChangeText={setCity} maxLength={80} autoCapitalize="words" />
        </View>
      </View>
      <TextField
        testID="shop-profile-phone"
        label={t("shop_profile.phone")}
        value={phone}
        onChangeText={(v) => setPhone(v.replace(/\D/g, "").slice(0, 9))}
        keyboardType="phone-pad"
        placeholder="77 123 45 67"
        error={phoneError}
      />
      <TextField
        testID="shop-profile-email"
        label={t("shop_profile.email")}
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={120}
        error={emailError}
      />

      <AppText variant="h2" style={{ marginTop: 8 }}>{t("shop_profile.legal")}</AppText>
      <TextField testID="shop-profile-ninea" label={t("shop_profile.ninea")} value={ninea} onChangeText={setNinea} maxLength={20} autoCapitalize="characters" />
      <TextField
        testID="shop-profile-rccm"
        label={t("shop_profile.rccm")}
        placeholder={t("shop_profile.rccm_placeholder")}
        value={rccm}
        onChangeText={setRccm}
        maxLength={40}
        autoCapitalize="characters"
      />
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
