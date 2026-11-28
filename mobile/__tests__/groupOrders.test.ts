/** Achats groupés en mode démonstration : la quantité change total, participants et état. */
import { demoGroupOrders, withQty } from "@/data/groupOrders";

jest.mock("@/store/session", () => ({ useSession: { getState: jest.fn() } }));
jest.mock("@/api", () => ({ api: {} }));

it("rejoindre puis se retirer met à jour total, participants et état", () => {
  const rice = demoGroupOrders()[0]!; // 14 sur 20, 4 participants, je n'y suis pas
  const joined = withQty(rice, 6);
  expect([joined.joined_qty, joined.participants, joined.status, joined.my_qty]).toEqual([20, 5, "reached", 6]);
  const left = withQty(joined, 0);
  expect([left.joined_qty, left.participants, left.status]).toEqual([14, 4, "open"]);
});

it("un achat annulé ou terminé garde son état", () => {
  const order = { ...demoGroupOrders()[0]!, status: "cancelled" as const };
  expect(withQty(order, 10).status).toBe("cancelled");
});
