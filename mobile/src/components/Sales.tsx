/** Composants des écrans de vente et de dépense (maquettes 10 à 13). */
import { Check, Minus, Plus, type LucideIcon } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";

import type { PaymentMethod } from "@/data/sales";

import { haptic } from "@/lib/feedback";
import { formatAmount } from "@/lib/format";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { PaymentIcon } from "./BrandIcon";
import { ProductVisual } from "./ProductVisual";
import { Tap } from "./Tap";

/** Carte du montant saisi (« Montant de la vente · 2 500 F »). */
export function AmountCard({ label, secondary, amount, align = "center", testID }: {
  label: string;
  secondary?: string | null;
  amount: number;
  align?: "center" | "left";
  testID?: string;
}) {
  const theme = useTheme();
  // À chaque chiffre tapé, le montant « saute » légèrement : on voit que la touche a pris.
  const pop = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    pop.setValue(0.94);
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 12 }).start();
  }, [amount, pop]);
  return (
    <View
      testID={testID}
      accessibilityLabel={`${label} : ${formatAmount(amount)}`}
      style={{ backgroundColor: theme.colors.surface, borderRadius: theme.radius.xl, paddingVertical: 20, paddingHorizontal: 20, gap: 4, alignItems: align === "center" ? "center" : "flex-start", ...theme.shadow("sm") }}
    >
      <AppText variant="bodySm" color="textSecondary" style={{ fontFamily: "Inter_500Medium" }}>{label}</AppText>
      {secondary ? <AppText variant="bodySm" color="textSecondary">{secondary}</AppText> : null}
      <Animated.View style={{ transform: [{ scale: pop }], alignSelf: "stretch", alignItems: align === "center" ? "center" : "flex-start" }}>
        <AppText variant="amountXl" adjustsFontSizeToFit numberOfLines={1}>
          {formatAmount(amount)}
        </AppText>
      </Animated.View>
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
          <Tap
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
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * Choix du moyen de paiement : tuiles de même taille, logo et nom dessous. Le moyen choisi a
 * un fond vert pâle, un contour vert et une coche qui apparaît avec un petit rebond.
 */
export function PaymentPicker<T extends PaymentMethod>({ value, methods, labelOf, onChange }: {
  value: T;
  methods: readonly T[];
  labelOf: (m: T) => string;
  onChange: (m: T) => void;
}) {
  return (
    <View style={styles.payRow} accessibilityRole="radiogroup">
      {methods.map((m) => (
        <PaymentTile key={m} method={m} label={labelOf(m)} active={m === value} onPress={() => onChange(m)} />
      ))}
    </View>
  );
}

function PaymentTile({ method, label, active, onPress }: { method: PaymentMethod; label: string; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  const check = useState(() => new Animated.Value(active ? 1 : 0))[0];
  const press = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    Animated.spring(check, { toValue: active ? 1 : 0, useNativeDriver: true, speed: 20, bounciness: 14 }).start();
  }, [active, check]);
  const spring = (v: number) => Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 30, bounciness: 8 }).start();
  return (
    <Pressable
      testID={`chip-${method}`}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      onPressIn={() => spring(0.93)}
      onPressOut={() => spring(1)}
      style={{ flex: 1 }}
    >
      <Animated.View
        style={[styles.payTile, {
          borderRadius: theme.radius.lg,
          backgroundColor: active ? theme.colors.primarySoft : theme.colors.surface,
          borderColor: active ? theme.colors.primary : theme.colors.surface,
          transform: [{ scale: press }],
          ...(active ? {} : theme.shadow("sm")),
        }]}
      >
        <PaymentIcon method={method} size={34} />
        <AppText
          variant="caption"
          align="center"
          numberOfLines={2}
          color={active ? "primary" : "text"}
          style={{ fontFamily: active ? "Inter_700Bold" : "Inter_500Medium", fontSize: 12, lineHeight: 15 }}
        >
          {label}
        </AppText>
        <Animated.View style={[styles.payCheck, { backgroundColor: theme.colors.primary, opacity: check, transform: [{ scale: check }] }]}>
          <Check size={11} color={theme.colors.onPrimary} strokeWidth={3.5} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

/** Lien « Payer avec plusieurs moyens » : bien lisible, gris tant qu'il n'y a rien à payer. */
export function SplitLink({ label, enabled, onPress, icon: Icon, testID = "sale-split", tone = "primary" }: {
  label: string;
  enabled: boolean;
  onPress: () => void;
  icon: LucideIcon;
  testID?: string;
  /** « danger » : remise accordée (rouge). */
  tone?: "primary" | "danger";
}) {
  const theme = useTheme();
  const color = enabled ? tone : "textSecondary";
  const soft = tone === "danger" ? theme.colors.dangerSoft : theme.colors.primarySoft;
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled }}
      disabled={!enabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.splitLink, { backgroundColor: enabled ? soft : theme.colors.surfaceMuted, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon size={17} color={theme.colors[color]} strokeWidth={2.2} />
      <AppText variant="bodySm" color={color} style={{ fontFamily: "Inter_600SemiBold" }}>{label}</AppText>
    </Tap>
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
        <Tap testID="undo" accessibilityRole="button" hitSlop={10} onPress={onUndo} style={{ minHeight: 44, justifyContent: "center" }}>
          <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{undoLabel}</AppText>
        </Tap>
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
    <Tap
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
    </Tap>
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
export function ProductTile({ name, price, lowStock, soldOut, qty, onQty, stockLabel, lowLabel, photo, regularPrice, wholesaleLabel, wholesaleHint, promoLabel }: {
  photo?: string | null;
  /** Prix de gros ou promotion appliqués : l'ancien prix barré à côté, et le badge. */
  regularPrice?: number;
  wholesaleLabel?: string;
  /** Promotion en cours (ex. « Promo -10 % ») : prix en rouge, badge rouge. */
  promoLabel?: string;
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
        <ProductVisual name={name} photo={photo} fontSize={30} />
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
          <AppText variant="bodyMd" color={promoLabel ? "danger" : regularPrice ? "primary" : "text"} style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(price)}</AppText>
          {regularPrice ? (
            <AppText variant="caption" color="textSecondary" style={{ textDecorationLine: "line-through" }}>{formatAmount(regularPrice)}</AppText>
          ) : null}
        </View>
        {regularPrice && promoLabel ? (
          <View testID="tile-promo" style={[styles.wholesaleBadge, { backgroundColor: theme.colors.danger }]}>
            <AppText variant="caption" color="onPrimary" style={{ fontFamily: "Inter_700Bold", fontSize: 11, lineHeight: 14 }}>{promoLabel}</AppText>
          </View>
        ) : regularPrice && wholesaleLabel ? (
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
          <Tap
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
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * Graphique « Les 7 derniers jours » : barres vertes (ventes) et noires (dépenses) sur un rail
 * gris, qui montent à l'ouverture. Toucher un jour affiche ses montants (aujourd'hui par défaut).
 */
export function WeekBars({ data, salesLabel, expensesLabel, dayLabel }: {
  data: { date: string; initial: string; sales: number; expenses: number }[];
  salesLabel: string;
  expensesLabel: string;
  /** Nom du jour touché (« 18 déc. »). */
  dayLabel: (isoDate: string) => string;
}) {
  const theme = useTheme();
  const max = Math.max(1, ...data.flatMap((d) => [d.sales, d.expenses]));
  const HEIGHT = 120;
  const [selected, setSelected] = useState(data.length - 1);
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(grow, { toValue: 1, duration: 600, delay: 120, useNativeDriver: true }).start();
  }, [grow]);
  const legend = (color: keyof Colors, label: string) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors[color] }} />
      <AppText variant="caption" color={color === "accent" ? "accentText" : "primary"}>{label}</AppText>
    </View>
  );
  const day = data[selected];
  const bar = (value: number, color: keyof Colors) => (
    <Animated.View
      style={{
        width: 12,
        borderRadius: 4,
        backgroundColor: theme.colors[color],
        height: Math.max(3, (value / max) * HEIGHT),
        opacity: value > 0 ? 1 : 0.25,
        transformOrigin: "bottom",
        transform: [{ scaleY: grow }],
      }}
    />
  );
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {legend("primary", salesLabel)}
        {legend("accent", expensesLabel)}
      </View>
      {day ? (
        <View testID="week-day-detail" style={[styles.dayDetail, { backgroundColor: theme.colors.surfaceMuted }]}>
          <AppText variant="bodyMd" style={{ fontFamily: "Inter_700Bold" }}>{dayLabel(day.date)}</AppText>
          <View style={{ alignItems: "flex-end" }}>
            <AppText variant="bodySm" color="primary" style={{ fontFamily: "Inter_600SemiBold" }}>{`${salesLabel} ${formatAmount(day.sales)}`}</AppText>
            <AppText variant="bodySm" color="accentText">{`${expensesLabel} ${formatAmount(day.expenses)}`}</AppText>
          </View>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: 6 }}>
        {data.map((d, i) => {
          const active = i === selected;
          return (
            <Tap
              key={d.date}
              testID={`week-day-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${dayLabel(d.date)} : ${salesLabel} ${formatAmount(d.sales)}, ${expensesLabel} ${formatAmount(d.expenses)}`}
              onPress={() => {
                haptic.tap();
                setSelected(i);
              }}
              scaleTo={0.94}
              style={{ flex: 1, alignItems: "center", gap: 6 }}
            >
              <View
                style={[styles.dayRail, {
                  height: HEIGHT + 12,
                  backgroundColor: active ? theme.colors.primarySoft : theme.colors.surfaceMuted,
                }]}
              >
                {bar(d.sales, "primary")}
                {bar(d.expenses, "accent")}
              </View>
              <AppText
                variant="caption"
                color={active ? "primary" : "textSecondary"}
                style={{ fontFamily: active ? "Inter_700Bold" : "Inter_500Medium" }}
              >
                {d.initial}
              </AppText>
            </Tap>
          );
        })}
      </View>
    </View>
  );
}

