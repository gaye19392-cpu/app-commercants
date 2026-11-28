import { useState } from "react";
import { View } from "react-native";

import { haptic } from "@/lib/feedback";

import { NumPad } from "./NumPad";
import { PinDots } from "./PinDots";

/** Points + pavé numérique : appelle onComplete quand les 4 chiffres sont saisis. */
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
  onComplete: (pin: string) => void;
  onChange?: () => void;
  backLabel: string;
  disabled?: boolean;
}) {
  const [pin, setPin] = useState("");
  return (
    <View style={{ gap: 8 }}>
      <PinDots length={length} filled={pin.length} error={error && pin.length === 0} />
      <NumPad
        backLabel={backLabel}
        showTripleZero={false}
        onKey={(key) => {
          if (disabled) return;
          onChange?.();
          if (key === "back") return setPin((p) => p.slice(0, -1));
          const next = (pin + key).slice(0, length);
          if (next.length === length) {
            setPin("");
            haptic.tap();
            onComplete(next);
          } else setPin(next);
        }}
      />
    </View>
  );
}
