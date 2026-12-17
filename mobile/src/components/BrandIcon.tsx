/** Logos connus des commerçants : moyens de paiement (espèces, Wave, Orange Money, crédit) et
 *  partage (WhatsApp, SMS). */
import { Layers } from "lucide-react-native";
import type { ReactNode } from "react";
import { Image } from "react-native";

import type { PaymentMethod, SaleMethod } from "@/data/sales";
import { useTheme } from "@/theme";

const LOGOS = {
  whatsapp: require("../../assets/brands/whatsapp.png"),
  sms: require("../../assets/brands/sms.png"),
  wave: require("../../assets/brands/wave.png"),
  orange_money: require("../../assets/brands/orange-money.png"),
  // Fond transparent : ils se posent directement sur la pastille.
  cash: require("../../assets/brands/cash.png"),
  credit: require("../../assets/brands/card.png"),
};
const TRANSPARENT: Brand[] = ["cash", "credit"];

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
        borderRadius: TRANSPARENT.includes(brand) ? 0 : size * 0.24,
        borderWidth: outlined ? 1 : 0,
        borderColor: theme.colors.border,
      }}
    />
  );
}

/** Icône d'un moyen de paiement : espèces, Wave, Orange Money ou crédit. */
export function PaymentIcon({ method, size = 24 }: { method: SaleMethod; size?: number }): ReactNode {
  if (method === "mixed") return <MixedIcon size={size} />;
  return <BrandIcon brand={method} size={size} />;
}

/** Vente payée en plusieurs moyens (espèces + Wave + crédit…). */
function MixedIcon({ size }: { size: number }) {
  const theme = useTheme();
  return <Layers size={size * 0.8} color={theme.colors.primary} strokeWidth={2.2} />;
}

/** Moyens de paiement montrés par leur seul logo (le libellé reste lu par le lecteur d'écran). */
export const LOGO_ONLY: PaymentMethod[] = ["cash", "wave", "orange_money", "credit"];
