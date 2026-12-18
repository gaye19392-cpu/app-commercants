import { useState } from "react";
import { Animated, Pressable, type GestureResponderEvent, type PressableProps } from "react-native";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Pressable avec un léger rebond : l'élément s'enfonce sous le doigt puis revient en souplesse
 * (le même geste que le menu du bas). Mêmes propriétés que Pressable, y compris `style` et
 * `children` sous forme de fonction ({ pressed }).
 */
export function Tap({ style, children, onPressIn, onPressOut, scaleTo = 0.97, ...rest }: PressableProps & { scaleTo?: number }) {
  const [pressed, setPressed] = useState(false);
  const scale = useState(() => new Animated.Value(1))[0];
  const spring = (toValue: number) => Animated.spring(scale, { toValue, useNativeDriver: true, speed: 40, bounciness: 7 }).start();
  const state = { pressed };
  const resolvedStyle = typeof style === "function" ? style(state) : style;
  const resolvedChildren = typeof children === "function" ? children(state) : children;
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        spring(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        spring(1);
        onPressOut?.(e);
      }}
      style={[resolvedStyle, { transform: [{ scale }] }]}
    >
      {resolvedChildren}
    </AnimatedPressable>
  );
}
