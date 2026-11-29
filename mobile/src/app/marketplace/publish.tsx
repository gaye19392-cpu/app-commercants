import { router, useLocalSearchParams } from "expo-router";
import { CheckSquare, ImagePlus, Square, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";

import type { MarketCategory, MarketCondition } from "@/api";
import { AppText, Button, ChipGroup, ErrorText, OptionSheet, Screen, TextField } from "@/components";
import { errorCode, market, photoUri, saveListing } from "@/data/market";
import { CATEGORIES, CONDITIONS, MAX_PHOTOS, missingForPublish } from "@/domain/marketplace";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { newId } from "@/lib/ids";
import { askPushOnce } from "@/lib/notifications";
import { usePaymentsConfig } from "@/lib/onlinePayment";
import { pickListingPhoto, type PhotoSource } from "@/lib/photos";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Photo = { uri: string; id?: string; base64?: string };

function Check({ checked, label, onPress, disabled, testID }: { checked: boolean; label: string; onPress: () => void; disabled?: boolean; testID?: string }) {
  const theme = useTheme();
  const Icon = checked ? CheckSquare : Square;
  return (
    <Pressable testID={testID} accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} disabled={disabled} onPress={onPress} style={{ flexDirection: "row", gap: 10, alignItems: "center", paddingVertical: 6, opacity: disabled ? 0.5 : 1 }}>
      <Icon size={22} color={checked ? theme.colors.primary : theme.colors.textSecondary} />
      <AppText style={{ flex: 1 }}>{label}</AppText>
    </Pressable>
  );
}

