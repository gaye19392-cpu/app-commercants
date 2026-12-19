import { Check, Plus, ReceiptText } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Animated, Easing, Modal, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { formatAmount } from "@/lib/format";
import { useTheme } from "@/theme";

import { AppText } from "./AppText";
import { Button } from "./Button";
import { useCountUp } from "./CountUp";
import { useReduceMotion } from "./Motion";
import { Tap } from "./Tap";

type Props = {
  /** Vente à afficher (null : fenêtre fermée). */
  sale: { total: number; detail: string } | null;
  title: string;
  newSaleLabel: string;
  receiptLabel: string;
  undoLabel: string;
  onNewSale: () => void;
  onReceipt: () => void;
  onUndo: () => void;
};

/**
 * « Vente enregistrée » : une feuille qui monte du bas avec une coche qui éclate en petits
 * confettis et le montant qui défile. « Nouvelle vente » ferme pour enchaîner tout de suite.
 */
export function SaleSuccess({ sale, title, newSaleLabel, receiptLabel, undoLabel, onNewSale, onReceipt, onUndo }: Props) {
  const theme = useTheme();
  return (
    <Modal visible={sale !== null} transparent animationType="none" statusBarTranslucent onRequestClose={onNewSale}>
      {sale ? (
        <Sheet key={`${sale.total}-${sale.detail}`} onClose={onNewSale}>
          <Burst />
          <View style={{ alignItems: "center", gap: 4 }} accessibilityLiveRegion="polite">
            <AppText variant="h2" accessibilityRole="header">{title}</AppText>
            <Amount total={sale.total} />
            <AppText variant="bodySm" color="textSecondary">{sale.detail}</AppText>
          </View>
          <View style={{ gap: 10, alignSelf: "stretch", marginTop: 8 }}>
            <Button testID="success-new-sale" icon={Plus} label={newSaleLabel} onPress={onNewSale} />
            <Button testID="sale-receipt" variant="secondary" icon={ReceiptText} label={receiptLabel} onPress={onReceipt} />
            {undoLabel ? (
              <Tap testID="undo" accessibilityRole="button" hitSlop={8} onPress={onUndo} style={{ alignSelf: "center", paddingVertical: 8 }}>
                <AppText variant="bodySm" style={{ color: theme.colors.textSecondary, textDecorationLine: "underline" }}>{undoLabel}</AppText>
              </Tap>
            ) : null}
          </View>
        </Sheet>
      ) : null}
    </Modal>
  );
}

function Amount({ total }: { total: number }) {
  const shown = useCountUp(total, 900);
  return (
    <AppText variant="amountXl" color="primary" testID="success-amount">
      {formatAmount(shown)}
    </AppText>
  );
}

/** Fond assombri + feuille qui monte avec un ressort. Toucher le fond ferme. */
function Sheet({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  const theme = useTheme();
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) v.setValue(1);
    else Animated.spring(v, { toValue: 1, speed: 14, bounciness: 6, useNativeDriver: true }).start();
  }, [v, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [420, 0] });
  return (
    <View style={styles.fill}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(15,22,19,0.5)", opacity: v }]}>
        <Pressable style={styles.fill} accessibilityRole="button" accessibilityLabel="OK" onPress={onClose} />
      </Animated.View>
      <Animated.View
        testID="sale-success"
        style={[styles.sheet, { backgroundColor: theme.colors.surface, transform: [{ translateY }] }]}
      >
        <SafeAreaView edges={["bottom"]} style={{ alignItems: "center", gap: 14 }}>
          <View style={[styles.grabber, { backgroundColor: theme.colors.border }]} />
          {children}
        </SafeAreaView>
      </Animated.View>
    </View>
  );
}

const PIECES = 14;

/** La coche verte qui apparaît avec un rebond, une onde qui s'élargit et des confettis qui jaillissent. */
function Burst() {
  const theme = useTheme();
  const reduce = useReduceMotion();
  const [pop] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const [wave] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const [burst] = useState(() => new Animated.Value(reduce ? 1 : 0));
  const colors = [theme.colors.primary, "#F29A1F", theme.colors.accent, "#7FD3A6"];
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => {
        const angle = (i / PIECES) * Math.PI * 2 + (i % 2 ? 0.2 : -0.1);
        const dist = 62 + (i % 3) * 16;
        return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, size: 6 + (i % 3) * 2, round: i % 3 === 0, spin: (i % 2 ? 1 : -1) * (120 + i * 15) };
      }),
    [],
  );
  useEffect(() => {
    if (reduce) {
      pop.setValue(1);
      wave.setValue(1);
      burst.setValue(1);
      return;
    }
    Animated.sequence([
      Animated.delay(140),
      Animated.parallel([
        Animated.spring(pop, { toValue: 1, speed: 12, bounciness: 14, useNativeDriver: true }),
        Animated.timing(wave, { toValue: 1, duration: 750, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(burst, { toValue: 1, duration: 800, delay: 60, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
    ]).start();
  }, [pop, wave, burst, reduce]);
  return (
    <View style={styles.burst} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Animated.View
        style={[
          styles.wave,
          {
            backgroundColor: theme.colors.primary,
            opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
            transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] }) }],
          },
        ]}
      />
      {pieces.map((p, i) => (
        <Animated.View
          key={i}
          style={{
            position: "absolute",
            width: p.size,
            height: p.round ? p.size : p.size * 1.7,
            borderRadius: p.round ? p.size / 2 : 2,
            backgroundColor: colors[i % colors.length],
            opacity: burst.interpolate({ inputRange: [0, 0.1, 0.75, 1], outputRange: [0, 1, 1, 0] }),
            transform: [
              { translateX: burst.interpolate({ inputRange: [0, 1], outputRange: [0, p.x] }) },
              { translateY: burst.interpolate({ inputRange: [0, 1], outputRange: [0, p.y] }) },
              { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${p.spin}deg`] }) },
            ],
          }}
        />
      ))}
      <Animated.View style={[styles.circle, { backgroundColor: theme.colors.primary, transform: [{ scale: pop }] }]}>
        <Animated.View
          style={{
            opacity: pop,
            transform: [{ rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ["-35deg", "0deg"] }) }],
          }}
        >
          <Check size={42} strokeWidth={3} color={theme.colors.onPrimary} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
  },
  grabber: { width: 40, height: 5, borderRadius: 3, marginBottom: 6 },
  burst: { width: 180, height: 150, alignItems: "center", justifyContent: "center" },
  wave: { position: "absolute", width: 88, height: 88, borderRadius: 44 },
  circle: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" },
});
