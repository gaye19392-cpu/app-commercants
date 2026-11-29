import { router, useFocusEffect } from "expo-router";
import { MessageCircle, Plus, Search, ShoppingBag } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import type { Conversation, ListingCard, MarketCategory, MySpace } from "@/api";
import { AppText, Avatar, Button, Card, ChipGroup, EmptyState, ErrorText, ListingLine, ListingTile, ListRow, Screen, Segmented } from "@/components";
import { errorCode, market } from "@/data/market";
import { CATEGORIES } from "@/domain/marketplace";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useSession } from "@/store/session";
import { useTheme } from "@/theme";

type Tab = "explore" | "mine";
type Filter = MarketCategory | "all";

function Explore() {
  const theme = useTheme();
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<Filter>("all");
  const [items, setItems] = useState<ListingCard[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (more = false) => {
      setError(null);
      try {
        const page = await market.browse({ q: q.trim() || undefined, category: category === "all" ? null : category, before: more ? next : null });
        setItems((prev) => (more && prev ? [...prev, ...page.items] : page.items));
        setNext(page.next_before);
      } catch (e) {
        setError(t(`market.error_${errorCode(e) === "network" ? "network" : "generic"}`));
      }
    },
    [q, category, next, t],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [category]),
  );

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
        <Search size={18} color={theme.colors.textSecondary} />
        <TextInput
          testID="market-search"
          value={q}
          onChangeText={setQ}
          onSubmitEditing={() => void load()}
          returnKeyType="search"
          placeholder={t("market.search")}
          placeholderTextColor={theme.colors.textSecondary}
          accessibilityLabel={t("market.search")}
          style={[theme.type.bodyMd, { flex: 1, paddingVertical: 12, color: theme.colors.text }]}
        />
      </View>
      <Pressable
        testID="market-sell"
        accessibilityRole="button"
        onPress={() => router.push("/marketplace/publish")}
        style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderRadius: theme.radius.lg, backgroundColor: theme.colors.primary }}
      >
        <View style={{ flex: 1 }}>
          <AppText variant="bodyLg" color="onPrimary" style={{ fontFamily: "Inter_700Bold" }}>{t("market.banner_title")}</AppText>
          <AppText variant="caption" color="onPrimary">{t("market.banner_text")}</AppText>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: theme.radius.full, backgroundColor: theme.colors.accent }}>
          <Plus size={16} color={theme.colors.onAccent} />
          <AppText variant="bodySm" color="onAccent" style={{ fontFamily: "Inter_700Bold" }}>{t("market.sell")}</AppText>
        </View>
      </Pressable>
      <ChipGroup<Filter>
        wrap
        value={category}
        onChange={setCategory}
        options={[{ value: "all", label: t("market.all") }, ...CATEGORIES.map((c) => ({ value: c, label: t(`market.cat_${c}`) }))]}
      />
      <AppText variant="h2">{t("market.discover")}</AppText>
      <ErrorText>{error}</ErrorText>
      {items && items.length === 0 ? <EmptyState icon={ShoppingBag} title={t("market.empty")} text={t("market.empty_text")} /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
        {(items ?? []).map((item) => (
          <ListingTile key={item.id} item={item} onPress={() => router.push({ pathname: "/marketplace/[id]", params: { id: item.id } })} />
        ))}
      </View>
      {next ? <Button variant="soft" label={t("market.more")} onPress={() => void load(true)} /> : null}
    </View>
  );
}

function Mine() {
  const theme = useTheme();
  const { t } = useTranslation();
  const [space, setSpace] = useState<MySpace | null>(null);
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, c] = await Promise.all([market.mySpace(), market.conversations()]);
      setSpace(s);
      setConvs(c);
    } catch (e) {
      setError(t(`market.error_${errorCode(e) === "network" ? "network" : "generic"}`));
    }
  }, [t]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const markSold = async (id: string) => {
    await market.setStatus(id, "sold");
    haptic.success();
    void load();
  };

  return (
    <View style={{ gap: 14 }}>
      <ErrorText>{error}</ErrorText>
      {space ? (
        <>
          <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar name={space.name} size={48} />
            <View style={{ flex: 1 }}>
              <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{space.name}</AppText>
              <AppText variant="caption" color="textSecondary">
                {t("market.member_since", { date: new Date(space.member_since).toLocaleDateString("fr-SN", { month: "long", year: "numeric" }) })}
              </AppText>
            </View>
          </Card>
          <Button testID="market-publish" icon={Plus} label={t("market.publish")} onPress={() => router.push("/marketplace/publish")} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            {([
              ["active", space.stats.active],
              ["drafts", space.stats.drafts],
              ["unread", space.stats.unread_conversations],
            ] as const).map(([k, v]) => (
              <View key={k} style={{ flex: 1, padding: 12, borderRadius: theme.radius.md, backgroundColor: theme.colors.primarySoft }}>
                <AppText variant="h1" color="primary">{v}</AppText>
                <AppText variant="caption" color="textSecondary">{t(`market.stat_${k}`)}</AppText>
              </View>
            ))}
          </View>
          <Card>
            <ListRow testID="market-orders" label={t("market.orders")} value={space.stats.orders_to_handle ? t("market.to_handle", { count: space.stats.orders_to_handle }) : undefined} onPress={() => router.push("/marketplace/orders")} />
          </Card>
          {convs.length ? <AppText variant="h2">{t("market.conversations")}</AppText> : null}
          {convs.map((c) => (
            <Card key={c.id} onPress={() => router.push({ pathname: "/marketplace/chat/[id]", params: { id: c.id } })} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
              <MessageCircle size={22} color={c.unread ? theme.colors.primary : theme.colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyMd" style={{ fontFamily: c.unread ? "Inter_700Bold" : "Inter_600SemiBold" }}>{c.other_name} · {c.listing.title}</AppText>
                <AppText variant="caption" color="textSecondary" numberOfLines={1}>{c.last_message ?? t("market.no_message")}</AppText>
              </View>
            </Card>
          ))}
          <AppText variant="h2">{t("market.my_listings")}</AppText>
          {space.listings.length === 0 ? <AppText color="textSecondary">{t("market.no_listing")}</AppText> : null}
          {space.listings.map((l) => (
            <Card key={l.id} style={{ gap: 10 }}>
              <ListingLine item={l} onPress={() => router.push({ pathname: "/marketplace/[id]", params: { id: l.id } })} />
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/marketplace/publish", params: { id: l.id } })}>
                  <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{t(l.status === "draft" ? "market.finish_draft" : "market.edit")}</AppText>
                </Pressable>
                {l.status === "active" ? (
                  <Pressable accessibilityRole="button" onPress={() => void markSold(l.id)}>
                    <AppText variant="bodySm" color="textSecondary">{t("market.mark_sold")}</AppText>
                  </Pressable>
                ) : null}
              </View>
            </Card>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** Module 12 · Marketplace : acheter et vendre près de chez soi. */
export default function MarketplaceScreen() {
  const { t } = useTranslation();
  const demo = useSession((s) => s.demo);
  const [tab, setTab] = useState<Tab>("explore");
  return (
    <Screen title={t("market.title")} back subtitle={null} speech={t("market.speech")}>
      <AppText variant="bodySm" color="textSecondary">{t("market.subtitle")}</AppText>
      {demo ? <AppText variant="caption" color="accentText">{t("group.example")}</AppText> : null}
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: "explore", label: t("market.tab_explore") }, { value: "mine", label: t("market.tab_mine") }]} />
      {tab === "explore" ? <Explore /> : <Mine />}
    </Screen>
  );
}
