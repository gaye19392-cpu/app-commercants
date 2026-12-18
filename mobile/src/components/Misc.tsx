import type { LucideIcon } from "lucide-react-native";
import { ChevronRight, Search, Sparkles } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";

import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { useReduceMotion } from "./Motion";
import { Tap } from "./Tap";

/** Encadré d'information (ex. « ✓ Vous pourrez modifier ces informations »). */
export function Notice({ children, tone = "primarySoft", color = "primary", icon: Icon }: {
  children: ReactNode;
  tone?: keyof Colors;
  color?: keyof Colors;
  icon?: LucideIcon;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.notice, { backgroundColor: theme.colors[tone], borderRadius: theme.radius.md }]}>
      {Icon ? <Icon size={16} color={theme.colors[color]} /> : null}
      <AppText variant="bodySm" color={color} style={{ flex: 1 }}>
        {children}
      </AppText>
    </View>
  );
}

/** Ligne de réglage : icône, libellé, valeur à droite (ou interrupteur, ou badge). */
export function ListRow({
  label,
  icon: Icon,
  value,
  onPress,
  danger,
  toggle,
  last,
  testID,
}: {
  last?: boolean;
  label: string;
  icon?: LucideIcon;
  value?: string;
  onPress?: () => void;
  danger?: boolean;
  toggle?: { value: boolean; onChange: (v: boolean) => void };
  testID?: string;
}) {
  const theme = useTheme();
  const color = danger ? "danger" : "text";
  const content = (
    <>
      {Icon ? (
        <View style={[styles.rowIcon, { backgroundColor: theme.colors[danger ? "dangerSoft" : "surfaceMuted"] }]}>
          <Icon size={18} color={theme.colors[danger ? "danger" : "text"]} strokeWidth={2} />
        </View>
      ) : null}
      <AppText variant="bodyMd" color={color} style={{ flex: 1 }}>
        {label}
      </AppText>
      {toggle ? (
        <Switch
          accessibilityLabel={label}
          value={toggle.value}
          onValueChange={toggle.onChange}
          trackColor={{ true: theme.colors.primary, false: theme.colors.border }}
          thumbColor={theme.colors.surface}
        />
      ) : null}
      {value ? (
        <AppText variant="bodySm" color="textSecondary" numberOfLines={1} style={{ flexShrink: 1, maxWidth: "45%" }}>
          {value}
        </AppText>
      ) : null}
      {onPress && !toggle ? <ChevronRight size={18} color={theme.colors["textSecondary"]} /> : null}
    </>
  );
  if (!onPress) {
    return <View style={[styles.row, { borderBottomColor: theme.colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]} testID={testID}>{content}</View>;
  }
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: theme.colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.7 : 1 }]}
    >
      {content}
    </Tap>
  );
}

/** Onglets segmentés (Montant libre / Par produit, Jour / Semaine / Mois…). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.colors.surfaceMuted, borderRadius: theme.radius.full }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[
              styles.segment,
              // Au-delà de 3 choix, chaque onglet prend la largeur de son mot : « Semaine » n'est plus coupé.
              options.length > 3 && styles.segmentFit,
              { borderRadius: theme.radius.full, backgroundColor: active ? theme.colors.primary : "transparent" },
            ]}
          >
            <AppText variant="bodySm" color={active ? "onPrimary" : "textSecondary"} numberOfLines={1} style={{ fontFamily: "Inter_600SemiBold" }}>
              {o.label}
            </AppText>
          </Tap>
        );
      })}
    </View>
  );
}

/**
 * Écran vide qui encourage : une petite scène (carte blanche avec l'icône, qui flotte doucement,
 * entourée de pastilles), une phrase claire et, si besoin, un bouton pour commencer.
 */
