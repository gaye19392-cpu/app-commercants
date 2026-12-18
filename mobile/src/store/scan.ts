/**
 * Résultats de l'écran de scan, repris par l'écran qui l'a ouvert au retour :
 * - `assigned` : code lu pour la fiche produit ;
 * - `saleCart` : articles scannés pendant une vente (une unité par lecture).
 */
import { create } from "zustand";

import { addScan } from "@/domain/barcode";

type ScanState = {
  assigned: string | null;
  saleCart: Record<string, number>;
  assign: (code: string) => void;
  takeAssigned: () => string | null;
  addToSale: (productId: string, qty?: number) => void;
  setSaleQty: (productId: string, qty: number) => void;
  takeSale: () => Record<string, number>;
};

export const useScan = create<ScanState>((set, get) => ({
  assigned: null,
  saleCart: {},
  assign: (code) => set({ assigned: code }),
  takeAssigned: () => {
    const code = get().assigned;
    if (code) set({ assigned: null });
    return code;
  },
  addToSale: (productId, qty = 1) => set((s) => ({ saleCart: addScan(s.saleCart, productId, qty) })),
  setSaleQty: (productId, qty) =>
    set((s) => {
      const next = { ...s.saleCart };
      if (qty > 0) next[productId] = qty;
      else delete next[productId];
      return { saleCart: next };
    }),
  takeSale: () => {
    const cart = get().saleCart;
    set({ saleCart: {} });
    return cart;
  },
}));
