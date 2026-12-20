/** Préférences de l'utilisateur et progression de l'onboarding (persistées localement). */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { kvStorage } from "@/lib/storage";

export type Language = "fr" | "wo" | "both";
export type UsageMode = "icons" | "voice" | "text";
export type MainDifficulty = "debts" | "profit" | "stock" | "customers" | "financing";
export type ColorSchemePref = "system" | "light" | "dark";

export type OnboardingStep =
  | "language"
  | "sign-in"
  | "pin"
  | "usage-mode"
  | "difficulty"
  | "tutorial"
  | "shop"
  | "done";

type SettingsState = {
  language: Language | null; // null = pas encore choisie (premier lancement)
  usageMode: UsageMode;
  mainDifficulty: MainDifficulty | null;
  colorScheme: ColorSchemePref;
  wifiOnlySync: boolean;
  biometricsEnabled: boolean;
  onboardingStep: OnboardingStep;
  deviceId: string | null;
  /** Montant du jour masqué sur l'accueil (bouton œil), pour ne pas l'afficher devant les clients. */
  hideAmounts: boolean;
  /** Boutique ouverte quand le compte en a plusieurs. */
  activeShopId: string | null;
  /** Rappel du soir : résumé des ventes de l'équipe (patron). */
  staffReminder: boolean;
  /** Rappel du matin : produits à racheter (patron et gérant). */
  restockReminder: boolean;
  /** Bilan du mois : notification le 1er (patron et gérant). */
  monthlyReminder: boolean;
  /** Alerte des dates de péremption à 8 h. */
  expiryReminder: boolean;
  /** Dernier bilan ouvert (« AAAA-MM ») : l'accueil n'en parle plus ensuite. */
  monthlySeen: string | null;
  /** Dernier mois (« AAAA-MM ») où l'objectif atteint a été fêté : une seule fois par mois. */
  goalCelebrated: string | null;
  /** Hausses de prix d'achat écartées (« Garder mon prix ») : identifiants des changements. */
  priceDismissed: string[];
  /** Rappels de dettes : notification du matin, ton et langue du message, numéro de paiement. */
  debtReminder: boolean;
  debtTone: "gentle" | "firm";
  debtLang: "fr" | "wo";
  /** Numéro Wave / Orange Money ajouté au message (null : pas de numéro). */
  debtPayNumber: string | null;
  setLanguage: (language: Language) => void;
  setUsageMode: (mode: UsageMode) => void;
  setMainDifficulty: (difficulty: MainDifficulty) => void;
  setColorScheme: (scheme: ColorSchemePref) => void;
  setWifiOnlySync: (value: boolean) => void;
  setBiometricsEnabled: (value: boolean) => void;
  setOnboardingStep: (step: OnboardingStep) => void;
  setDeviceId: (id: string) => void;
  setHideAmounts: (value: boolean) => void;
  setActiveShopId: (id: string | null) => void;
  setStaffReminder: (value: boolean) => void;
  setRestockReminder: (value: boolean) => void;
  setMonthlyReminder: (value: boolean) => void;
  setExpiryReminder: (value: boolean) => void;
  setMonthlySeen: (month: string) => void;
  setGoalCelebrated: (month: string) => void;
  dismissPrice: (changeId: string) => void;
  setDebtReminder: (value: boolean) => void;
  setDebtMessage: (patch: Partial<{ debtTone: "gentle" | "firm"; debtLang: "fr" | "wo"; debtPayNumber: string | null }>) => void;
  reset: () => void;
};

const initial = {
  language: null,
  usageMode: "icons" as UsageMode,
  mainDifficulty: null,
  colorScheme: "system" as ColorSchemePref,
  wifiOnlySync: false,
  biometricsEnabled: false,
  onboardingStep: "language" as OnboardingStep,
  deviceId: null,
  hideAmounts: false,
  activeShopId: null as string | null,
  staffReminder: false,
  restockReminder: true,
  monthlyReminder: true,
  expiryReminder: true,
  monthlySeen: null as string | null,
  goalCelebrated: null as string | null,
  priceDismissed: [] as string[],
  debtReminder: true,
  debtTone: "gentle" as "gentle" | "firm",
  debtLang: "fr" as "fr" | "wo",
  debtPayNumber: null as string | null,
};

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      ...initial,
      setLanguage: (language) => set({ language }),
      setUsageMode: (usageMode) => set({ usageMode }),
      setMainDifficulty: (mainDifficulty) => set({ mainDifficulty }),
      setColorScheme: (colorScheme) => set({ colorScheme }),
      setWifiOnlySync: (wifiOnlySync) => set({ wifiOnlySync }),
      setBiometricsEnabled: (biometricsEnabled) => set({ biometricsEnabled }),
      setOnboardingStep: (onboardingStep) => set({ onboardingStep }),
      setDeviceId: (deviceId) => set({ deviceId }),
      setHideAmounts: (hideAmounts) => set({ hideAmounts }),
      setActiveShopId: (activeShopId) => set({ activeShopId }),
      setStaffReminder: (staffReminder) => set({ staffReminder }),
      setRestockReminder: (restockReminder) => set({ restockReminder }),
      setMonthlyReminder: (monthlyReminder) => set({ monthlyReminder }),
      setExpiryReminder: (expiryReminder) => set({ expiryReminder }),
      setMonthlySeen: (monthlySeen) => set({ monthlySeen }),
      setGoalCelebrated: (goalCelebrated) => set({ goalCelebrated }),
      setDebtReminder: (debtReminder) => set({ debtReminder }),
      setDebtMessage: (patch) => set(patch),
      dismissPrice: (id) => set((s) => ({ priceDismissed: [...s.priceDismissed.filter((x) => x !== id), id].slice(-200) })),
      // Déconnexion : on garde la langue (l'écran de connexion reste dans sa langue).
      reset: () => set((s) => ({ ...initial, language: s.language, deviceId: s.deviceId })),
    }),
    {
      name: "settings",
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({
        language: s.language,
        usageMode: s.usageMode,
        mainDifficulty: s.mainDifficulty,
        colorScheme: s.colorScheme,
        wifiOnlySync: s.wifiOnlySync,
        biometricsEnabled: s.biometricsEnabled,
        onboardingStep: s.onboardingStep,
        deviceId: s.deviceId,
        hideAmounts: s.hideAmounts,
        activeShopId: s.activeShopId,
        staffReminder: s.staffReminder,
        restockReminder: s.restockReminder,
        monthlyReminder: s.monthlyReminder,
        expiryReminder: s.expiryReminder,
        monthlySeen: s.monthlySeen,
        goalCelebrated: s.goalCelebrated,
        priceDismissed: s.priceDismissed,
        debtReminder: s.debtReminder,
        debtTone: s.debtTone,
        debtLang: s.debtLang,
        debtPayNumber: s.debtPayNumber,
      }),
    },
  ),
);
