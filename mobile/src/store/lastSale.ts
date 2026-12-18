/** Vente enregistrée depuis un autre écran (paiement en plusieurs moyens) : l'écran
 *  « Nouvelle vente » la reprend pour vider le panier et afficher « Vente enregistrée ». */
import { create } from "zustand";

export type SavedSale = { saleId: string; total: number };
type LastSale = { sale: SavedSale | null; set: (saleId: string, total: number) => void; take: () => SavedSale | null };

export const useLastSale = create<LastSale>((set, get) => ({
  sale: null,
  set: (saleId, total) => set({ sale: { saleId, total } }),
  take: () => {
    const sale = get().sale;
    if (sale) set({ sale: null });
    return sale;
  },
}));
