import type { LucideIcon } from "lucide-react-native";
import { ChevronRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";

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
  testID,
}: {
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
      {Icon ? <Icon size={20} color={theme.colors[danger ? "danger" : "primary"]} /> : null}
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
    return <View style={[styles.row, { borderBottomColor: theme.colors.border }]} testID={testID}>{content}</View>;
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { borderBottomColor: theme.colors.border, opacity: pressed ? 0.7 : 1 }]}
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
    <View style={[styles.segmented, { backgroundColor: theme.colors["surfaceMuted"], borderRadius: theme.radius.md }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, { borderRadius: theme.radius.sm, backgroundColor: active ? theme.colors.surface : "transparent" }]}
          >
            <AppText variant="bodyMd" color={active ? "primary" : "textSecondary"} style={{ fontFamily: "Inter_600SemiBold" }}>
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

const styles = StyleSheet.create({
  notice: { flexDirection: "row", alignItems: "flex-start", gap: 8, padding: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  segmented: { flexDirection: "row", padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center" },
  emptyArt: { height: 140, alignItems: "center", justifyContent: "center" },
});
