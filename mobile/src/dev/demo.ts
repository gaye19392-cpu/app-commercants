/**
 * Mode démonstration (EXPO_PUBLIC_DEMO=1 uniquement) : remplit l'application avec les
 * données d'exemple des maquettes Figma (Boutique Moussa). Utile pour la soutenance et
 * les captures d'écran. N'envoie rien au serveur et n'est jamais actif par défaut.
 */
import { db } from "@/db/client";
import { customers, debts, expenses, products, profile, sales, shops } from "@/db/schema";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const SHOP = "00000000-0000-4000-8000-000000000001";
const USER = "00000000-0000-4000-8000-000000000002";

function today(hour: number): string {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

export function seedDemo(): void {
  db.transaction((tx) => {
    tx.insert(profile)
      .values({ id: USER, authUserId: USER, fullName: "Moussa Diop", phone: "+221771234567", authProviders: ["google"] })
      .onConflictDoNothing()
      .run();
    tx.insert(shops)
      .values({ id: SHOP, ownerId: USER, name: "Boutique Moussa", activityType: "food", zone: "Médina", city: "Dakar", serverSynced: true })
      .onConflictDoNothing()
      .run();
    const base = { shopId: SHOP, serverSeq: 1 };
    tx.insert(sales)
      .values([
        { ...base, id: "s1", total: 25000, paymentMethod: "cash", soldAt: today(8) },
        { ...base, id: "s2", total: 17000, paymentMethod: "wave", soldAt: today(9) },
      ])
      .onConflictDoNothing()
      .run();
    tx.insert(expenses)
      .values([
        { ...base, id: "e1", amount: 20000, category: "goods", wallet: "business", spentAt: today(7) },
        { ...base, id: "e2", amount: 3500, category: "transport", wallet: "business", spentAt: today(8) },
      ])
      .onConflictDoNothing()
      .run();
    const people = [
      ["c1", "Awa Ndiaye", 15000, "late", "2026-06-10"],
      ["c2", "Fatou Diop", 12000, "late", "2026-06-11"],
      ["c3", "Ibrahima Fall", 8000, "late", "2026-06-12"],
      ["c4", "Moussa Diop", 20000, "partial", "2099-06-18"],
      ["c5", "Omar Sow", 10000, "open", "2099-06-28"],
    ] as const;
    for (const [id, name, remaining, status, due] of people) {
      tx.insert(customers).values({ ...base, id, name }).onConflictDoNothing().run();
      tx.insert(debts)
        .values({ ...base, id: `d-${id}`, customerId: id, amountInitial: remaining * 2, amountRemaining: remaining, status, dueDate: due })
        .onConflictDoNothing()
        .run();
    }
    tx.insert(products)
      .values([
        { ...base, id: "p1", name: "Sucre 1 kg", sellPrice: 1500, stockQty: 2, lowStockThreshold: 5 },
        { ...base, id: "p2", name: "Huile 2 L", sellPrice: 3500, stockQty: 1, lowStockThreshold: 3 },
        { ...base, id: "p3", name: "Riz parfumé 5 kg", sellPrice: 2500, stockQty: 12, lowStockThreshold: 3 },
      ])
      .onConflictDoNothing()
      .run();
  });
  const settings = useSettings.getState();
  if (!settings.language) settings.setLanguage("fr");
  settings.setOnboardingStep("done");
  useSession.setState({
    demo: true,
    status: "signedIn",
    locked: false,
    profile: db.select().from(profile).get() ?? null,
    shop: db.select().from(shops).get() ?? null,
  });
}
