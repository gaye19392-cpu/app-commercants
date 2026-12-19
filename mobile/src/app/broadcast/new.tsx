import { router, useLocalSearchParams } from "expo-router";
import { ChevronDown, ChevronUp, PackageSearch, Send, UserCheck, Users, X } from "lucide-react-native";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  AppText,
  BrandIcon,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  ErrorText,
  ListRow,
  MessageBubble,
  ProductPickerSheet,
  ProductVisual,
  Screen,
  Segmented,
  Tap,
  TemplatePicker,
  TextField,
  type PickedProduct,
} from "@/components";
import { createCampaign, shopLink, startProduct, useBroadcastCustomers } from "@/data/broadcast";
import {
  audienceOf,
  greetingName,
  MAX_MESSAGE,
  messageError,
  personalMessage,
  smsParts,
  smsText,
  templateBody,
  TEMPLATES,
  type Audience,
  type Channel,
  type Template,
} from "@/domain/broadcast";
import { todayIso } from "@/domain/debts";
import { promoActive, promoPercent } from "@/domain/promo";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Product = NonNullable<ReturnType<typeof startProduct>> | PickedProduct;
const AUDIENCES: Audience[] = ["all", "recent", "away"];
const shortDay = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Nouveau message groupé : modèle prêt, texte modifiable, clients choisis, WhatsApp ou SMS. */
export default function NewBroadcastScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const params = useLocalSearchParams<{ productId?: string; template?: Template }>();
  const today = todayIso();
  const people = useBroadcastCustomers(shop.id);

  const [template, setTemplate] = useState<Template>(() => (params.template && TEMPLATES.includes(params.template) ? params.template : "promo"));
  const [link] = useState(() => shopLink(shop.id));
  const [product, setProduct] = useState<Product | null>(() => startProduct(shop.id, params.productId ?? null, template, today));
  const [withLink, setWithLink] = useState(link !== null);
  const [body, setBody] = useState(() => bodyFor(template, product, link !== null));
  const [greeting, setGreeting] = useState(true);
  const [audience, setAudience] = useState<Audience>("all");
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [channel, setChannel] = useState<Channel>("whatsapp");
  const [showList, setShowList] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function bodyFor(tpl: Template, p: Product | null, addLink: boolean): string {
    const promo = p ? promoActive(p, today) : false;
    return templateBody(
      tpl,
      {
        shop: shop.name,
        product: p?.name ?? null,
        price: p ? formatAmount(promo ? p.promoPrice! : p.sellPrice) : null,
        oldPrice: p && promo ? formatAmount(p.sellPrice) : null,
        until: p && promo && p.promoUntil ? shortDay(p.promoUntil) : null,
        url: addLink ? link : null,
      },
      (k, v) => t(k, v ?? {}),
    );
  }
  const refill = (tpl: Template, p: Product | null, addLink: boolean) => {
    setTemplate(tpl);
    setProduct(p);
    setWithLink(addLink);
    setBody(bodyFor(tpl, p, addLink));
    setError(null);
  };

  const groups = useMemo(() => Object.fromEntries(AUDIENCES.map((a) => [a, audienceOf(people, a, today)])) as Record<Audience, ReturnType<typeof audienceOf>>, [people, today]);
  const recipients = groups[audience].filter((r) => !excluded.has(r.id));
  const sample = recipients[0]?.name ?? groups.all[0]?.name ?? "Awa";
  const message = personalMessage(body, {
    greeting: greeting ? t("broadcast.greeting", { name: greetingName(sample) }) : null,
    stop: t("broadcast.stop"),
  });
  const preview = channel === "sms" ? smsText(message) : message;
  const parts = smsParts(preview);

  if (groups.all.length === 0) {
    return (
      <Screen title={t("broadcast.new")} back>
        <EmptyState
          icon={Users}
          title={t("broadcast.no_consent_title")}
          text={t("broadcast.no_consent_text")}
          action={<Button testID="broadcast-go-consent" icon={UserCheck} label={t("broadcast.manage_consent")} onPress={() => router.replace("/broadcast/consent")} />}
        />
      </Screen>
    );
  }

  const prepare = () => {
    const problem = messageError(body, recipients.length);
    if (problem) {
      haptic.error();
      return setError(t(`broadcast.error_${problem}`));
    }
    const id = createCampaign({ shopId: shop.id, template, channel, message: body, greeting, productId: product?.id ?? null, recipients });
    haptic.success();
    router.replace({ pathname: "/broadcast/[id]", params: { id } });
  };

  const usesProduct = template === "promo" || template === "new" || template === "restock";
  const promo = product ? promoActive(product, today) : false;

  return (
    <Screen
      title={t("broadcast.new")}
      back
      speech={t("broadcast.speech")}
      footer={<Button testID="broadcast-prepare" icon={Send} label={t("broadcast.prepare", { count: recipients.length })} disabled={recipients.length === 0} onPress={prepare} />}
    >
      <AppText variant="h2">{t("broadcast.step_template")}</AppText>
      <TemplatePicker
        value={template}
        onChange={(v) => refill(v, v === "holiday" || v === "free" ? null : product ?? startProduct(shop.id, null, v, today), withLink)}
      />

      {usesProduct ? (
        product ? (
          <Card style={styles.product}>
            <View style={{ width: 44, height: 44, borderRadius: 12, overflow: "hidden" }}>
              <ProductVisual name={product.name} photo={product.localPhotoUri} size={44} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{product.name}</AppText>
              <AppText variant="caption" color={promo ? "primary" : "textSecondary"}>
                {promo
                  ? `${formatAmount(product.promoPrice!)} · ${t("broadcast.promo_badge", { percent: String(promoPercent(product.sellPrice, product.promoPrice!)) })}`
                  : formatAmount(product.sellPrice)}
              </AppText>
            </View>
            <Tap testID="broadcast-product-change" accessibilityRole="button" onPress={() => setPicking(true)} hitSlop={8}>
              <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t("broadcast.product_change")}</AppText>
            </Tap>
            <Tap testID="broadcast-product-remove" accessibilityRole="button" accessibilityLabel={t("broadcast.product_remove")} onPress={() => refill(template, null, withLink)} hitSlop={8} style={[styles.round, { backgroundColor: theme.colors.surfaceMuted }]}>
              <X size={16} color={theme.colors.textSecondary} />
            </Tap>
          </Card>
        ) : (
          <View style={{ gap: 6 }}>
            <Button testID="broadcast-product-pick" variant="soft" size="md" icon={PackageSearch} label={t("broadcast.product_pick")} onPress={() => setPicking(true)} />
            <AppText variant="caption" color="textSecondary">{t("broadcast.product_optional")}</AppText>
          </View>
        )
      ) : null}

      <TextField
        testID="broadcast-message"
        label={t("broadcast.message")}
        secondary={t("broadcast.chars", { count: String(body.length), max: String(MAX_MESSAGE) })}
        placeholder={t("broadcast.message_placeholder")}
        value={body}
        onChangeText={(v) => {
          setBody(v);
          setError(null);
        }}
        maxLength={MAX_MESSAGE}
        multiline
        style={{ minHeight: 176, paddingTop: 14, paddingBottom: 14, textAlignVertical: "top" }}
      />
      <Card style={{ paddingVertical: 4 }}>
        <ListRow testID="broadcast-greeting" label={t("broadcast.greeting_toggle")} toggle={{ value: greeting, onChange: setGreeting }} last={!link} />
        {link ? <ListRow testID="broadcast-link" label={t("broadcast.add_link")} toggle={{ value: withLink, onChange: (v) => refill(template, product, v) }} last /> : null}
      </Card>

      <AppText variant="h2">{t("broadcast.step_audience")}</AppText>
      <Segmented<Audience>
        value={audience}
        onChange={(v) => {
          setAudience(v);
          setError(null);
        }}
        options={AUDIENCES.map((a) => ({ value: a, label: t(`broadcast.aud_${a}`, { count: String(groups[a].length) }) }))}
      />
      <AppText variant="bodySm" color="textSecondary">{t(`broadcast.aud_hint_${audience}`)}</AppText>
      <Tap testID="broadcast-toggle-list" accessibilityRole="button" onPress={() => setShowList((v) => !v)} style={styles.listToggle}>
        <AppText testID="broadcast-count" variant="bodyMd" style={{ flex: 1, fontFamily: "Inter_600SemiBold" }}>
          {t("broadcast.recipients_count", { count: recipients.length })}
        </AppText>
        <AppText variant="bodySm" color="primary">{t(showList ? "broadcast.hide_list" : "broadcast.show_list")}</AppText>
        {showList ? <ChevronUp size={18} color={theme.colors.primary} /> : <ChevronDown size={18} color={theme.colors.primary} />}
      </Tap>
      {showList && groups[audience].length > 0 ? (
        <Card style={{ paddingVertical: 4 }}>
          {groups[audience].map((r, i) => (
            <ListRow
              key={r.id}
              testID={`broadcast-to-${r.id}`}
              label={r.name}
              toggle={{
                value: !excluded.has(r.id),
                onChange: (on) =>
                  setExcluded((prev) => {
                    const next = new Set(prev);
                    if (on) next.delete(r.id);
                    else next.add(r.id);
                    return next;
                  }),
              }}
              last={i === groups[audience].length - 1}
            />
          ))}
        </Card>
      ) : null}

      <AppText variant="h2">{t("broadcast.step_channel")}</AppText>
      <ChipGroup<Channel>
        value={channel}
        onChange={setChannel}
        options={[
          { value: "whatsapp", label: t("broadcast.channel_whatsapp"), icon: <BrandIcon brand="whatsapp" size={20} /> },
          { value: "sms", label: t("broadcast.channel_sms"), icon: <BrandIcon brand="sms" size={20} /> },
        ]}
      />
      <AppText testID="broadcast-channel-hint" variant="bodySm" color="textSecondary">
        {channel === "sms" ? t("broadcast.sms_parts", { count: parts }) : t("broadcast.whatsapp_hint")}
      </AppText>

      <AppText variant="h2">{t("broadcast.preview")}</AppText>
      <MessageBubble testID="broadcast-preview" text={preview} />
      <ErrorText>{error}</ErrorText>

      {picking ? (
        <ProductPickerSheet
          shopId={shop.id}
          title={t("broadcast.product_pick")}
          testPrefix="broadcast-product"
          onPick={(p) => refill(template, p, withLink)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  product: { flexDirection: "row", alignItems: "center", gap: 12 },
  round: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  listToggle: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
});
