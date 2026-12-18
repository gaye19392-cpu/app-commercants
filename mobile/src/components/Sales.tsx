/** Composants des écrans de vente et de dépense (maquettes 10 à 13). */
import { Check, Minus, Package, Plus, type LucideIcon } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";

import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";

/** Carte du montant saisi (« Montant de la vente · 2 500 F »). */
export function AmountCard({ label, secondary, amount, align = "center", testID }: {
  label: string;
  secondary?: string | null;
  amount: number;
  align?: "center" | "left";
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      accessibilityLabel={`${label} : ${formatAmount(amount)}`}
      style={{ backgroundColor: theme.colors.surface, borderRadius: theme.radius.xl, paddingVertical: 20, paddingHorizontal: 20, gap: 4, alignItems: align === "center" ? "center" : "flex-start", ...theme.shadow("sm") }}
    >
      <AppText variant="bodySm" color="textSecondary" style={{ fontFamily: "Inter_500Medium" }}>{label}</AppText>
      {secondary ? <AppText variant="bodySm" color="textSecondary">{secondary}</AppText> : null}
      <AppText variant="amountXl" adjustsFontSizeToFit numberOfLines={1}>
        {formatAmount(amount)}
      </AppText>
    </View>
  );
}

/** Pastilles de choix (moyen de paiement) : une seule sélectionnée. */
export function ChipGroup<T extends string>({ value, options, onChange, wrap = false }: {
  value: T;
  /** iconOnly : seul le logo s'affiche (Wave, Orange Money), le libellé reste lu par le lecteur d'écran. */
  options: { value: T; label: string; icon?: ReactNode; iconOnly?: boolean }[];
  onChange: (v: T) => void;
  /** Pastilles à la largeur de leur texte, sur plusieurs lignes (beaucoup de choix). */
  wrap?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.chips, wrap && styles.chipsWrap]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            testID={`chip-${o.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
            onPress={() => {
              haptic.tap();
              onChange(o.value);
            }}
            style={[styles.chip, wrap ? styles.chipWrap : styles.chipEqual, {
              borderRadius: theme.radius.lg,
              backgroundColor: active ? theme.colors.primarySoft : theme.colors.surface,
              borderColor: active ? theme.colors.primary : theme.colors.surface,
            }]}
          >
            {o.icon ? <View style={{ marginBottom: o.iconOnly ? 0 : 4, opacity: active ? 1 : 0.9 }}>{o.icon}</View> : null}
            {o.iconOnly ? null : (
              <AppText variant="bodySm" align="center" color={active ? "primary" : "text"} numberOfLines={wrap ? 1 : 2} style={{ fontFamily: active ? "Inter_600SemiBold" : "Inter_500Medium", lineHeight: 17 }}>
                {o.label}
              </AppText>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Bandeau « ✓ Vente enregistrée · Annuler » (disparaît après quelques secondes). */
export function UndoBanner({ message, undoLabel, onUndo, onHide, durationMs = 8000 }: {
  message: string;
  undoLabel: string;
  onUndo: () => void;
  onHide: () => void;
  durationMs?: number;
}) {
  const theme = useTheme();
  useEffect(() => {
    const timer = setTimeout(onHide, durationMs);
    return () => clearTimeout(timer);
  }, [onHide, durationMs, message]);
  return (
    <View
      testID="undo-banner"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radius.md }]}
    >
      <Check size={16} color={theme.colors.primary} />
      <AppText variant="bodyMd" color="primary" style={{ flex: 1 }}>{message}</AppText>
      {undoLabel ? (
        <Pressable testID="undo" accessibilityRole="button" hitSlop={10} onPress={onUndo} style={{ minHeight: 44, justifyContent: "center" }}>
          <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{undoLabel}</AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Sélecteur de quantité « − 1 + ». */
export function QuantityStepper({ value, onChange, label }: {
  value: number;
  onChange: (v: number) => void;
  label: string;
}) {
  const theme = useTheme();
  const button = (Icon: LucideIcon, delta: number, a11y: string, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${a11y} ${label}`}
      disabled={disabled}
      hitSlop={6}
      onPress={() => {
        haptic.tap();
        onChange(value + delta);
      }}
      style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", opacity: disabled ? 0.35 : 1 }}
    >
      <Icon size={18} color={theme.colors.primary} />
    </Pressable>
  );
  return (
    <View style={[styles.stepper, { backgroundColor: theme.colors.primarySoft, borderRadius: theme.radius.md }]}>
      {button(Minus, -1, "Moins", value <= 0)}
      <AppText variant="bodyLg" accessibilityLabel={`${value}`}>{value}</AppText>
      {button(Plus, 1, "Plus", false)}
    </View>
  );
}

