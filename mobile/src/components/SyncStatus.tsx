import { Check, CloudOff, Loader, Smartphone, TriangleAlert, type LucideIcon } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";
import { syncLabel, useSyncState, type SyncLabel } from "@/store/sync";
import { useTheme, type Colors } from "@/theme";

import { AppText } from "./AppText";

const LOOK: Record<SyncLabel, { icon: LucideIcon; color: keyof Colors }> = {
  synced: { icon: Check, color: "primary" },
  local: { icon: Smartphone, color: "textSecondary" },
  pending: { icon: Loader, color: "accentText" },
  offline: { icon: CloudOff, color: "textSecondary" },
  offline_pending: { icon: CloudOff, color: "textSecondary" },
  error: { icon: TriangleAlert, color: "warning" },
};

/** Petit indicateur sous le titre : « ✓ Synchronisé », « Enregistré sur le téléphone »… */
export function SyncStatus() {
  const theme = useTheme();
  const { t } = useTranslation();
  const state = useSyncState();
  const signedIn = useSession((s) => s.status === "signedIn" && !s.demo);
  // Avant la connexion, tout est seulement sur le téléphone.
  const label: SyncLabel = signedIn ? syncLabel(state) : "local";
  const { icon: Icon, color } = LOOK[label];
  return (
    <View style={styles.row} testID="sync-status" accessibilityRole="text">
      <Icon size={12} color={theme.colors[color]} />
      <AppText variant="caption" color={color}>
        {t(`sync.${label}`, { count: state.pendingCount })}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", alignItems: "center", gap: 4 } });
