import { ChevronDown } from "lucide-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { OptionSheet } from "./OptionSheet";

type LabelProps = { label: string; secondary?: string | null; error?: string | null };

function FieldLabel({ label, secondary }: LabelProps) {
  return (
    <View style={{ gap: 2 }}>
      <AppText variant="bodySm" style={{ fontFamily: "Inter_600SemiBold" }}>
        {label}
      </AppText>
      {secondary ? (
        <AppText variant="bodySm" color="textSecondary">
          {secondary}
        </AppText>
      ) : null}
    </View>
  );
}

/** Champ de saisie avec libellé (et ligne wolof facultative). */
export function TextField({ label, secondary, error, style, ...input }: LabelProps & TextInputProps) {
  const theme = useTheme();
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel label={label} secondary={secondary} />
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.colors["textSecondary"]}
        style={[
          theme.type["bodyMd"],
          styles.input,
          {
            color: theme.colors.text,
            backgroundColor: theme.colors.surface,
            borderColor: error ? theme.colors.danger : theme.colors.surface,
            borderRadius: theme.radius.md,
          },
          style,
        ]}
        {...input}
      />
      {error ? (
        <AppText variant="bodySm" color="danger">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

/** Liste de choix qui s'ouvre en feuille du bas (ex. activité de la boutique). */
export function SelectField<T extends string>({
  label,
  secondary,
  value,
  options,
  onChange,
}: LabelProps & { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? "";
  return (
    <View style={{ gap: 8 }}>
      <FieldLabel label={label} secondary={secondary} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${current}`}
        onPress={() => setOpen(true)}
        style={[
          styles.input,
          styles.select,
          { backgroundColor: theme.colors.surface, borderColor: theme.colors.surface, borderRadius: theme.radius.md },
        ]}
      >
        <AppText>{current}</AppText>
        <ChevronDown size={18} color={theme.colors["textSecondary"]} />
      </Pressable>
      <OptionSheet
        visible={open}
        title={label}
        value={value}
        options={options}
        onChange={onChange}
        onClose={() => setOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 54, borderWidth: 1.5, paddingHorizontal: 16 },
  select: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
