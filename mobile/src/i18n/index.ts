/**
 * Traductions français / wolof.
 *
 * wo.json contient les mêmes clés que fr.json. Une valeur vide = pas encore traduite :
 * le français s'affiche à la place. Les traductions wolof doivent être écrites ou
 * validées par un locuteur natif (npm run i18n:check liste ce qui manque).
 */
/* eslint-disable import/no-named-as-default-member -- usage standard de l'instance i18next */
import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";

import { useSettings, type Language } from "@/store/settings";

import fr from "./fr.json";
import wo from "./wo.json";

void i18n.use(initReactI18next).init({
  resources: { fr: { translation: fr }, wo: { translation: wo } },
  lng: "fr",
  fallbackLng: "fr",
  returnEmptyString: false,
  interpolation: { escapeValue: false },
});

export function applyLanguage(language: Language | null): void {
  const lng = language === "wo" ? "wo" : "fr";
  if (i18n.language !== lng) void i18n.changeLanguage(lng);
}

/** Vrai si la clé a une vraie traduction wolof. */
export function hasWolof(key: string): boolean {
  const value = i18n.getResource("wo", "translation", key);
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Texte principal + ligne secondaire en wolof (mode « Les deux »), comme sur les maquettes.
 * La ligne secondaire n'apparaît que si la traduction wolof existe.
 */
export function useBilingual() {
  const { t } = useTranslation();
  const language = useSettings((s) => s.language);
  return (key: string, options: Record<string, unknown> = {}) => {
    const primary = t(key, options) as string;
    const secondary =
      language === "both" && hasWolof(key)
        ? (i18n.t(key, { ...options, lng: "wo" }) as string)
        : null;
    return { primary, secondary };
  };
}

export { i18n, useTranslation };
