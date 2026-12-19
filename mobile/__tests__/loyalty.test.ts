/** Carte de fidélité : tampons, récompenses, réglage. */
import { can } from "@/domain/roles";
import { earnsStamp, loyaltyCard, loyaltyProgram, rewardError } from "@/domain/loyalty";

const P = { every: 3, reward: 1000, minAmount: 1000 };
const buy = (total: number, loyaltyReward = false) => ({ total, loyaltyReward });

describe("carte de fidélité", () => {
  it("n'existe que si le patron l'a réglée", () => {
    expect(loyaltyProgram({ loyaltyEvery: null, loyaltyReward: null, loyaltyMinAmount: 0 })).toBeNull();
    expect(loyaltyProgram(null)).toBeNull();
    expect(loyaltyProgram({ loyaltyEvery: 10, loyaltyReward: 1000, loyaltyMinAmount: 500 })).toEqual({ every: 10, reward: 1000, minAmount: 500 });
  });

  it("compte un tampon par achat assez gros", () => {
    expect([buy(500), buy(1000), buy(5000), buy(2000, true)].map((s) => earnsStamp(s, P))).toEqual([false, true, true, false]);
    expect(loyaltyCard([buy(1500), buy(800), buy(1000)], P)).toEqual({ stamps: 2, rewards: 0, toNext: 1, used: 0 });
  });

  it("donne une récompense tous les N achats, consommée quand elle est utilisée", () => {
    const three = [buy(1000), buy(1000), buy(1000)];
    expect(loyaltyCard(three, P)).toEqual({ stamps: 0, rewards: 1, toNext: 3, used: 0 });
    expect(loyaltyCard([...three, buy(4000, true)], P)).toEqual({ stamps: 0, rewards: 0, toNext: 3, used: 1 });
    expect(loyaltyCard([...three, ...three, buy(1000), buy(4000, true)], P)).toEqual({ stamps: 1, rewards: 1, toNext: 2, used: 1 });
    // Récompense donnée sans tampons (réglage changé entre-temps) : jamais négatif.
    expect(loyaltyCard([buy(4000, true)], P)).toEqual({ stamps: 0, rewards: 0, toNext: 3, used: 1 });
  });

  it("garde la vente payante", () => {
    expect(rewardError(1500, P)).toBeNull();
    expect(rewardError(1000, P)).toBe("reward_too_big");
  });

  it("se règle par le patron seul", () => {
    expect([can("owner", "loyalty"), can("manager", "loyalty"), can("seller", "loyalty")]).toEqual([true, false, false]);
  });
});
