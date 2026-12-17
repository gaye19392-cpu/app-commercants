/** Vente enregistrée depuis un autre écran (paiement en plusieurs moyens) : l'écran
 *  « Nouvelle vente » la reprend pour vider le panier et proposer « Annuler » et le reçu. */
import { create } from "zustand";

type LastSale = { saleId: string | null; set: (saleId: string) => void; take: () => string | null };

export const useLastSale = create<LastSale>((set, get) => ({
  saleId: null,
  set: (saleId) => set({ saleId }),
  take: () => {
    const id = get().saleId;
    if (id) set({ saleId: null });
    return id;
  },
}));
