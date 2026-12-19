/** Plafond de crédit des employés : contrôle sur le téléphone, envoi au serveur, notification. */
import { creditCheck } from "@/domain/staff";
import { routeFor } from "@/lib/notifications";
import { shopProfilePatch } from "@/sync/shopProfile";

jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("@/api", () => ({ api: {} }));
jest.mock("@/store/session", () => ({ useSession: { getState: () => ({ demo: false }) }, deviceId: () => "d" }));
jest.mock("@/lib/storage", () => ({ kvStorage: { getItem: jest.fn(), setItem: jest.fn() } }));

const notify = { creditLimit: 50_000, creditLimitBlock: false };
const block = { creditLimit: 50_000, creditLimitBlock: true };

it("sous le plafond, ou sans plafond : rien", () => {
  expect(creditCheck(50_000, notify, "seller")).toBe("ok");
  expect(creditCheck(900_000, { creditLimit: null, creditLimitBlock: true }, "seller")).toBe("ok");
  expect(creditCheck(900_000, null, "manager")).toBe("ok");
});

it("au-dessus : le patron est prévenu, ou le crédit bloqué ; le patron n'a pas de plafond", () => {
  expect(creditCheck(50_001, notify, "seller")).toBe("notify");
  expect(creditCheck(75_000, block, "manager")).toBe("block");
  expect(creditCheck(75_000, block, "owner")).toBe("ok");
});

it("le plafond part au serveur avec le profil de la boutique", () => {
  const row = { name: "B", activityType: "food", zone: null, city: null, phone: null, address: null, email: null, ninea: null, rccm: null, logo: null, creditLimit: 50_000, creditLimitBlock: true };
  expect(shopProfilePatch(row as never)).toMatchObject({ credit_limit: 50_000, credit_limit_block: true });
});

it("la notification « gros crédit » ouvre la fiche du client", () => {
  expect(routeFor({ type: "big_credit", customer_id: "c1" })).toEqual({ pathname: "/customer/[id]", params: { id: "c1" } });
  expect(routeFor({ type: "big_credit" })).toBeNull();
});
