/** Dernière formule connue (gardée sur le téléphone pour fonctionner hors ligne). */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { api, type SubscriptionOut } from "@/api";
import { addDays, todayIso } from "@/domain/debts";
import { kvStorage } from "@/lib/storage";
import { useSession } from "@/store/session";

type State = {
  sub: SubscriptionOut | null;
  refresh: () => Promise<void>;
  startTrial: () => Promise<void>;
  clear: () => void;
};

const DEMO: SubscriptionOut = {
  plan: "free",
  status: "none",
  current_period_end: null,
  trial_available: true,
  trial_days: 30,
  premium_features: ["sms_reminders", "multi_shop"],
  prices: { month: 2000, year: 20000 },
  support_whatsapp: null,
};

export const useSubscription = create<State>()(
  persist(
    (set, get) => ({
      sub: null,
      async refresh() {
        if (useSession.getState().demo) {
          set({ sub: get().sub ?? DEMO });
          return;
        }
        set({ sub: await api.subscription() });
      },
      async startTrial() {
        if (useSession.getState().demo) {
          const sub = get().sub ?? DEMO;
          set({ sub: { ...sub, plan: "premium", status: "trialing", trial_available: false, current_period_end: `${addDays(todayIso(), sub.trial_days)}T00:00:00Z` } });
          return;
        }
        set({ sub: await api.startTrial() });
      },
      clear: () => set({ sub: null }),
    }),
    { name: "subscription", storage: createJSONStorage(() => kvStorage), partialize: (s) => ({ sub: s.sub }) },
  ),
);
