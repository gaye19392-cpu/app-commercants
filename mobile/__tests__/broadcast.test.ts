/** Messages groupés : destinataires, modèles, SMS, et envois notés sur une vraie base SQLite. */
import { eq } from "drizzle-orm";

import fr from "@/i18n/fr.json";
import { db } from "@/db/client";
import { campaigns, customers, outbox, products, shops } from "@/db/schema";
import { createCampaign, deleteCampaign, markSent, shopLink, startProduct } from "@/data/broadcast";
import { setPromoConsent } from "@/data/debts";
import {
  audienceOf,
  campaignEffect,
  daysSinceLast,
  greetingName,
  messageError,
  nextRecipient,
  parseRecipients,
  parseSent,
  personalMessage,
  smsParts,
  smsText,
  smsUrl,
  templateBody,
  whatsappUrl,
  withoutConsent,
  type CustomerForBroadcast,
} from "@/domain/broadcast";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device", useSession: { getState: () => ({}) } }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));

const SHOP = "shop-1";
const TODAY = "2026-12-19";

/** t() de test : textes français du fichier, variables {{x}} remplacées. */
const t = (key: string, vars: Record<string, string> = {}) => {
  const [section, name] = key.split(".");
  const text = (fr as unknown as Record<string, Record<string, string>>)[section][name];
  return text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => vars[k] ?? "");
};

const person = (id: string, over: Partial<CustomerForBroadcast> = {}): CustomerForBroadcast => ({
  id,
  name: id,
  phone: "+221771234567",
  promoConsent: true,
  lastVisit: null,
  ...over,
});

describe("règles", () => {
  it("ne garde que les clients d'accord avec un numéro, par groupe", () => {
    const list = [
      person("Awa", { lastVisit: "2026-12-10" }),
      person("Binta", { lastVisit: "2026-09-01" }),
      person("Cheikh"),
      person("Dior", { promoConsent: false }),
      person("Fatou", { phone: null }),
    ];
    expect(audienceOf(list, "all", TODAY).map((r) => r.id)).toEqual(["Awa", "Binta", "Cheikh"]);
    expect(audienceOf(list, "recent", TODAY).map((r) => r.id)).toEqual(["Awa"]);
    expect(audienceOf(list, "away", TODAY).map((r) => r.id)).toEqual(["Binta", "Cheikh"]);
    expect(withoutConsent(list)).toBe(1);
  });

  it("modèles prêts, avec ou sans produit et lien", () => {
    const base = { shop: "Boutique Moussa", product: null, price: null, oldPrice: null, until: null, url: null };
    expect(templateBody("promo", { ...base, product: "Riz 5 kg", price: "2 200 F", oldPrice: "2 500 F", until: "24/12" }, t)).toBe(
      "Promo chez Boutique Moussa : Riz 5 kg à 2 200 F au lieu de 2 500 F jusqu'au 24/12. Passez vite !",
    );
    // Promo choisie sur un produit sans prix promo : annoncé comme nouveauté avec son prix.
    expect(templateBody("promo", { ...base, product: "Thé", price: "1 300 F" }, t)).toBe("Nouveau chez Boutique Moussa : Thé à 1 300 F. Venez le découvrir !");
    expect(templateBody("restock", { ...base, product: "Sucre" }, t)).toContain("Sucre est de nouveau disponible.");
    expect(templateBody("new", base, t)).toBe("Du nouveau chez Boutique Moussa ! Venez découvrir nos nouveaux articles.");
    expect(templateBody("holiday", { ...base, url: "https://x.sn/s/moussa" }, t)).toBe(
      "Toute l'équipe de Boutique Moussa vous souhaite de bonnes fêtes. Merci pour votre fidélité !\nCommandez ici : https://x.sn/s/moussa",
    );
    expect(templateBody("free", base, t)).toBe("");
  });

  it("message de chaque client, erreurs, SMS, liens", () => {
    const text = personalMessage(" Promo ! ", { greeting: t("broadcast.greeting", { name: greetingName("  Awa   Diop ") }), stop: t("broadcast.stop") });
    expect(text).toBe("Bonjour Awa Diop,\n\nPromo !\n\nPour ne plus recevoir nos messages, répondez STOP.");
    expect(greetingName("Restaurant Le Baobab de la Corniche Ouest")).toBe("Restaurant");
    expect(messageError(" ", 3)).toBe("message_required");
    expect(messageError("x".repeat(701), 3)).toBe("message_too_long");
    expect(messageError("Promo", 0)).toBe("no_recipient");
    expect(messageError("Promo", 501)).toBe("too_many");
    expect(messageError("Promo", 3)).toBeNull();
    expect(smsParts("a".repeat(160))).toBe(1);
    expect(smsParts("a".repeat(161))).toBe(2);
    expect(smsParts("Arrivage à prix réduit")).toBe(1);
    // Un emoji fait passer le SMS à 70 caractères.
    expect(smsParts(`${"a".repeat(70)}🎉`)).toBe(2);
    // Montant formaté (espace insécable), apostrophe typographique, guillemets : SMS simple.
    const sms = smsText("Riz à 2\u202F200\u00A0F, l’arrivage « frais » ç");
    expect(sms).toBe('Riz à 2 200 F, l\'arrivage " frais " c');
    expect(smsParts(sms)).toBe(1);
    expect(smsParts("2\u202F200 F")).toBe(1);
    expect(whatsappUrl("77 123 45 67", "Salut à tous")).toBe("https://wa.me/221771234567?text=Salut%20%C3%A0%20tous");
    expect(smsUrl("+221 77 123 45 67", "Oui", true)).toBe("sms:+221771234567&body=Oui");
    expect(smsUrl("+221771234567", "Oui", false)).toBe("sms:+221771234567?body=Oui");
  });

  it("suivi des envois", () => {
    const list = parseRecipients(JSON.stringify([{ id: "a", name: "Awa", phone: "+221" }, { id: "b", name: "Binta", phone: "+221" }, { bad: 1 }]));
    expect(list.map((r) => r.id)).toEqual(["a", "b"]);
    expect(nextRecipient(list, ["a"])?.id).toBe("b");
    expect(nextRecipient(list, ["a", "b"])).toBeNull();
    expect(parseSent("pas du json")).toEqual([]);
    expect(daysSinceLast([], TODAY)).toBeNull();
    expect(daysSinceLast(["2026-12-15T10:00:00Z", "2026-12-17T08:00:00Z"], TODAY)).toBe(2);
  });
});

