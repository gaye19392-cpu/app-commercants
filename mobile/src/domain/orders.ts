/**
 * Commandes en ligne : le client commande depuis la page de la boutique (nom, téléphone,
 * produits aux prix du serveur). La boutique la prépare puis la transforme en vente.
 */
import type { ShopOrder } from "@/api/types";
import type { CartLine } from "@/data/sales";
import { formatAmount } from "@/lib/format";

export const orderCount = (o: Pick<ShopOrder, "items">) => o.items.reduce((n, i) => n + i.qty, 0);

/** Lignes du panier de la vente (prix de la commande, coût d'achat du téléphone). */
export function orderCartLines(order: Pick<ShopOrder, "items">, costOf: (productId: string) => number): CartLine[] {
  return order.items.map((i) => ({
    productId: i.product_id,
    label: i.name,
    qty: i.qty,
    unitPrice: i.unit_price,
    unitCost: costOf(i.product_id),
    originalPrice: i.original_price,
  }));
}

/** Les 9 derniers chiffres : « +221 77 123 45 67 » et « 771234567 » sont le même numéro. */
export const phoneKey = (phone: string | null | undefined) => (phone ?? "").replace(/\D/g, "").slice(-9);

/** Message WhatsApp au client : commande reçue (confirmation) ou prête. */
export function orderMessage(kind: "confirm" | "ready", order: ShopOrder, shopName: string): string {
  const lines = order.items.map((i) => `- ${i.qty} × ${i.name}`).join("\n");
  const total = formatAmount(order.total);
  if (kind === "ready") {
    return order.delivery
      ? `Bonjour ${order.customer_name}, votre commande n° ${order.number} (${total}) chez ${shopName} est prête : elle part en livraison.`
      : `Bonjour ${order.customer_name}, votre commande n° ${order.number} (${total}) est prête. Vous pouvez passer la chercher chez ${shopName}.`;
  }
  return `Bonjour ${order.customer_name}, ${shopName} a bien reçu votre commande n° ${order.number} :\n${lines}\nTotal : ${total}. Nous vous prévenons dès qu'elle est prête.`;
}

export const whatsappUrl = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;

/** Exemples de la démonstration (prix du catalogue de démonstration). */
export function demoOrders(now: Date = new Date()): ShopOrder[] {
  const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
  return [
    {
      id: "o2", number: 2, customer_name: "Khady Fall", customer_phone: "+221781112233", delivery: true,
      address: "Parcelles U17, villa 42", note: "Avant 18 h svp",
      items: [
        { product_id: "p3", name: "Riz parfumé 5 kg", qty: 2, unit_price: 2500, original_price: null },
        { product_id: "p4", name: "Thé vert", qty: 3, unit_price: 1350, original_price: 1500 },
      ],
      total: 9050, status: "new", sale_id: null, created_at: ago(12), done_at: null,
    },
    {
      id: "o1", number: 1, customer_name: "Aïda Sarr", customer_phone: "+221771239876", delivery: false,
      address: null, note: null,
      items: [{ product_id: "p1", name: "Sucre 1 kg", qty: 2, unit_price: 1500, original_price: null }],
      total: 3000, status: "ready", sale_id: null, created_at: ago(95), done_at: null,
    },
  ];
}

/** « 10:42 » aujourd'hui, sinon « 18/12 10:42 » (heure de Dakar = UTC). */
export function orderTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  const hm = `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
  if (d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10)) return hm;
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")} ${hm}`;
}
