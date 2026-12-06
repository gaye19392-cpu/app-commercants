import { Square, Volume2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";

import { useTranslation } from "@/i18n";
import { voice } from "@/lib/voice";
import { useTheme } from "@/theme";

/** Bouton haut-parleur rond : lit le texte de l'écran à voix haute. */
export function VoiceButton({ text, size = 44 }: { text: string; size?: number }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => voice.stop(), []);
  const Icon = playing ? Square : Volume2;
  return (
    <Pressable
      testID="voice-button"
      accessibilityRole="button"
      accessibilityLabel={playing ? t("common.stop_listening") : t("common.listen")}
      hitSlop={8}
      onPress={() => {
        if (playing) {
          voice.stop();
          setPlaying(false);
        } else {
          setPlaying(true);
          voice.speak(text, () => setPlaying(false));
        }
      }}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: playing || pressed ? theme.colors.primary : theme.colors.surface,
        ...theme.shadow("sm"),
      })}
    >
      <Icon size={20} color={playing ? theme.colors["onPrimary"] : theme.colors.primary} />
    </Pressable>
  );
}
