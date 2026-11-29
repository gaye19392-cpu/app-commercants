/**
 * Paiement en ligne (PayDunya : Wave, Orange Money, Free Money, carte).
 * Le téléphone ouvre la page de paiement dans le navigateur, puis, au retour dans
 * l'application, demande l'état au serveur (qui le vérifie lui-même auprès de PayDunya).
 */
import { useEffect, useRef } from "react";
import { AppState, Linking } from "react-native";
import { create } from "zustand";

import { api, type OnlinePayment } from "@/api";
import { useSession } from "@/store/session";

export const usePaymentsConfig = create<{ enabled: boolean; load: () => Promise<void> }>()((set) => ({
  enabled: false,
  async load() {
    if (useSession.getState().demo) return set({ enabled: false });
    try {
      set({ enabled: (await api.paymentsConfig()).enabled });
    } catch {
      // sans internet : on garde la dernière valeur connue
    }
  },
}));

export async function openCheckout(url: string): Promise<void> {
  await Linking.openURL(url);
}

/**
 * Vérifie l'état d'un paiement à chaque retour dans l'application et toutes les 5 s
 * pendant 2 minutes, jusqu'à un état final.
 */
export function usePaymentWatcher(paymentId: string | null, onFinal: (p: OnlinePayment) => void) {
  const done = useRef(false);
  const callback = useRef(onFinal);
  useEffect(() => {
    callback.current = onFinal;
  });
  useEffect(() => {
    if (!paymentId) return;
    done.current = false;
    const check = async () => {
      if (done.current) return;
      try {
        const p = await api.payment(paymentId);
        if (p.status !== "pending") {
          done.current = true;
          callback.current(p);
        }
      } catch {
        // réseau : on réessaiera
      }
    };
    const sub = AppState.addEventListener("change", (state) => state === "active" && void check());
    const started = Date.now();
    const timer = setInterval(() => (Date.now() - started > 120_000 ? clearInterval(timer) : void check()), 5000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [paymentId]);
}
