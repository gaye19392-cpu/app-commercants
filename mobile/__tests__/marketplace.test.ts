/** Marketplace : règles côté téléphone et parcours complet en mode démonstration. */
import { looksLikeSecret, missingForPublish, orderActions, timeAgo } from "@/domain/marketplace";

jest.mock("@/lib/ids", () => ({ newId: () => `id-${Math.random().toString(36).slice(2)}` }));

const NOW = new Date("2026-11-29T12:00:00Z");

it("« il y a… » en minutes, heures, jours, puis date", () => {
  expect(timeAgo("2026-11-29T11:59:40Z", NOW)).toEqual({ unit: "now", value: 0 });
  expect(timeAgo("2026-11-29T11:15:00Z", NOW)).toEqual({ unit: "min", value: 45 });
  expect(timeAgo("2026-11-29T10:00:00Z", NOW)).toEqual({ unit: "h", value: 2 });
  expect(timeAgo("2026-11-26T12:00:00Z", NOW)).toEqual({ unit: "d", value: 3 });
  expect(timeAgo("2026-10-01T12:00:00Z", NOW).unit).toBe("date");
});

it("actions sur une commande, identiques aux règles du serveur", () => {
  expect(orderActions({ my_role: "seller", status: "pending" })).toEqual(["confirmed", "cancelled"]);
  expect(orderActions({ my_role: "seller", status: "confirmed" })).toEqual(["completed", "cancelled"]);
  expect(orderActions({ my_role: "seller", status: "completed" })).toEqual([]);
  expect(orderActions({ my_role: "buyer", status: "pending" })).toEqual(["cancelled"]);
  expect(orderActions({ my_role: "buyer", status: "confirmed" })).toEqual([]);
});

it("publier exige nom, catégorie, état, prix, ville, paiement et accord sur les règles", () => {
  const form = { title: "Sac", category: "fashion" as const, condition: "new" as const, price: "18000", city: "Dakar", legal: true, cashOnDelivery: true };
  expect(missingForPublish(form)).toEqual([]);
  expect(missingForPublish({ ...form, title: "ab", price: "0", legal: false })).toEqual(["title", "price", "legal"]);
  expect(missingForPublish({ ...form, category: null, cashOnDelivery: false })).toEqual(["category", "payment"]);
});

it("repère un message qui contient un code", () => {
  expect(looksLikeSecret("Donne-moi le code 4821 reçu par SMS")).toBe(true);
  expect(looksLikeSecret("Le sac coûte 18000 F")).toBe(false);
  expect(looksLikeSecret("Quel est ton code ?")).toBe(false);
});

describe("mode démonstration", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { demoMarket } = require("@/data/marketDemo") as typeof import("@/data/marketDemo");

  it("publier, retrouver dans Mon espace, commander une autre annonce, livrer une vente", async () => {
    const saved = await demoMarket.save("new1", {
      title: "Pagne tissé", category: "fashion", condition: "new", description: "", price: 8000, delivery_fee: 0,
      city: "Dakar", zone: null, accepts_cash_on_delivery: true, accepts_online: false, photo_ids: [], publish: true, legal_confirmed: true,
    });
    expect(saved.status).toBe("active");
    const space = await demoMarket.mySpace();
    expect(space.listings.map((l) => l.title)).toContain("Pagne tissé");

    const explore = await demoMarket.browse({ category: "fashion" });
    expect(explore.items.every((l) => l.category === "fashion")).toBe(true);
    expect(explore.items.map((l) => l.title)).not.toContain("Pagne tissé"); // mes annonces ne s'y affichent pas

    await expect(demoMarket.order("m1", { id: "o-online", payment_method: "online", delivery_address: "Dakar", phone: "771234567" })).rejects.toMatchObject({ code: "online_payment_unavailable" });
    const order = await demoMarket.order("m1", { id: "o2", payment_method: "cash_on_delivery", delivery_address: "Parcelles", phone: "771234567" });
    expect(order.total).toBe(20500);

    const { sold } = await demoMarket.orders();
    await demoMarket.setOrderStatus(sold[0]!.id, "completed");
    expect((await demoMarket.listing(sold[0]!.listing.id)).status).toBe("sold");
  });

  it("discussion : message envoyé, numéro partagé sur demande", async () => {
    const conv = await demoMarket.openConversation("m2");
    expect((await demoMarket.openConversation("m2")).id).toBe(conv.id);
    await demoMarket.send(conv.id, { id: "msg1", body: "Bonjour, toujours disponible ?" });
    const thread = await demoMarket.thread(conv.id);
    expect(thread.messages.at(-1)).toMatchObject({ mine: true, body: "Bonjour, toujours disponible ?" });
    expect(thread.conversation.my_phone_shared).toBe(false);
    expect((await demoMarket.sharePhone(conv.id)).my_phone_shared).toBe(true);
  });

  it("accueil : quelques annonces des autres seulement", async () => {
    const page = await demoMarket.browse({ limit: 2 });
    expect(page.items).toHaveLength(2);
    const mine = (await demoMarket.mySpace()).listings.map((l) => l.id);
    expect(page.items.some((l) => mine.includes(l.id))).toBe(false);
  });

  it("bloquer, débloquer, signaler une personne", async () => {
    const conv = await demoMarket.openConversation("m2");
    expect(conv).toMatchObject({ blocked_by_me: false, can_write: true });
    expect(await demoMarket.block(conv.id)).toMatchObject({ blocked_by_me: true, can_write: false });
    expect((await demoMarket.thread(conv.id)).conversation.can_write).toBe(false);
    expect(await demoMarket.unblock(conv.id)).toMatchObject({ blocked_by_me: false, can_write: true });
    expect(await demoMarket.reportUser(conv.id, "harassment", false)).toMatchObject({ can_write: true });
    expect(await demoMarket.reportUser(conv.id, "scam")).toMatchObject({ blocked_by_me: true, can_write: false });
  });
});
