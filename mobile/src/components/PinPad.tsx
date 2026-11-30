import { useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { haptic } from "@/lib/feedback";
import { useTheme } from "@/theme";

import { NumPad } from "./NumPad";
import { PinDots } from "./PinDots";

/**
 * Points + pavé numérique : appelle onComplete quand les chiffres sont saisis.
 *
 * - Le code en cours est gardé dans une ref : des appuis rapides (plus rapides qu'un rendu)
 *   ne perdent aucun chiffre.
 * - Pendant la vérification (onComplete asynchrone), les points restent pleins avec un
 *   indicateur, et les appuis sont ignorés ; ils se vident ensuite.
 */
export function PinPad({
  length = 4,
  error,
  onComplete,
  onChange,
  backLabel,
  disabled,
}: {
  length?: number;
  error?: boolean;
  onComplete: (pin: string) => void | Promise<void>;
  onChange?: () => void;
  backLabel: string;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const pinRef = useRef("");
  const [filled, setFilled] = useState(0);
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);

  const update = (pin: string) => {
    pinRef.current = pin;
    setFilled(pin.length);
  };

  const finish = async (pin: string) => {
    checkingRef.current = true;
    setChecking(true);
    try {
      await onComplete(pin);
    } finally {
      checkingRef.current = false;
      setChecking(false);
      update("");
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <PinDots length={length} filled={filled} error={error && filled === 0} />
      <View style={{ height: 20, justifyContent: "center" }}>
        {checking ? <ActivityIndicator size="small" color={theme.colors.primary} testID="pin-checking" /> : null}
      </View>
      <NumPad
        backLabel={backLabel}
        showTripleZero={false}
        onKey={(key) => {
          if (disabled || checkingRef.current) return;
          onChange?.();
          if (key === "back") return update(pinRef.current.slice(0, -1));
          const next = (pinRef.current + key).slice(0, length);
          update(next);
          if (next.length === length) {
            haptic.tap();
            void finish(next);
          }
        }}
      />
    </View>
  );
}
