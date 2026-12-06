// FICHIER GÉNÉRÉ par scripts/build-tokens.ts depuis design/tokens.json : ne pas modifier.
export const tokens = {
  "color": {
    "light": {
      "primary": "#1B7F4C",
      "primaryPressed": "#146038",
      "primarySoft": "#E5F4EB",
      "onPrimary": "#FFFFFF",
      "accent": "#0F1613",
      "accentSoft": "#EDF0EE",
      "accentText": "#0F1613",
      "onAccent": "#FFFFFF",
      "background": "#F3F5F4",
      "surface": "#FFFFFF",
      "surfaceMuted": "#EDF0EE",
      "text": "#0F1613",
      "textSecondary": "#6B746F",
      "border": "#E3E8E5",
      "success": "#1B7F4C",
      "warning": "#0F1613",
      "danger": "#C8372D",
      "dangerSoft": "#FDECEA",
      "info": "#0F1613",
      "infoSoft": "#EDF0EE",
      "whatsapp": "#1B7F4C",
      "apple": "#000000",
      "onApple": "#FFFFFF",
      "ink": "#0F1613",
      "onInk": "#FFFFFF"
    },
    "dark": {
      "primary": "#3FB57A",
      "primaryPressed": "#2E9A63",
      "primarySoft": "#14301F",
      "onPrimary": "#0E1A13",
      "accent": "#F1F4F2",
      "accentSoft": "#1E2420",
      "accentText": "#F1F4F2",
      "onAccent": "#0F1613",
      "background": "#0B0F0D",
      "surface": "#151A17",
      "surfaceMuted": "#1E2420",
      "text": "#F1F4F2",
      "textSecondary": "#9AA39E",
      "border": "#262D29",
      "success": "#3FB57A",
      "warning": "#F1F4F2",
      "danger": "#EF6B60",
      "dangerSoft": "#3A1D1A",
      "info": "#F1F4F2",
      "infoSoft": "#1E2420",
      "whatsapp": "#3FB57A",
      "apple": "#FFFFFF",
      "onApple": "#000000",
      "ink": "#F1F4F2",
      "onInk": "#0F1613"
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
      "lineHeight": 46,
      "letterSpacing": -1
    },
    "amountLg": {
      "fontFamily": "Inter_700Bold",
      "fontSize": 28,
      "lineHeight": 34,
      "letterSpacing": -0.5
    },
    "h1": {
      "fontFamily": "Inter_700Bold",
      "fontSize": 28,
      "lineHeight": 34,
      "letterSpacing": -0.6
    },
    "h2": {
      "fontFamily": "Inter_700Bold",
      "fontSize": 18,
      "lineHeight": 24,
      "letterSpacing": -0.2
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
    "sm": 10,
    "md": 14,
    "lg": 20,
    "xl": 28,
    "full": 999
  },
  "shadow": {
    "sm": {
      "offsetX": 0,
      "offsetY": 4,
      "blur": 20,
      "color": "#0F1613",
      "opacity": 0.05
    },
    "md": {
      "offsetX": 0,
      "offsetY": 10,
      "blur": 30,
      "color": "#0F1613",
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