export function EmptyState({ icon: Icon, title, text, action }: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  const theme = useTheme();
  const reduce = useReduceMotion();
  const [enter] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      enter.setValue(1);
      return;
    }
    Animated.spring(enter, { toValue: 1, speed: 10, bounciness: 8, useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [enter, bob, reduce]);
  const translateY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -7] });
  const scale = enter.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] });
  return (
    <View style={styles.empty} testID="empty-state">
      <Animated.View style={[styles.emptyStage, { opacity: enter, transform: [{ scale }] }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <View style={[styles.emptyBlob, { backgroundColor: theme.colors.primarySoft }]} />
        <View style={[styles.emptyDot, { width: 14, height: 14, top: 18, left: 46, backgroundColor: theme.colors.primary, opacity: 0.25 }]} />
        <View style={[styles.emptyDot, { width: 9, height: 9, top: 34, right: 40, backgroundColor: "#F29A1F" }]} />
        <View style={[styles.emptyDot, { width: 10, height: 10, bottom: 26, left: 30, backgroundColor: theme.colors.accent, opacity: 0.15 }]} />
        <View style={[styles.emptyDot, { width: 6, height: 6, bottom: 40, right: 28, backgroundColor: theme.colors.primary }]} />
        <Animated.View style={[styles.emptyCard, { backgroundColor: theme.colors.surface, transform: [{ translateY }, { rotate: "-6deg" }] }]}>
          <Icon size={46} color={theme.colors.primary} strokeWidth={1.75} />
          <View style={[styles.emptyBadge, { backgroundColor: theme.colors.primary, borderColor: theme.colors.surface }]}>
            <Sparkles size={13} color={theme.colors.onPrimary} />
          </View>
        </Animated.View>
      </Animated.View>
      <View style={{ gap: 6, alignItems: "center" }}>
        <AppText variant="h2" style={{ textAlign: "center" }}>{title}</AppText>
        <AppText color="textSecondary" style={{ textAlign: "center", maxWidth: 320 }}>{text}</AppText>
      </View>
      {action ? <View style={{ alignSelf: "stretch" }}>{action}</View> : null}
    </View>
  );
}

/** Barre de recherche en pilule (loupe à gauche), avec un bouton rond facultatif à droite. */
export function SearchBar({ value, onChange, placeholder, trailing, testID }: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  trailing?: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
      <View style={[styles.search, { backgroundColor: theme.colors.surface, ...theme.shadow("sm") }]}>
        <View style={{ width: 20, height: 20, flexShrink: 0 }}>
          <Search size={20} color={theme.colors.textSecondary} />
        </View>
        <TextInput
          testID={testID}
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.textSecondary}
          value={value}
          onChangeText={onChange}
          style={[theme.type.bodyMd, { flex: 1, minHeight: 48, color: theme.colors.text }]}
        />
      </View>
      {trailing}
    </View>
  );
}

/** Bouton rond blanc (icône seule), comme les boutons « filtre » des maquettes. */
export function RoundIconButton({ icon: Icon, label, onPress, testID }: { icon: LucideIcon; label: string; onPress: () => void; testID?: string }) {
  const theme = useTheme();
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.roundBtn, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.7 : 1, ...theme.shadow("sm") }]}
    >
      <Icon size={20} color={theme.colors.text} />
    </Tap>
  );
}

/** Filtres en pilules qui défilent (« Tous · Bientôt épuisés · Épuisés »), le choix actif en noir. */
export function FilterPills<T extends string>({ value, options, onChange }: {
  value: T;
  options: { value: T; label: string; count?: number }[];
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Tap
            key={o.value}
            testID={`filter-${o.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.pill, { backgroundColor: active ? theme.colors.primary : theme.colors.surface }]}
          >
            <AppText variant="bodySm" color={active ? "onPrimary" : "text"} style={{ fontFamily: "Inter_600SemiBold" }}>
              {o.count === undefined ? o.label : `${o.label} · ${o.count}`}
            </AppText>
          </Tap>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  search: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, borderRadius: 999 },
  roundBtn: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  pill: { minHeight: 40, paddingHorizontal: 16, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, borderBottomWidth: StyleSheet.hairlineWidth },
  rowIcon: { width: 36, height: 36, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  segmented: { flexDirection: "row", padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  segmentFit: { flex: 0, flexGrow: 1, flexShrink: 1, flexBasis: "auto", paddingHorizontal: 8 },
  empty: { alignItems: "center", gap: 14, paddingTop: 8 },
  emptyStage: { width: 210, height: 170, alignItems: "center", justifyContent: "center" },
  emptyBlob: { position: "absolute", width: 170, height: 150, borderRadius: 75, transform: [{ rotate: "12deg" }, { scaleX: 1.12 }] },
  emptyDot: { position: "absolute", borderRadius: 999 },
  emptyCard: { width: 96, height: 96, borderRadius: 26, alignItems: "center", justifyContent: "center", boxShadow: "0px 10px 24px rgba(15,22,19,0.12)" },
  emptyBadge: { position: "absolute", top: -8, right: -8, width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", borderWidth: 3 },
});
