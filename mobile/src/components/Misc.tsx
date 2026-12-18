import type { LucideIcon } from "lucide-react-native";
import { ChevronRight, Search } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";

import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";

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
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: theme.colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.7 : 1 }]}
    >
      {content}
    </Pressable>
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
          <Pressable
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
          </Pressable>
        );
      })}
    </View>
  );
}

/** État vide : illustration (icône), titre, texte d'aide, action. */
export function EmptyState({ icon: Icon, title, text, action }: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: 16 }}>
      <View style={[styles.emptyArt, { backgroundColor: theme.colors["primarySoft"], borderRadius: theme.radius.xl }]}>
        <Icon size={56} color={theme.colors.primary} strokeWidth={1.75} />
      </View>
      <AppText variant="h2">{title}</AppText>
      <AppText color="textSecondary">{text}</AppText>
      {action}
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
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.roundBtn, { backgroundColor: theme.colors.surface, opacity: pressed ? 0.7 : 1, ...theme.shadow("sm") }]}
    >
      <Icon size={20} color={theme.colors.text} />
    </Pressable>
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
          <Pressable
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
          </Pressable>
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
  emptyArt: { height: 140, alignItems: "center", justifyContent: "center" },
});