/** Carte produit de « Vente par produit » (maquette 11). */
export function ProductTile({ name, price, lowStock, soldOut, qty, onQty, stockLabel, lowLabel, photo, regularPrice, wholesaleLabel, wholesaleHint }: {
  photo?: string | null;
  /** Prix de gros appliqué : l'ancien prix barré à côté, et le badge « Gros ». */
  regularPrice?: number;
  wholesaleLabel?: string;
  /** Ex. « Gros : 850 F dès 10 » (prix de gros pas encore atteint). */
  wholesaleHint?: string;
  /** Épuisé : badge rouge (lowLabel porte alors « Épuisé »). */
  soldOut?: boolean;
  name: string;
  price: number;
  lowStock: boolean;
  qty: number;
  onQty: (q: number) => void;
  stockLabel: string;
  lowLabel: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={[styles.tile, { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, borderColor: qty > 0 ? theme.colors.primary : theme.colors.surface, ...theme.shadow("sm") }]}
    >
      <View style={[styles.photo, { backgroundColor: theme.colors.surfaceMuted }]}>
        {photo ? <Image source={{ uri: photo }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <Package size={32} color={theme.colors.textSecondary} strokeWidth={1.6} />}
        {lowStock ? (
          <View style={[styles.lowBadge, { backgroundColor: soldOut ? theme.colors.danger : theme.colors.accent }]}>
            <AppText variant="caption" color={soldOut ? "onPrimary" : "onAccent"} style={{ fontFamily: "Inter_700Bold", fontSize: 11, lineHeight: 14 }}>{lowLabel}</AppText>
          </View>
        ) : null}
        {qty > 0 ? (
          <View style={[styles.qtyBadge, { backgroundColor: theme.colors.primary }]}>
            <AppText variant="caption" color="onPrimary" style={{ fontFamily: "Inter_700Bold" }}>{qty}</AppText>
          </View>
        ) : null}
      </View>
      <View style={{ padding: 10, gap: 2 }}>
        <AppText variant="bodySm" numberOfLines={2} style={{ fontFamily: "Inter_600SemiBold", minHeight: 40 }}>{name}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <AppText variant="bodyMd" color={regularPrice ? "primary" : "text"} style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(price)}</AppText>
          {regularPrice ? (
            <AppText variant="caption" color="textSecondary" style={{ textDecorationLine: "line-through" }}>{formatAmount(regularPrice)}</AppText>
          ) : null}
        </View>
        {regularPrice && wholesaleLabel ? (
          <View style={[styles.wholesaleBadge, { backgroundColor: theme.colors.primarySoft }]}>
            <AppText variant="caption" color="primary" style={{ fontFamily: "Inter_700Bold", fontSize: 11, lineHeight: 14 }}>{wholesaleLabel}</AppText>
          </View>
        ) : wholesaleHint ? (
          <AppText variant="caption" color="primary" numberOfLines={2}>{wholesaleHint}</AppText>
        ) : null}
        <AppText variant="caption" color={lowStock ? "accentText" : "textSecondary"}>{stockLabel}</AppText>
        <QuantityStepper value={qty} onChange={(q) => onQty(Math.max(q, 0))} label={name} />
      </View>
    </View>
  );
}

/** Grille de catégories de dépense (icône + libellé), 2 colonnes. */
export function CategoryGrid<T extends string>({ value, options, onChange }: {
  value: T | null;
  options: { value: T; label: string; icon: LucideIcon }[];
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={styles.grid} accessibilityRole="radiogroup">
      {options.map((o) => {
        const active = o.value === value;
        const Icon = o.icon;
        return (
          <Pressable
            key={o.value}
            testID={`category-${o.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={o.label}
            onPress={() => {
              haptic.tap();
              onChange(o.value);
            }}
            style={[styles.category, {
              borderRadius: theme.radius.lg,
              backgroundColor: active ? theme.colors.primarySoft : theme.colors.surface,
              borderColor: active ? theme.colors.primary : theme.colors.surface,
            }]}
          >
            <View style={[styles.catIcon, { backgroundColor: active ? theme.colors.surface : theme.colors.surfaceMuted }]}>
              <Icon size={17} color={theme.colors.primary} />
            </View>
            <AppText variant="bodyMd" numberOfLines={1} style={{ flexShrink: 1 }}>{o.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Graphique « Les 7 derniers jours » : barres vertes (ventes) et orange (dépenses). */
export function WeekBars({ data, salesLabel, expensesLabel }: {
  data: { date: string; initial: string; sales: number; expenses: number }[];
  salesLabel: string;
  expensesLabel: string;
}) {
  const theme = useTheme();
  const max = Math.max(1, ...data.flatMap((d) => [d.sales, d.expenses]));
  const HEIGHT = 110;
  const legend = (color: keyof Colors, label: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors[color] }} />
      <AppText variant="caption" color={color === "accent" ? "accentText" : "primary"}>{label}</AppText>
    </View>
  );
  const summary = data.map((d) => `${d.initial} ${formatAmount(d.sales)} / ${formatAmount(d.expenses)}`).join(", ");
  return (
    <View accessible accessibilityLabel={`${salesLabel} / ${expensesLabel} : ${summary}`} style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {legend("primary", salesLabel)}
        {legend("accent", expensesLabel)}
      </View>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: HEIGHT, gap: 6 }}>
        {data.map((d) => (
          <View key={d.date} style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 2 }}>
            <View style={{ width: 9, borderRadius: 3, backgroundColor: theme.colors.primary, height: Math.max(2, (d.sales / max) * HEIGHT) }} />
            <View style={{ width: 9, borderRadius: 3, backgroundColor: theme.colors.accent, height: Math.max(2, (d.expenses / max) * HEIGHT) }} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {data.map((d) => (
          <AppText key={d.date} variant="caption" color="textSecondary" align="center" style={{ flex: 1 }}>{d.initial}</AppText>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wholesaleBadge: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  chips: { flexDirection: "row", gap: 6 },
  chip: { minHeight: 52, alignItems: "center", justifyContent: "center", borderWidth: 1.5, paddingHorizontal: 4 },
  chipEqual: { flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  chipsWrap: { flexWrap: "wrap" },
  // Largeur du texte (pas de base nulle), puis on remplit la ligne.
  chipWrap: { flexGrow: 1, flexShrink: 0, flexBasis: "auto", paddingHorizontal: 14 },
  banner: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, minHeight: 48 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 6 },
  tile: { flex: 1, borderWidth: 2, overflow: "hidden" },
  photo: { height: 96, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  lowBadge: { position: "absolute", top: 8, left: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  qtyBadge: { position: "absolute", top: 8, right: 8, minWidth: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  category: { flexBasis: "48%", flexGrow: 1, minHeight: 56, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10, borderWidth: 1.5 },
  catIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
});
