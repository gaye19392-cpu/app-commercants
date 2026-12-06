/** Thème : couleurs, typographies et espacements issus de design/tokens.json (Figma). */
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme, type TextStyle } from "react-native";

import { useSettings } from "@/store/settings";

import { tokens, type ColorToken, type TypographyToken } from "./tokens";

export type Colors = Record<ColorToken, string>;

export type Theme = {
  scheme: "light" | "dark";
  colors: Colors;
  type: Record<TypographyToken, TextStyle>;
  space: typeof tokens.space;
  radius: typeof tokens.radius;
  size: typeof tokens.size;
  shadow: (level: "sm" | "md") => object;
};

function buildTheme(scheme: "light" | "dark"): Theme {
  const type = Object.fromEntries(
    Object.entries(tokens.typography).map(([name, t]) => [
      name,
      {
        fontFamily: t.fontFamily,
        fontSize: t.fontSize,
        lineHeight: t.lineHeight,
        ...("letterSpacing" in t ? { letterSpacing: t.letterSpacing } : {}),
      },
    ]),
  ) as Record<TypographyToken, TextStyle>;
  return {
    scheme,
    colors: tokens.color[scheme],
    type,
    space: tokens.space,
    radius: tokens.radius,
    size: tokens.size,
    shadow: (level) => {
      const s = tokens.shadow[level];
      return {
        shadowColor: s.color,
        shadowOffset: { width: s.offsetX, height: s.offsetY },
        shadowOpacity: scheme === "dark" ? 0 : s.opacity,
        shadowRadius: s.blur / 2,
        elevation: level === "sm" ? 2 : 6,
      };
    },
  };
}

const ThemeContext = createContext<Theme>(buildTheme("light"));

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const pref = useSettings((s) => s.colorScheme);
  const scheme = pref === "system" ? (system === "dark" ? "dark" : "light") : pref;
  const theme = useMemo(() => buildTheme(scheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

/** Impose un thème à une partie de l'application. */
export function ForceScheme({ scheme, children }: { scheme: "light" | "dark"; children: ReactNode }) {
  const theme = useMemo(() => buildTheme(scheme), [scheme]);
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  return useContext(ThemeContext);
}

export { tokens };
