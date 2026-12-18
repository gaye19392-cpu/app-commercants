import { Check } from "lucide-react-native";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

/** Feuille du bas avec une liste de choix (langue, thème, mode d'utilisation…). */
export function OptionSheet<T extends string>({
  visible,
  title,
  value,
  options,
  onChange,
  onClose,
}: {
  visible: boolean;
  title: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={title} />
      <SafeAreaView
        edges={["bottom"]}
        style={[styles.sheet, { backgroundColor: theme.colors.surface, borderTopLeftRadius: theme.radius.xl, borderTopRightRadius: theme.radius.xl }]}
      >
        <View style={[styles.handle, { backgroundColor: theme.colors.border }]} />
        <AppText variant="h2" style={{ marginBottom: 8 }}>
          {title}
        </AppText>
        {options.map((o) => (
          <Tap
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: o.value === value }}
            onPress={() => {
              onChange(o.value);
              onClose();
            }}
            style={[styles.option, { borderBottomColor: theme.colors.border }]}
          >
            <AppText variant="bodyLg">{o.label}</AppText>
            {o.value === value ? <Check size={20} color={theme.colors.primary} /> : null}
          </Tap>
        ))}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)" },
  sheet: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  option: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth },
});
