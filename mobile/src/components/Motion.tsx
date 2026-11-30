/**
 * Animations Lottie de la marque (assets/animations/*.json : générées par `npm run lottie`
 * depuis design/tokens.json, ou exportées d'After Effects avec Bodymovin sous le même nom).
 * Si le téléphone demande de réduire les animations, on montre directement l'image finale.
 */
import LottieView from "lottie-react-native";
import { useEffect, useState } from "react";
import { AccessibilityInfo, View } from "react-native";

const SOURCES = {
  success: require("../../assets/animations/success.json"),
  badge: require("../../assets/animations/badge.json"),
};

export type AnimationName = keyof typeof SOURCES;

export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setReduce(v));
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

export function Animation({ name, size = 120, loop = false, testID }: { name: AnimationName; size?: number; loop?: boolean; testID?: string }) {
  const reduce = useReduceMotion();
  return (
    <View testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <LottieView
        source={SOURCES[name]}
        autoPlay={!reduce}
        loop={loop && !reduce}
        progress={reduce ? 1 : undefined}
        style={{ width: size, height: size }}
      />
    </View>
  );
}
