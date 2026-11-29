import { router, useLocalSearchParams } from "expo-router";
import { Circle, CircleDot } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import type { ListingDetail } from "@/api";
import {
  AppText,
  Button,
  Card,
  ErrorText,
  ListingLine,
  Screen,
  TextField,
} from "@/components";
import { errorCode, market } from "@/data/market";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { newId } from "@/lib/ids";
import { askPushOnce } from "@/lib/notifications";
import { openCheckout, usePaymentsConfig } from "@/lib/onlinePayment";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

function Option({
  selected,
  title,
  text,
  disabled,
  onPress,
}: {
  selected: boolean;
  title: string;
  text: string;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const theme = useTheme();
  const Icon = selected ? CircleDot : Circle;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: "row",
        gap: 10,
        padding: 14,
        borderRadius: theme.radius.md,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? theme.colors.primary : theme.colors.border,
        backgroundColor: selected
          ? theme.colors.primarySoft
          : theme.colors.surface,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <Icon
        size={20}
        color={selected ? theme.colors.primary : theme.colors.textSecondary}
      />
      <View style={{ flex: 1 }}>
        <AppText
          variant="bodyMd"
          color={selected ? "primary" : "text"}
          style={{ fontFamily: "Inter_600SemiBold" }}
        >
          {title}
        </AppText>
        <AppText variant="caption" color="textSecondary">
          {text}
        </AppText>
      </View>
    </Pressable>
  );
}

/** Votre commande : adresse, numéro, paiement à la livraison, total. */
export default function OrderScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const profile = useSession((s) => s.profile);
  const shop = useSession((s) => s.shop);
  const [item, setItem] = useState<ListingDetail | null>(null);
  const [orderId] = useState(newId);
  const [address, setAddress] = useState(
    shop?.zone ? `${shop.zone}, ${shop.city ?? "Dakar"}` : "",
  );
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [busy, setBusy] = useState(false);
  const onlineEnabled = usePaymentsConfig((c) => c.enabled);
  const [method, setMethod] = useState<"cash_on_delivery" | "online" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    market
      .listing(id)
      .then(setItem)
      .catch(() => setError(t("market.error_network")));
  }, [id, t]);
  if (!item)
    return (
      <Screen title={t("market.order_title")} back subtitle={null}>
        <ErrorText>{error}</ErrorText>
      </Screen>
    );
  const total = item.price + item.delivery_fee;
  const canOnline = onlineEnabled && item.accepts_online;
  const chosen = method ?? (item.accepts_cash_on_delivery ? "cash_on_delivery" : canOnline ? "online" : null);

  const confirm = async () => {
    if (address.trim().length < 5)
      return setError(t("market.address_required"));
    if (phone.replace(/\D/g, "").length < 8)
      return setError(t("market.phone_required"));
    setBusy(true);
    setError(null);
    try {
      if (!chosen) return setError(t("market.payment_not_accepted"));
      const order = await market.order(item.id, {
        id: orderId,
        payment_method: chosen,
        delivery_address: address.trim(),
        phone: phone.trim(),
      });
      haptic.success();
      router.replace("/marketplace/orders");
      askPushOnce(); // être prévenu quand le vendeur confirme
      // Paiement en ligne : la page PayTech s'ouvre (Wave, Orange Money, Free Money, carte).
      if (order.checkout_url) await openCheckout(order.checkout_url);
    } catch (e) {
      const code = errorCode(e);
      setError(
        t(
          code === "listing_unavailable"
            ? "market.unavailable"
            : code === "network"
              ? "market.error_network"
              : code === "payment_provider_error" || code === "online_payment_unavailable"
                ? "market.payment_error"
                : "market.error_generic",
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t("market.order_title")}
      back
      subtitle={null}
      speech={t("market.order_speech", { total: formatAmount(total) })}
      footer={
        <View style={{ gap: 6 }}>
          <Button
            testID="order-confirm"
            label={t("market.confirm_total", { total: formatAmount(total) })}
            loading={busy}
            onPress={() => void confirm()}
          />
          <AppText variant="caption" color="textSecondary" align="center">
            {t(chosen === "online" ? "market.pay_online_selected" : "market.pay_on_delivery_selected")}
          </AppText>
        </View>
      }
    >
      <Card>
        <ListingLine item={item} />
      </Card>
      <TextField
        testID="order-address"
        label={t("market.address")}
        value={address}
        onChangeText={setAddress}
        maxLength={200}
        placeholder={t("market.address_placeholder")}
      />
      <TextField
        label={t("market.my_phone")}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        maxLength={20}
      />
      <AppText variant="caption" color="textSecondary">
        {t("market.phone_to_seller")}
      </AppText>
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>
        {t("market.how_pay")}
      </AppText>
      <Option
        selected={chosen === "cash_on_delivery"}
        disabled={!item.accepts_cash_on_delivery}
        title={t("market.pay_on_delivery")}
        text={t(item.accepts_cash_on_delivery ? "market.pay_on_delivery_text" : "market.not_accepted")}
        onPress={() => setMethod("cash_on_delivery")}
      />
      <Option
        selected={chosen === "online"}
        disabled={!canOnline}
        title={t("market.pay_online")}
        text={t(canOnline ? "market.pay_online_text" : onlineEnabled ? "market.not_accepted" : "market.pay_online_soon_text")}
        onPress={() => setMethod("online")}
      />
      <Card style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <AppText color="textSecondary">{t("market.product")}</AppText>
          <AppText>{formatAmount(item.price)}</AppText>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <AppText color="textSecondary">{t("market.delivery")}</AppText>
          <AppText>{formatAmount(item.delivery_fee)}</AppText>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>
            {t("market.total")}
          </AppText>
          <AppText
            variant="bodyLg"
            color="primary"
            style={{ fontFamily: "Inter_700Bold" }}
          >
            {formatAmount(total)}
          </AppText>
        </View>
      </Card>
      <AppText variant="caption" color="textSecondary">
        {t("market.seller_confirms")}
      </AppText>
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}
