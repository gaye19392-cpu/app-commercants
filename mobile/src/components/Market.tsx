/** Marketplace : image d'annonce (photo ou pictogramme de la catégorie) et vignette. */
import { Package, Shirt, Smartphone, Sofa, Sparkles, Utensils, type LucideIcon } from "lucide-react-native";
import { Image, Pressable, View } from "react-native";

import type { ListingCard, MarketCategory } from "@/api";
import { photoUri } from "@/data/market";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";

export const CATEGORY_ICON: Record<MarketCategory, LucideIcon> = {
  fashion: Shirt,
  home: Sofa,
  electronics: Smartphone,
  food: Utensils,
  beauty: Sparkles,
  other: Package,
};

export function ListingImage({ url, category, size, radius = 12 }: { url: string | null; category: MarketCategory; size: number | "100%"; radius?: number }) {
  const theme = useTheme();
  const uri = photoUri(url);
  const Icon = CATEGORY_ICON[category];
  const box = { width: size, aspectRatio: 1, borderRadius: radius, overflow: "hidden" as const };
  if (uri) return <Image source={{ uri }} style={box} accessibilityIgnoresInvertColors />;
  return (
    <View style={[box, { backgroundColor: theme.colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
      <Icon size={typeof size === "number" ? size / 2.6 : 44} color={theme.colors.primary} />
    </View>
  );
}

export function ListingTile({ item, onPress }: { item: ListingCard; onPress: () => void }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      testID={`listing-${item.title}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatAmount(item.price)}`}
      onPress={onPress}
      style={{ width: "48%", backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, overflow: "hidden", borderWidth: 1, borderColor: theme.colors.border }}
    >
      <ListingImage url={item.photo} category={item.category} size="100%" radius={0} />
      <View style={{ padding: 10, gap: 2 }}>
        <AppText variant="bodyMd" numberOfLines={1}>{item.title}</AppText>
        <AppText variant="bodyLg" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(item.price)}</AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>
          {t(`market.condition_${item.condition}`)} · {item.city}
        </AppText>
      </View>
    </Pressable>
  );
}

/** Petite vignette pour la bande horizontale de l'accueil. */
export function ListingMini({ item, onPress }: { item: ListingCard; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={`home-listing-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatAmount(item.price)}, ${item.city}`}
      onPress={onPress}
      style={{ width: 140, backgroundColor: theme.colors.surface, borderRadius: theme.radius.md, overflow: "hidden", borderWidth: 1, borderColor: theme.colors.border }}
    >
      <ListingImage url={item.photo} category={item.category} size="100%" radius={0} />
      <View style={{ padding: 8, gap: 1 }}>
        <AppText variant="bodySm" numberOfLines={1}>{item.title}</AppText>
        <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(item.price)}</AppText>
        <AppText variant="caption" color="textSecondary" numberOfLines={1}>{item.city}</AppText>
      </View>
    </Pressable>
  );
}

/** Ligne d'annonce (Mon espace, commandes, discussions). */
export function ListingLine({ item, right, onPress }: { item: ListingCard; right?: React.ReactNode; onPress?: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole={onPress ? "button" : undefined} onPress={onPress} style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
      <ListingImage url={item.photo} category={item.category} size={56} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyMd" numberOfLines={1} style={{ fontFamily: "Inter_600SemiBold" }}>{item.title}</AppText>
        <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(item.price)}</AppText>
        <AppText variant="caption" color="textSecondary">
          {t(`market.status_${item.status}`)}
          {item.status === "active" ? ` · ${t("market.views", { count: item.views })}` : ""}
        </AppText>
      </View>
      {right}
    </Pressable>
  );
}
