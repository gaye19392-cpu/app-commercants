import { Text, type TextProps } from "react-native";

import { useTheme, type Colors } from "@/theme";
import type { TypographyToken } from "@/theme/tokens";

type Props = TextProps & {
  variant?: TypographyToken;
  color?: keyof Colors;
  align?: "left" | "center" | "right";
};

/** Texte de l'application : typographie et couleurs du design system uniquement. */
export function AppText({ variant = "bodyMd", color = "text", align, style, ...rest }: Props) {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      style={[theme.type[variant], { color: theme.colors[color], textAlign: align }, style]}
      {...rest}
    />
  );
}

/** Texte principal + ligne secondaire (wolof en mode « Les deux »). */
export function BiText({
  primary,
  secondary,
  variant = "bodyMd",
  color = "text",
  align,
}: {
  primary: string;
  secondary: string | null;
  variant?: TypographyToken;
  color?: keyof Colors;
  align?: "left" | "center" | "right";
}) {
  return (
    <>
      <AppText variant={variant} color={color} align={align}>
        {primary}
      </AppText>
      {secondary ? (
        <AppText variant="bodySm" color="textSecondary" align={align}>
          {secondary}
        </AppText>
      ) : null}
    </>
  );
}
