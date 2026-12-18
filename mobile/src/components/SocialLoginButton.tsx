import { ChevronRight, Phone } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";

import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Tap } from "./Tap";

/** Google et téléphone. Apple utilise le bouton officiel du système
 *  (AppleAuthenticationButton), exigé par Apple. */
type Provider = "google" | "phone";

/** Logo « G » officiel de Google (règles d'identité de marque du bouton de connexion). */
function GoogleLogo() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

export function SocialLoginButton({
  provider,
  label,
  onPress,
  loading,
  chevron = false,
}: {
  provider: Provider;
  label: string;
  onPress: () => void;
  loading?: boolean;
  /** Petite flèche à droite (page de connexion). */
  chevron?: boolean;
}) {
  const theme = useTheme();
  const look = {
    google: { bg: theme.colors.surface, fg: theme.colors.text, border: theme.colors.border },
    phone: { bg: theme.colors.primary, fg: theme.colors["onPrimary"], border: theme.colors.primary },
  }[provider];
  return (
    <Tap
      testID={`login-${provider}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: !!loading, disabled: !!loading }}
      disabled={loading}
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: theme.size["buttonLg"],
          borderRadius: theme.radius.full,
          backgroundColor: look.bg,
          borderColor: look.border,
          opacity: loading ? 0.6 : pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.icon}>
        {provider === "google" ? <GoogleLogo /> : null}
        {provider === "phone" ? <Phone size={20} color={look.fg} /> : null}
      </View>
      <AppText variant="bodyMd" style={{ color: look.fg, fontFamily: "Inter_600SemiBold" }}>
        {label}
      </AppText>
      {chevron ? (
        <View style={styles.chevron}>
          <ChevronRight size={20} color={look.fg} />
        </View>
      ) : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, borderWidth: 1 },
  icon: { width: 22, alignItems: "center" },
  chevron: { position: "absolute", right: 18 },
});
