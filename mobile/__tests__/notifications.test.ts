/** Toucher une notification ouvre le bon écran. */
import { routeFor } from "@/lib/notifications";

jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/api", () => ({ api: {} }));
jest.mock("@/store/session", () => ({ useSession: { getState: () => ({ demo: false }) }, deviceId: () => "d" }));
jest.mock("@/lib/storage", () => ({ kvStorage: { getItem: jest.fn(), setItem: jest.fn() } }));

it("message → discussion, commande → mes commandes, paiement d'abonnement → abonnement", () => {
  expect(routeFor({ type: "message", conversation_id: "c1" })).toEqual({ pathname: "/marketplace/chat/[id]", params: { id: "c1" } });
  expect(routeFor({ type: "order", order_id: "o1" })).toEqual({ pathname: "/marketplace/orders" });
  expect(routeFor({ type: "restock" })).toEqual({ pathname: "/restock" });
  expect(routeFor({ type: "subscription" })).toEqual({ pathname: "/subscription" });
  expect(routeFor({ type: "message" })).toBeNull();
  expect(routeFor({})).toBeNull();
});
