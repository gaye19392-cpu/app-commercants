import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

/**
 * Dégradé de la couleur du fond, transparent en haut, posé juste au-dessus d'une barre fixe
 * (bouton du bas, menu) : le contenu s'y efface au lieu d'être coupé net.
 */
export function FadeEdge({ color, height = 28 }: { color: string; height?: number }) {
  const id = `fade-${height}`;
  return (
    <View pointerEvents="none" style={[styles.fade, { top: -height, height }]}>
      <Svg width="100%" height={height}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={height} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({ fade: { position: "absolute", left: 0, right: 0 } });
