// FICHIER GÉNÉRÉ par scripts/build-tokens.ts depuis design/tokens.json : ne pas modifier.
export const tokens = {
  "color": {
    "light": {
      "primary": "#1B7F4C",
      "primaryPressed": "#146038",
      "primarySoft": "#E6F4EC",
      "onPrimary": "#FFFFFF",
      "accent": "#E8870E",
      "accentSoft": "#FDF1E1",
      "accentText": "#A85A06",
      "onAccent": "#1F2421",
      "background": "#FBF8F3",
      "surface": "#FFFFFF",
      "surfaceMuted": "#F3EFE8",
      "text": "#1F2421",
      "textSecondary": "#5E6660",
      "border": "#E6E1D8",
      "success": "#1B7F4C",
      "warning": "#A85A06",
      "danger": "#C8372D",
      "dangerSoft": "#FBEAE8",
      "info": "#2563EB",
      "infoSoft": "#EAF1FE",
      "whatsapp": "#1B7F4C",
      "apple": "#000000",
      "onApple": "#FFFFFF"
    },
    "dark": {
      "primary": "#3FB57A",
      "primaryPressed": "#2E9A63",
      "primarySoft": "#183A28",
      "onPrimary": "#0E1A13",
      "accent": "#F5A33B",
      "accentSoft": "#3A2A12",
      "accentText": "#F5A33B",
      "onAccent": "#1F2421",
      "background": "#121614",
      "surface": "#1C211E",
      "surfaceMuted": "#252B27",
      "text": "#F2EFEA",
      "textSecondary": "#A9B0AB",
      "border": "#2C332F",
      "success": "#3FB57A",
      "warning": "#F5A33B",
      "danger": "#EF6B60",
      "dangerSoft": "#3A1D1A",
      "info": "#6EA0FF",
      "infoSoft": "#1A2640",
      "whatsapp": "#3FB57A",
      "apple": "#FFFFFF",
      "onApple": "#000000"
    }
  },
  "font": {
    "family": {
      "regular": "Inter_400Regular",
      "medium": "Inter_500Medium",
      "semibold": "Inter_600SemiBold",
      "bold": "Inter_700Bold"
    }
  },
  "typography": {
    "amountXl": {
      "fontFamily": "Inter_700Bold",
      "fontSize": 40,
      "lineHeight": 48
    },
    "amountLg": {
      "fontFamily": "Inter_700Bold",
      "fontSize": 28,
      "lineHeight": 36
    },
    "h1": {
      "fontFamily": "Inter_600SemiBold",
      "fontSize": 24,
      "lineHeight": 32
    },
    "h2": {
      "fontFamily": "Inter_600SemiBold",
      "fontSize": 20,
      "lineHeight": 28
    },
    "bodyLg": {
      "fontFamily": "Inter_500Medium",
      "fontSize": 18,
      "lineHeight": 26
    },
    "bodyMd": {
      "fontFamily": "Inter_400Regular",
      "fontSize": 16,
      "lineHeight": 24
    },
    "bodySm": {
      "fontFamily": "Inter_400Regular",
      "fontSize": 14,
      "lineHeight": 20
    },
    "caption": {
      "fontFamily": "Inter_500Medium",
      "fontSize": 12,
      "lineHeight": 16
    }
  },
  "space": {
    "1": 4,
    "2": 8,
    "3": 12,
    "4": 16,
    "6": 24,
    "8": 32,
    "12": 48
  },
  "radius": {
    "sm": 8,
    "md": 12,
    "lg": 16,
    "xl": 24,
    "full": 999
  },
  "shadow": {
    "sm": {
      "offsetX": 0,
      "offsetY": 2,
      "blur": 8,
      "color": "#1F2421",
      "opacity": 0.08
    },
    "md": {
      "offsetX": 0,
      "offsetY": 4,
      "blur": 16,
      "color": "#1F2421",
      "opacity": 0.1
    }
  },
  "motion": {
    "duration": {
      "instant": 100,
      "fast": 150,
      "base": 250,
      "slow": 400,
      "celebrate": 1200
    },
    "easing": {
      "standard": [
        0.2,
        0,
        0,
        1
      ],
      "enter": [
        0,
        0,
        0,
        1
      ],
      "exit": [
        0.3,
        0,
        1,
        1
      ],
      "emphasized": [
        0.34,
        1.56,
        0.64,
        1
      ]
    }
  },
  "size": {
    "touchMin": 48,
    "buttonMd": 48,
    "buttonLg": 56,
    "bigAction": 88,
    "numpadKey": 64,
    "screenGutter": 16
  }
} as const;

export type ColorScheme = keyof typeof tokens.color;
export type ColorToken = keyof typeof tokens.color.light;
export type TypographyToken = keyof typeof tokens.typography;
