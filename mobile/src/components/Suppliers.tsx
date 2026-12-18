/** Fournisseurs : une ligne de la liste (nom, dernier mouvement, ce qu'on lui doit). */
import { ChevronRight } from "lucide-react-native";
import { StyleSheet, View } from "react-native";

import type { SupplierLine } from "@/domain/suppliers";
import { useTranslation } from "@/i18n";
import { formatAmount, formatDay } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Avatar } from "./Debts";
import { Tap } from "./Tap";

export function SupplierRow({ line, onPress, testID }: { line: SupplierLine; onPress: () => void; testID?: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const owes = line.owed > 0;
  const status = owes
    ? line.lastAt
      ? t("suppliers.last", { date: formatDay(line.lastAt) })
      : ""
    : line.owed < 0
      ? t("suppliers.advance", { amount: formatAmount(-line.owed) })
      : line.lastAt
        ? t("suppliers.up_to_date")
        : t("suppliers.never");
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${line.name}, ${owes ? `${t("suppliers.owe")} ${formatAmount(line.owed)}` : status}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: theme.colors.surface, borderRadius: theme.radius.lg, opacity: pressed ? 0.85 : 1, ...theme.shadow("sm") },
      ]}
    >
      <Avatar name={line.name} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }} numberOfLines={1}>{line.name}</AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <AppText variant="caption" color={owes ? "textSecondary" : "primary"} numberOfLines={1} style={{ flex: 1 }}>{status}</AppText>
          {owes ? (
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_700Bold" }}>{formatAmount(line.owed)}</AppText>
          ) : null}
        </View>
      </View>
      <ChevronRight size={18} color={theme.colors.textSecondary} />
    </Tap>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 14 },
});