/** « Ce qui se vend le mieux » : rang, nom, quantité et une barre proportionnelle. */
export function TopProducts({ items, soldLabel }: { items: { label: string; qty: number }[]; soldLabel: (qty: number) => string }) {
  const theme = useTheme();
  const top = Math.max(1, ...items.map((i) => i.qty));
  return (
    <View style={{ gap: 12 }}>
      {items.map((it, i) => (
        <View key={it.label} style={{ flexDirection: "row", alignItems: "center", gap: 12 }} testID={`best-${i}`}>
          <View style={[styles.rank, { backgroundColor: i === 0 ? theme.colors.primary : theme.colors.surfaceMuted }]}>
            <AppText variant="caption" color={i === 0 ? "onPrimary" : "text"} style={{ fontFamily: "Inter_700Bold" }}>{i + 1}</AppText>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <AppText variant="bodyMd" numberOfLines={1} style={{ flexShrink: 1, fontFamily: i === 0 ? "Inter_600SemiBold" : "Inter_400Regular" }}>{it.label}</AppText>
              <AppText variant="bodySm" color="textSecondary">{soldLabel(it.qty)}</AppText>
            </View>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceMuted, overflow: "hidden" }}>
              <View style={{ width: `${Math.max(6, (it.qty / top) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: i === 0 ? theme.colors.primary : theme.colors.textSecondary }} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  dayDetail: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  dayRail: { alignSelf: "stretch", borderRadius: 10, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 3, paddingBottom: 6 },
  rank: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  wholesaleBadge: { alignSelf: "flex-start", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  chips: { flexDirection: "row", gap: 6 },
  payRow: { flexDirection: "row", gap: 8 },
  payTile: { minHeight: 84, alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 4, borderWidth: 1.5 },
  payCheck: { position: "absolute", top: 6, right: 6, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  splitLink: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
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
