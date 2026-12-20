/**
 * Mode démonstration (EXPO_PUBLIC_DEMO=1 uniquement) : remplit l'application avec les
 * données d'exemple des maquettes Figma (Boutique Moussa). Utile pour la soutenance et
 * les captures d'écran. N'envoie rien au serveur et n'est jamais actif par défaut.
 */
import { db } from "@/db/client";
import { campaigns, contributions, priceChanges, productLots, customers, debts, expenses, reminders, goals, invoices, payments, products, profile, saleItems, sales, shops, suppliers, tontineMembers, tontines } from "@/db/schema";
import { addDays, todayIso } from "@/domain/debts";
import { monthKey } from "@/domain/monthly";
import { promoUntilFor } from "@/domain/promo";
import { contributionId, dueDates } from "@/domain/tontine";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

const SHOP = "00000000-0000-4000-8000-000000000001";
const USER = "00000000-0000-4000-8000-000000000002";

function today(hour: number, daysAgo = 0): string {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString();
}

export function seedDemo(): void {
  db.transaction((tx) => {
    tx.insert(profile)
      .values({ id: USER, authUserId: USER, fullName: "Moussa Diop", phone: "+221771234567", authProviders: ["google"] })
      .onConflictDoNothing()
      .run();
    tx.insert(shops)
      .values({ id: SHOP, ownerId: USER, name: "Boutique Moussa", activityType: "food", zone: "Parcelles Assainies", city: "Dakar", phone: "+221771234567", serverSynced: true, loyaltyEvery: 10, loyaltyReward: 1000, loyaltyMinAmount: 1000, isPublic: true, acceptsOrders: true, slug: "boutique-moussa", address: "Unité 17, villa 204", ninea: "0123456 2G3", rccm: "SN-DKR-2024-A-1234" })
      .onConflictDoNothing()
      .run();
    const base = { shopId: SHOP, serverSeq: 1 };
    tx.insert(sales)
      .values([
        { ...base, id: "s1", total: 25000, paymentMethod: "cash", soldAt: today(8) },
        // Vendue par Awa (vendeuse de l'équipe de démonstration, voir data/team.ts).
        { ...base, id: "s2", total: 17000, paymentMethod: "wave", soldAt: today(9), createdBy: "demo-awa" },
        // Hier : le bénéfice du jour (18 500 F) se compare à 16 000 F.
        { ...base, id: "s0", total: 16000, paymentMethod: "cash", soldAt: today(17, 1) },
      ])
      .onConflictDoNothing()
      .run();
    tx.insert(saleItems)
      .values({ ...base, id: "si1", saleId: "s1", label: "Sac de riz 25 kg", qty: 1, unitPrice: 25000, unitCost: 21000 })
      .onConflictDoNothing()
      .run();
    tx.insert(expenses)
      .values([
        { ...base, id: "e1", amount: 20000, category: "goods", wallet: "business", spentAt: today(7) },
        { ...base, id: "e2", amount: 3500, category: "transport", wallet: "business", spentAt: today(8) },
      ])
      .onConflictDoNothing()
      .run();
    // [id, nom, montant initial, déjà payé, statut, échéance, téléphone, SMS autorisé]
    // Échéances proches d'aujourd'hui pour l'écran « Rappels de dettes ».
    const due = (days: number) => addDays(todayIso(), days);
    const people = [
      ["c1", "Awa Ndiaye", 25000, 10000, "late", due(-12), "+221771234567", true],
      ["c2", "Fatou Diop", 12000, 0, "late", due(-6), "+221781234567", false],
      ["c3", "Ibrahima Fall", 8000, 0, "late", due(-3), null, false],
      ["c4", "Moussa Diop", 30000, 10000, "partial", due(1), "+221701112233", false],
      ["c5", "Omar Sow", 10000, 0, "open", "2099-06-28", null, false],
    ] as const;
    // Plafonds de crédit : Awa a encore de la marge, Fatou est déjà au-dessus.
    const limits: Record<string, number> = { c1: 30_000, c2: 10_000 };
    for (const [id, name, initial, paid, status, due, phone, consent] of people) {
      tx.insert(customers)
        .values({ ...base, id, name, phone, creditLimit: limits[id] ?? null, smsConsent: consent, smsConsentAt: consent ? today(7) : null, promoConsent: phone !== null, promoConsentAt: phone ? today(7, 20) : null })
        .onConflictDoNothing()
        .run();
      tx.insert(debts)
        .values({ ...base, id: `d-${id}`, customerId: id, amountInitial: initial, amountRemaining: initial - paid, status, dueDate: due, createdAt: "2026-06-05T10:00:00.000Z" })
        .onConflictDoNothing()
        .run();
      if (paid > 0) {
        tx.insert(payments)
          .values({ ...base, id: `pay-${id}`, debtId: `d-${id}`, amount: paid, method: "wave", paidAt: today(11, 6) })
          .onConflictDoNothing()
          .run();
      }
    }
    // Rappels WhatsApp : Awa relancée il y a 8 jours (elle a payé 10 000 F deux jours après),
    // Fatou relancée hier (on attend avant de la relancer encore).
    tx.insert(reminders)
      .values([
        { ...base, id: "r-c1", debtId: "d-c1", channel: "whatsapp", status: "sent", sentAt: today(9, 8) },
        { ...base, id: "r-c2", debtId: "d-c2", channel: "whatsapp", status: "sent", sentAt: today(9, 1) },
      ])
      .onConflictDoNothing()
      .run();
    // Carte de fidélité (10 achats de 1 000 F ou plus = 1 000 F offerts) :
    // Aïda Sarr a rempli sa carte, Awa Ndiaye en est à 6 achats sur 10.
    tx.insert(customers)
      .values({ ...base, id: "c6", name: "Aïda Sarr", phone: null })
      .onConflictDoNothing()
      .run();
    // Messages clients : quatre clients d'accord, un avec numéro sans accord, un message à moitié envoyé.
    tx.insert(customers)
      .values([
        { ...base, id: "c7", name: "Mame Diarra Ba", phone: "+221776543210", promoConsent: true, promoConsentAt: today(10, 30) },
        { ...base, id: "c8", name: "Khady Sy", phone: "+221765432109", promoConsent: true, promoConsentAt: today(10, 12) },
        { ...base, id: "c9", name: "Pape Ndoye", phone: "+221709876543" },
      ])
      .onConflictDoNothing()
      .run();
    tx.insert(campaigns)
      .values({
        ...base,
        id: "camp1",
        template: "restock",
        channel: "whatsapp",
        message: "Arrivage chez Boutique Moussa : Riz parfumé 5 kg est de nouveau disponible à 2 500 F. Passez avant la rupture !",
        recipients: JSON.stringify([
          { id: "c1", name: "Awa Ndiaye", phone: "+221771234567" },
          { id: "c8", name: "Khady Sy", phone: "+221765432109" },
          { id: "c7", name: "Mame Diarra Ba", phone: "+221776543210" },
        ]),
        sent: JSON.stringify(["c1", "c8"]),
        createdAt: today(10, 4),
      })
      .onConflictDoNothing()
      .run();
    const loyal = [
      ...Array.from({ length: 10 }, (_, i) => ({ customerId: "c6", n: i })),
      ...Array.from({ length: 6 }, (_, i) => ({ customerId: "c1", n: i })),
    ];
    tx.insert(sales)
      .values(loyal.map(({ customerId, n }) => ({ ...base, id: `sl-${customerId}-${n}`, customerId, total: 1500 + 500 * (n % 3), paymentMethod: "cash" as const, soldAt: today(11, 3 + n * 2) })))
      .onConflictDoNothing()
      .run();
    // Effet du message : Awa Ndiaye est revenue deux fois depuis l'arrivage annoncé.
    tx.insert(sales)
      .values({ ...base, id: "sl-camp1", customerId: "c1", total: 5000, paymentMethod: "wave", soldAt: today(15, 1) })
      .onConflictDoNothing()
      .run();
    tx.insert(products)
      .values([
        { ...base, id: "p1", name: "Sucre 1 kg", buyPrice: 1350, sellPrice: 1500, stockQty: 2, lowStockThreshold: 5, supplierId: "f1" },
        { ...base, id: "p2", name: "Huile 2 L", buyPrice: 3000, sellPrice: 3500, stockQty: 1, lowStockThreshold: 3, supplierId: "f2" },
        { ...base, id: "p3", supplierId: "f1", name: "Riz parfumé 5 kg", buyPrice: 2350, sellPrice: 2500, stockQty: 12, lowStockThreshold: 3, wholesalePrice: 2400, wholesaleMinQty: 5, barcode: "6111245591234" },
        { ...base, id: "p4", supplierId: "f1", name: "Thé vert", buyPrice: 1100, sellPrice: 1500, stockQty: 24, lowStockThreshold: 5, wholesalePrice: 1300, wholesaleMinQty: 10, barcode: "6111000456781", promoPrice: 1350, promoUntil: promoUntilFor("1w", todayIso()) },
        { ...base, id: "p5", name: "Savon de Marseille", buyPrice: 400, sellPrice: 500, stockQty: 0, lowStockThreshold: 6 },
        { ...base, id: "p6", name: "Lait caillé 500 g", buyPrice: 350, sellPrice: 500, stockQty: 9, lowStockThreshold: 2 },
        { ...base, id: "p7", name: "Yaourt nature", buyPrice: 200, sellPrice: 300, stockQty: 4, lowStockThreshold: 2 },
      ])
      .onConflictDoNothing()
      .run();
    // Péremption : lait caillé (2 lots, le plus ancien périme dans 3 jours), yaourt périmé hier.
    const inDays = (n: number) => addDays(todayIso(), n);
    tx.insert(productLots)
      .values([
        { ...base, id: "lot1", productId: "p6", qty: 6, expiresOn: inDays(3) },
        { ...base, id: "lot2", productId: "p6", qty: 5, expiresOn: inDays(20) },
        { ...base, id: "lot3", productId: "p7", qty: 6, expiresOn: inDays(-1) },
        { ...base, id: "lot4", productId: "p3", qty: 12, expiresOn: inDays(240) },
      ])
      .onConflictDoNothing()
      .run();
    // Réassort : deux fournisseurs et les ventes des deux dernières semaines.
    tx.insert(suppliers)
      .values([
        { ...base, id: "f1", name: "Grossiste Ndiaye", phone: "+221770001122" },
        { ...base, id: "f2", name: "Huilerie du Port", phone: null },
      ])
      .onConflictDoNothing()
      .run();
    const price = { p1: 1500, p2: 3500, p3: 2500, p4: 1500 } as const;
    const label = { p1: "Sucre 1 kg", p2: "Huile 2 L", p3: "Riz parfumé 5 kg", p4: "Thé vert" } as const;
    const restockSales: [id: string, daysAgo: number, items: [keyof typeof price, number][]][] = [
      ["sr1", 3, [["p3", 10], ["p4", 20], ["p1", 6], ["p2", 3]]],
      ["sr2", 6, [["p3", 10], ["p4", 20], ["p1", 4], ["p2", 2]]],
      ["sr3", 10, [["p3", 8], ["p4", 16], ["p1", 4], ["p2", 2]]],
    ];
    for (const [id, daysAgo, items] of restockSales) {
      const total = items.reduce((sum, [p, qty]) => sum + price[p] * qty, 0);
      tx.insert(sales).values({ ...base, id, total, paymentMethod: "cash", soldAt: today(16, daysAgo) }).onConflictDoNothing().run();
      tx.insert(saleItems)
        .values(items.map(([p, qty]) => ({ ...base, id: `${id}-${p}`, saleId: id, productId: p, label: label[p], qty, unitPrice: price[p] })))
        .onConflictDoNothing()
        .run();
    }
    // Prix d'achat : le sucre a augmenté chez le grossiste (marge en baisse), l'huile aussi
    // mais son prix de vente a suivi, le thé a baissé.
    const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    tx.insert(priceChanges)
      .values([
        { ...base, id: "pc1", productId: "p1", oldBuy: 1100, newBuy: 1200, oldSell: 1400, newSell: 1500, source: "edit" as const, changedAt: daysAgo(40) },
        { ...base, id: "pc2", productId: "p1", oldBuy: 1200, newBuy: 1350, oldSell: 1500, newSell: 1500, source: "restock" as const, supplierId: "f1", changedAt: daysAgo(3) },
        { ...base, id: "pc3", productId: "p2", oldBuy: 2800, newBuy: 3000, oldSell: 3300, newSell: 3500, source: "restock" as const, supplierId: "f2", changedAt: daysAgo(10) },
        { ...base, id: "pc4", productId: "p4", oldBuy: 1200, newBuy: 1100, oldSell: 1500, newSell: 1500, source: "restock" as const, supplierId: "f1", changedAt: daysAgo(6) },
      ])
      .onConflictDoNothing()
      .run();
    // Devis et factures : un devis en attente, un devis expiré, une facture en retard.
    const day = todayIso();
    const items = (rows: [string | null, string, number, number][]) =>
      JSON.stringify(rows.map(([productId, label, qty, unitPrice]) => ({ productId, label, qty, unitPrice })));
    tx.insert(invoices)
      .values([
        {
          ...base, id: "inv1", kind: "quote", number: "D-2026-0002", customerName: "Hôtel Teranga", customerPhone: "+221338890000",
          items: items([["p3", "Riz parfumé 5 kg", 20, 2400], ["p4", "Thé vert", 30, 1300], [null, "Livraison à l'hôtel", 1, 5000]]),
          discount: 2000, total: 90000, issuedOn: addDays(day, -1), dueOn: addDays(day, 29), note: "Livraison sous 48 h après accord.", status: "open",
        },
        {
          ...base, id: "inv2", kind: "quote", number: "D-2026-0001", customerName: "Restaurant Le Baobab", customerPhone: null,
          items: items([["p2", "Huile 2 L", 12, 3500]]), discount: 0, total: 42000, issuedOn: addDays(day, -40), dueOn: addDays(day, -10), note: null, status: "open",
        },
        {
          ...base, id: "inv3", kind: "invoice", number: "F-2026-0001", customerName: "Épicerie Fall", customerPhone: "+221781234567",
          items: items([["p1", "Sucre 1 kg", 25, 1400]]), discount: 0, total: 35000, issuedOn: addDays(day, -20), dueOn: addDays(day, -5), note: null, status: "open",
        },
      ])
      .onConflictDoNothing()
      .run();
    // Tontine hebdomadaire commencée il y a 10 jours : tour 2 en cours.
    const start = addDays(todayIso(), -10);
    tx.insert(tontines)
      .values({ ...base, id: "t1", name: "Tontine du marché", contributionAmount: 5000, frequency: "weekly", startDate: start })
      .onConflictDoNothing()
      .run();
    const names = ["Awa Ndiaye", "Fatou Diop", "Mariama Ba", "Ndèye Sarr", "Moussa Diop"];
    names.forEach((name, i) => {
      tx.insert(tontineMembers)
        .values({ ...base, id: `tm${i + 1}`, tontineId: "t1", name, phone: i === 2 ? "+221771112233" : null, turnOrder: i + 1 })
        .onConflictDoNothing()
        .run();
    });
    const dates = dueDates(start, "weekly", names.length);
    const paidRounds: [number, number[]][] = [[1, [1, 2, 4, 5]], [2, [1, 5]]];
    for (const [round, members] of paidRounds) {
      for (const m of members) {
        tx.insert(contributions)
          .values({ ...base, id: contributionId(`tm${m}`, round), memberId: `tm${m}`, roundNo: round, amount: 5000, dueDate: dates[round - 1]!, status: "paid", paidAt: dates[round - 1]! })
          .onConflictDoNothing()
          .run();
      }
    }
    // Objectif du mois : ventes des mois passés (un total par mois) et du début de ce mois,
    // et l'objectif fixé il y a trois mois (400 000 F), relevé à 500 000 F le mois dernier.
    const month = (offset: number) => monthKey(new Date(), offset);
    tx.insert(sales)
      .values([
        ...[[-3, 360000], [-2, 415000], [-1, 470000]].map(([offset, total]) => ({ ...base, id: `sm${-offset!}`, total: total!, paymentMethod: "cash" as const, soldAt: `${month(offset!)}-15T10:00:00.000Z` })),
        { ...base, id: "sm0", total: 80000, paymentMethod: "cash" as const, soldAt: today(10, Math.max(0, new Date().getUTCDate() - 2)) },
      ])
      .onConflictDoNothing()
      .run();
    tx.insert(goals)
      .values([
        { ...base, id: "goal1", type: "sales_amount", target: 500000, period: "month", note: JSON.stringify({ [month(-3)]: 400000, [month(-1)]: 500000 }) },
        { ...base, id: "goal2", type: "record_days", target: 5, period: "week" },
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
