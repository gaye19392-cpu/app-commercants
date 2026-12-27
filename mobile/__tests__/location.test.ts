import { approximatePosition } from "@/lib/location";

jest.mock("expo-location", () => ({}));

describe("approximatePosition", () => {
  it("arrondit à ~500 m (grille de 0,005°)", () => {
    expect(approximatePosition(14.69281, -17.44672)).toEqual({ latitude: 14.695, longitude: -17.445 });
  });
  it("garde une valeur déjà sur la grille", () => {
    expect(approximatePosition(14.7, -17.45)).toEqual({ latitude: 14.7, longitude: -17.45 });
  });
});
