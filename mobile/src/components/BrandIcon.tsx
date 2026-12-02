/** Logos connus des commerçants : moyens de paiement (Wave, Orange Money) et partage (WhatsApp, SMS). */
import { Banknote, ClipboardList } from "lucide-react-native";
import type { ReactNode } from "react";
import { Image, View } from "react-native";

import type { PaymentMethod } from "@/data/sales";
import { useTheme } from "@/theme";

const LOGOS = {
  whatsapp: require("../../assets/brands/whatsapp.png"),
  sms: require("../../assets/brands/sms.png"),
  wave: require("../../assets/brands/wave.png"),
  orange_money: require("../../assets/brands/orange-money.png"),
};

export type Brand = keyof typeof LOGOS;

export function BrandIcon({ brand, size = 24 }: { brand: Brand; size?: number }) {
  const theme = useTheme();
  // Le logo d'Orange Money a un fond blanc : un fin contour le garde visible sur fond clair.
  const outlined = brand === "orange_money";
  return (
    <Image
      source={LOGOS[brand]}
      accessibilityIgnoresInvertColors
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        borderWidth: outlined ? 1 : 0,
        borderColor: theme.colors.border,
      }}
    />
  );
}

/** Icône d'un moyen de paiement : logo pour Wave et Orange Money, pictogramme sinon. */
export function PaymentIcon({ method, size = 24 }: { method: PaymentMethod; size?: number }): ReactNode {
  const theme = useTheme();
  if (method === "wave" || method === "orange_money") return <BrandIcon brand={method} size={size} />;
  const Icon = method === "credit" ? ClipboardList : Banknote;
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.24, backgroundColor: theme.colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
      <Icon size={size * 0.62} color={theme.colors.primary} />
    </View>
  );
}