describe("données", () => {
  beforeEach(() => {
    const { sqlite } = jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } };
    clearTables(sqlite);
    db.delete(shops).run();
    db.insert(shops).values({ id: SHOP, ownerId: "u1", name: "Boutique Moussa", activityType: "food", isPublic: true, slug: "boutique-moussa" }).run();
    db.insert(customers).values([
      { id: "c1", shopId: SHOP, name: "Awa", phone: "+221771112233" },
      { id: "c2", shopId: SHOP, name: "Sans numéro", phone: null },
    ]).run();
  });

  it("accord promos : horodaté, révocable, jamais sans numéro", () => {
    setPromoConsent("c1", true);
    setPromoConsent("c2", true);
    const [awa, other] = ["c1", "c2"].map((id) => db.select().from(customers).where(eq(customers.id, id)).get()!);
    expect([awa.promoConsent, awa.smsConsent, Boolean(awa.promoConsentAt)]).toEqual([true, false, true]);
    expect(other.promoConsent).toBe(false);
    setPromoConsent("c1", false);
    expect(db.select().from(customers).where(eq(customers.id, "c1")).get()!.promoConsentAt).toBeNull();
  });

  it("message préparé puis envoyé client par client", () => {
    const recipients = [
      { id: "c1", name: "Awa", phone: "+221771112233" },
      { id: "c3", name: "Binta", phone: "+221775556677" },
    ];
    expect(() => createCampaign({ shopId: SHOP, template: "free", channel: "sms", message: " ", greeting: true, productId: null, recipients })).toThrow("message_required");
    const id = createCampaign({ shopId: SHOP, template: "promo", channel: "whatsapp", message: " Promo riz ", greeting: true, productId: null, recipients });
    markSent(id, "c1");
    markSent(id, "c1");
    const row = db.select().from(campaigns).where(eq(campaigns.id, id)).get()!;
    expect([row.message, parseSent(row.sent), parseRecipients(row.recipients).length]).toEqual(["Promo riz", ["c1"], 2]);
    // Création + un seul envoi noté (le second clic ne change rien).
    expect(db.select().from(outbox).all().filter((o) => o.tableName === "campaigns")).toHaveLength(2);
    deleteCampaign(id);
    expect(db.select().from(campaigns).where(eq(campaigns.id, id)).get()!.deletedAt).not.toBeNull();
  });

  it("produit de départ et lien de la boutique", () => {
    db.insert(products).values([
      { id: "p1", shopId: SHOP, name: "Riz", sellPrice: 2500, promoPrice: 2200, promoUntil: "2026-12-31" },
      { id: "p0", shopId: SHOP, name: "Huile", sellPrice: 1500, promoPrice: 1200, promoUntil: "2026-11-30" },
    ]).run();
    expect(startProduct(SHOP, null, "promo", TODAY)?.id).toBe("p1");
    expect(startProduct(SHOP, null, "new", TODAY)).toBeNull();
    expect(startProduct(SHOP, "p0", "new", TODAY)?.id).toBe("p0");
    expect(shopLink(SHOP)).toMatch(/\/s\/boutique-moussa$/);
    db.update(shops).set({ isPublic: false }).run();
    expect(shopLink(SHOP)).toBeNull();
  });
});

describe("effet d'un message", () => {
  const campaign = { createdAt: "2026-12-10T10:00:00.000Z", sent: ["a", "b", "c", "d"] };
  const sales = [
    { customerId: "a", total: 3000, soldAt: "2026-12-11T09:00:00.000Z" },
    { customerId: "a", total: 2000, soldAt: "2026-12-15T09:00:00.000Z" },
    { customerId: "b", total: 1500, soldAt: "2026-12-17T09:59:00.000Z" },
    // Avant le message, après les 7 jours, client sans message, vente sans client : pas comptés.
    { customerId: "c", total: 9000, soldAt: "2026-12-10T09:00:00.000Z" },
    { customerId: "d", total: 9000, soldAt: "2026-12-17T10:00:00.000Z" },
    { customerId: "z", total: 9000, soldAt: "2026-12-12T10:00:00.000Z" },
    { customerId: null, total: 9000, soldAt: "2026-12-12T10:00:00.000Z" },
  ];

  it("compte les clients revenus acheter dans les 7 jours et leur montant", () => {
    expect(campaignEffect(campaign, sales, new Date("2026-12-20T10:00:00Z"))).toEqual({
      reached: 4,
      came: 2,
      salesCount: 3,
      total: 6500,
      rate: 50,
      ended: true,
      daysLeft: 0,
    });
  });

  it("pendant la semaine : jours restants ; sans envoi : rien", () => {
    expect(campaignEffect(campaign, sales, new Date("2026-12-12T12:00:00Z"))).toMatchObject({ ended: false, daysLeft: 5 });
    expect(campaignEffect({ ...campaign, sent: [] }, sales)).toMatchObject({ reached: 0, came: 0, total: 0, rate: 0 });
  });
});
