/** Codes-barres : normalisation, clé de contrôle, lectures répétées, recherche du produit. */
import { db } from "@/db/client";
import { outbox } from "@/db/schema";
import { barcodeOwner, createProduct, findByBarcode, updateProduct } from "@/data/products";
import { addScan, eanChecksumOk, makeScanFilter, normalizeBarcode } from "@/domain/barcode";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("@/lib/photos", () => ({ deletePhoto: jest.fn() }));

const SHOP = "shop-1";
const base = { name: "Riz parfumé 5 kg", buyPrice: 2350, sellPrice: 2500, stockQty: 12, lowStockThreshold: 3 };
beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

describe("codes-barres", () => {
  it("normalise : espaces retirés, UPC-A en EAN-13, vide ou trop long refusé", () => {
    expect(normalizeBarcode(" 6111 2455 91234 ")).toBe("6111245591234");
    expect(normalizeBarcode("036000291452")).toBe("0036000291452");
    expect(normalizeBarcode("ABC-123")).toBe("ABC-123");
    expect(normalizeBarcode("")).toBeNull();
    expect(normalizeBarcode("9".repeat(33))).toBeNull();
  });

  it("vérifie la clé EAN-13 / EAN-8 (les autres codes passent)", () => {
    expect(eanChecksumOk("4006381333931")).toBe(true);
    expect(eanChecksumOk("4006381333932")).toBe(false);
    expect(eanChecksumOk("96385074")).toBe(true);
    expect(eanChecksumOk("ABC-123")).toBe(true);
  });

  it("ignore la même lecture répétée par la caméra, pas un nouveau scan plus tard", () => {
    const accept = makeScanFilter(1500);
    expect([accept("A", 0), accept("A", 400), accept("B", 500), accept("A", 600), accept("A", 2500)]).toEqual([true, false, true, true, true]);
    expect(addScan(addScan({}, "p1"), "p1", 2)).toEqual({ p1: 3 });
  });

  it("retrouve le produit au scan, prévient d'un code déjà pris, envoie le code au serveur", () => {
    const id = createProduct(SHOP, { ...base, barcode: "036000291452" });
    expect(db.select().from(outbox).get()!.payload).toMatchObject({ barcode: "0036000291452" });
    expect(findByBarcode(SHOP, "036000291452")?.id).toBe(id);
    expect(findByBarcode("autre-boutique", "036000291452")).toBeNull();
    expect(barcodeOwner(SHOP, "0036000291452", id)).toBeNull();
    const other = createProduct(SHOP, { ...base, name: "Huile" });
    expect(barcodeOwner(SHOP, "0036000291452", other)?.name).toBe("Riz parfumé 5 kg");
    updateProduct(id, { barcode: "" });
    expect(findByBarcode(SHOP, "036000291452")).toBeNull();
  });
});
