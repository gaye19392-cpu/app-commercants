import { Check, CloudOff, Loader, Smartphone, TriangleAlert, type LucideIcon } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { Animated, StyleSheet, View } from "react-native";

import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";
import { syncLabel, useSyncState, type SyncLabel } from "@/store/sync";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

const LOOK: Record<SyncLabel, { icon: LucideIcon; color: keyof Colors }> = {
  synced: { icon: Check, color: "primary" },
  local: { icon: Smartphone, color: "textSecondary" },
  pending: { icon: Loader, color: "accentText" },
  offline: { icon: CloudOff, color: "textSecondary" },
  offline_pending: { icon: CloudOff, color: "textSecondary" },
  error: { icon: TriangleAlert, color: "warning" },
};

/** Libellé et apparence de l'état de synchronisation actuel. */
function useSyncLook() {
  const { t } = useTranslation();
  const state = useSyncState();
  const signedIn = useSession((s) => s.status === "signedIn" && !s.demo);
  // Avant la connexion, tout est seulement sur le téléphone.
  const label: SyncLabel = signedIn ? syncLabel(state) : "local";
  return { ...LOOK[label], label, text: t(`sync.${label}`, { count: state.pendingCount }) };
}

/** Petit indicateur en toutes lettres : « ✓ Synchronisé », « Enregistré sur le téléphone »… */
export function SyncStatus() {
  const theme = useTheme();
  const { icon: Icon, color, text } = useSyncLook();
  return (
    <View style={styles.row} testID="sync-status" accessibilityRole="text">
      <Icon size={12} color={theme.colors[color]} />
      <AppText variant="caption" color={color}>
        {text}
      </AppText>
    </View>
  );
}

/**
 * Pastille discrète collée au titre : une coche verte quand tout est synchronisé, sinon un
 * téléphone, un nuage barré ou une alerte. La toucher affiche la phrase complète 3 secondes.
 */
export function SyncBadge() {
  const theme = useTheme();
  const { icon: Icon, color, label, text } = useSyncLook();
  const [open, setOpen] = useState(false);
  const [fade] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (v: boolean) => {
    setOpen(v);
    Animated.timing(fade, { toValue: v ? 1 : 0, duration: 180, useNativeDriver: true }).start();
  };
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const good = label === "synced";
  return (
    <Tap
      testID="sync-status"
      accessibilityRole="button"
      accessibilityLabel={text}
      hitSlop={10}
      scaleTo={0.9}
      onPress={() => {
        if (timer.current) clearTimeout(timer.current);
        show(!open);
        if (!open) timer.current = setTimeout(() => show(false), 3000);
      }}
      style={styles.badgeRow}
    >
      <View style={[styles.badge, { backgroundColor: theme.colors[good ? "primarySoft" : "surfaceMuted"] }]}>
        <Icon size={13} color={theme.colors[color]} strokeWidth={2.4} />
      </View>
      {open ? (
        <Animated.View style={{ opacity: fade }}>
          <AppText variant="caption" color={color} numberOfLines={1}>
            {text}
          </AppText>
        </Animated.View>
      ) : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  badgeRow: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  badge: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
});