/** Publier (ou modifier) une annonce : photos, nom, catégorie, état, prix, lieu, paiement. */
export default function PublishScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string }>();
  const shop = useSession((s) => s.shop);
  const demo = useSession((s) => s.demo);
  const [id] = useState(() => params.id ?? newId());
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<MarketCategory | null>(null);
  const [condition, setCondition] = useState<MarketCondition | null>(null);
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [fee, setFee] = useState("");
  const [city, setCity] = useState(shop?.city ?? "Dakar");
  const [zone, setZone] = useState(shop?.zone ?? "");
  const [cash, setCash] = useState(true);
  const [online, setOnline] = useState(false);
  const onlineEnabled = usePaymentsConfig((c) => c.enabled);
  const [legal, setLegal] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [wasActive, setWasActive] = useState(false);

  useEffect(() => {
    void usePaymentsConfig.getState().load();
    if (!params.id) return;
    market
      .listing(params.id)
      .then((l) => {
        setTitle(l.title);
        setCategory(l.category);
        setCondition(l.condition);
        setDescription(l.description);
        setPrice(String(l.price));
        setFee(l.delivery_fee ? String(l.delivery_fee) : "");
        setCity(l.city);
        setZone(l.zone ?? "");
        setCash(l.accepts_cash_on_delivery);
        setOnline(l.accepts_online);
        setWasActive(l.status !== "draft");
        setLegal(l.status !== "draft");
        setPhotos(l.photos.map((url) => ({ uri: photoUri(url)!, id: url.startsWith("/") ? url.split("/").pop() : url })));
      })
      .catch(() => setError(t("market.error_network")));
  }, [params.id, t]);

  const addPhoto = async (source: PhotoSource) => {
    setSheet(false);
    const picked = await pickListingPhoto(source);
    if (picked) setPhotos((p) => [...p, picked].slice(0, MAX_PHOTOS));
  };

  const save = async (publish: boolean) => {
    setError(null);
    const missing = missingForPublish({ title, category, condition, price, city, legal, cashOnDelivery: cash || (online && onlineEnabled) });
    const required = publish ? missing : missing.filter((m) => m === "title" || m === "category" || m === "condition" || m === "price" || m === "city");
    if (required.length) return setError(t(`market.missing_${required[0]}`));
    setBusy(publish ? "publish" : "draft");
    try {
      await saveListing(
        id,
        {
          title: title.trim(),
          category: category!,
          condition: condition!,
          description: description.trim(),
          price: Number(price),
          delivery_fee: Number(fee || 0),
          city: city.trim(),
          zone: zone.trim() || null,
          accepts_cash_on_delivery: cash,
          accepts_online: online && onlineEnabled,
          publish,
          legal_confirmed: legal,
        },
        photos,
      );
      haptic.success();
      router.back();
      askPushOnce(); // être prévenu des messages et commandes
    } catch (e) {
      const code = errorCode(e);
      setError(t(code === "network" ? "market.error_network" : code === "photo_too_large" ? "market.photo_too_large" : "market.error_generic"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      title={t(params.id ? "market.edit_title" : "market.publish_title")}
      back
      subtitle={null}
      speech={t("market.publish_speech")}
      footer={
        <View style={{ gap: 8 }}>
          <Button testID="market-submit" label={t(wasActive ? "market.save" : "market.publish_now")} loading={busy === "publish"} onPress={() => void save(true)} />
          {!wasActive ? <Button variant="ghost" size="md" label={t("market.save_draft")} loading={busy === "draft"} onPress={() => void save(false)} /> : null}
        </View>
      }
    >
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.photos", { count: photos.length, max: MAX_PHOTOS })}</AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {photos.map((p, i) => (
          <View key={p.uri}>
            <Image source={{ uri: p.uri }} style={{ width: 88, height: 88, borderRadius: theme.radius.md }} />
            <Pressable accessibilityRole="button" accessibilityLabel={t("market.remove_photo")} onPress={() => setPhotos((all) => all.filter((_, j) => j !== i))} style={{ position: "absolute", top: 4, right: 4, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 12, padding: 3 }}>
              <X size={14} color="#fff" />
            </Pressable>
            {i === 0 ? <AppText variant="caption" color="primary" align="center">{t("market.cover")}</AppText> : null}
          </View>
        ))}
        {photos.length < MAX_PHOTOS ? (
          <Pressable testID="market-add-photo" accessibilityRole="button" onPress={() => setSheet(true)} style={{ width: 88, height: 88, borderRadius: theme.radius.md, borderWidth: 1.5, borderStyle: "dashed", borderColor: theme.colors.primary, alignItems: "center", justifyContent: "center", backgroundColor: theme.colors.primarySoft }}>
            <ImagePlus size={26} color={theme.colors.primary} />
          </Pressable>
        ) : null}
      </View>
      {demo ? <AppText variant="caption" color="textSecondary">{t("market.demo_photos")}</AppText> : null}

      <TextField testID="market-title" label={t("market.name")} value={title} onChangeText={setTitle} maxLength={80} placeholder={t("market.name_placeholder")} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.category")}</AppText>
      <ChipGroup<MarketCategory> wrap value={category ?? ("" as MarketCategory)} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c, label: t(`market.cat_${c}`) }))} />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.condition")}</AppText>
      <ChipGroup<MarketCondition> wrap value={condition ?? ("" as MarketCondition)} onChange={setCondition} options={CONDITIONS.map((c) => ({ value: c, label: t(`market.condition_${c}`) }))} />
      <TextField label={t("market.description")} value={description} onChangeText={setDescription} multiline maxLength={1000} placeholder={t("market.description_placeholder")} style={{ minHeight: 90, textAlignVertical: "top" }} />
      <TextField testID="market-price" label={t("market.price")} value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="18000" />
      <TextField label={t("market.fee")} secondary={t("market.fee_hint")} value={fee} onChangeText={(v) => setFee(v.replace(/\D/g, ""))} keyboardType="number-pad" placeholder="0" />
      <TextField label={t("market.city")} value={city} onChangeText={setCity} maxLength={60} />
      <TextField label={t("market.zone")} value={zone} onChangeText={setZone} maxLength={80} placeholder="Parcelles Assainies" />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("market.payments")}</AppText>
      <Check checked={cash} label={t("market.pay_on_delivery")} onPress={() => setCash((v) => !v)} />
      <Check
        checked={online && onlineEnabled}
        disabled={!onlineEnabled}
        label={t(onlineEnabled ? "market.pay_online_accept" : "market.pay_online_soon")}
        onPress={() => setOnline((v) => !v)}
      />
      <View style={{ padding: 12, borderRadius: theme.radius.md, backgroundColor: theme.colors.accentSoft }}>
        <Check testID="market-legal" checked={legal} label={t("market.legal")} onPress={() => setLegal((v) => !v)} />
        <AppText variant="caption" color="accentText">{t("market.rules")}</AppText>
      </View>
      <ErrorText>{error}</ErrorText>

      <OptionSheet<PhotoSource>
        visible={sheet}
        title={t("market.add_photo")}
        value={"" as PhotoSource}
        options={[
          { value: "camera", label: t("product.take_photo") },
          { value: "library", label: t("product.choose_photo") },
        ]}
        onChange={(v) => void addPhoto(v)}
        onClose={() => setSheet(false)}
      />
    </Screen>
  );
}
