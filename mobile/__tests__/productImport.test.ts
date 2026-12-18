import { strToU8, zipSync } from "fflate";

import { db } from "@/db/client";
import { outbox, products } from "@/db/schema";
import { applyImport, planFromBytes } from "@/data/productImport";
import { createProduct } from "@/data/products";
import { findHeader, headerField, parseNumber, planImport, templateSheet, type ExistingProduct } from "@/domain/productImport";
import { readCsv, readSheet, readXlsx } from "@/lib/sheetRead";
import { buildXlsx } from "@/lib/xlsx";

import { clearTables } from "../test-support/memoryDb";

jest.mock("@/db/client", () => require("../test-support/memoryDb").createMemoryDb()); // eslint-disable-line @typescript-eslint/no-require-imports
jest.mock("@/store/session", () => ({ deviceId: () => "test-device" }));
jest.mock("drizzle-orm/expo-sqlite", () => ({ useLiveQuery: jest.fn() }));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(), shareAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn(), Paths: {} }));

const SHOP = "00000000-0000-4000-8000-000000000001";
beforeEach(() => clearTables((jest.requireMock("@/db/client") as { sqlite: { exec: (s: string) => void } }).sqlite));

const riz: ExistingProduct = { id: "p1", name: "Riz parfumé", sellPrice: 900, buyPrice: 750, stockQty: 10, lowStockThreshold: 5, unit: "kg", category: null, wholesalePrice: null, wholesaleMinQty: null, barcode: null };

describe("lecture des fichiers", () => {
  it("relit un classeur créé par l'application (texte, nombres, colonnes vides)", () => {
    const bytes = buildXlsx([
      { name: "Produits", title: ["Mes produits"], columns: [{ header: "Nom" }, { header: "Prix" }, { header: "Unité" }], rows: [["Café & thé <1>", 1500, null], ["Sucre", 650.0000001, "kg"]] },
    ]);
    expect(readXlsx(bytes)).toEqual([["Mes produits"], [], ["Nom", "Prix", "Unité"], ["Café & thé <1>", "1500"], ["Sucre", "650", "kg"]]);
  });

  it("lit les textes partagés et le texte enrichi d'un fichier Excel ordinaire", () => {
    const xml = (s: string) => strToU8(`<?xml version="1.0"?>${s}`);
    const bytes = zipSync({
      "xl/workbook.xml": xml('<workbook><sheets><sheet name="A" sheetId="1" r:id="rId7"/></sheets></workbook>'),
      "xl/_rels/workbook.xml.rels": xml('<Relationships><Relationship Id="rId7" Target="worksheets/data.xml"/></Relationships>'),
      "xl/sharedStrings.xml": xml("<sst><si><t>Désignation</t></si><si><r><t>Riz </t></r><r><t>brisé</t></r></si></sst>"),
      "xl/worksheets/data.xml": xml(
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="str"><v>PV</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c><c r="C2"><v>450</v></c></row></sheetData></worksheet>',
      ),
    });
    expect(readSheet(bytes)).toEqual([["Désignation", "", "PV"], ["Riz brisé", "", "450"]]);
  });

  it("lit un CSV français (point-virgule, guillemets, Windows-1252)", () => {
    expect(readCsv('Nom;Prix\r\n"Lait ""Bonnet""; 1L";1 200\r\n')).toEqual([["Nom", "Prix"], ['Lait "Bonnet"; 1L', "1 200"]]);
    const latin1 = Uint8Array.from([...("Nom,Cat" + "\xe9" + "gorie\nRiz,C" + "\xe9" + "r" + "\xe9" + "ales")].map((c) => c.charCodeAt(0)));
    expect(readSheet(latin1)).toEqual([["Nom", "Catégorie"], ["Riz", "Céréales"]]);
  });

  it("refuse les anciens .xls et les fichiers illisibles", () => {
    expect(() => readSheet(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0]))).toThrow("old_xls");
    expect(() => readSheet(Uint8Array.from([0x50, 0x4b, 1, 2, 3]))).toThrow("unreadable");
  });
});

describe("règles d'import", () => {
  it("reconnaît les titres de colonnes courants", () => {
    expect(["Nom du produit", "Prix de vente", "PV", "Prix d'achat", "Coût", "Qté", "Quantité en stock", "Stock minimum", "Unité de vente", "Famille", "Prix unitaire"].map(headerField)).toEqual([
      "name", "sellPrice", "sellPrice", "buyPrice", "buyPrice", "stock", "stock", "threshold", "unit", "category", "sellPrice",
    ]);
    // Les lignes de titre (une seule colonne reconnue) sont sautées.
    expect(findHeader([["Mes produits"], ["Nom", "Prix"]])).toEqual({ row: 1, map: { name: 0, sellPrice: 1 } });
  });

  it("lit les montants écrits à la main", () => {
    expect(["1 500", "1.500", "1,500", "2 500 FCFA", "750F", "2,5", "", "abc", "12 frs"].map(parseNumber)).toEqual([1500, 1500, 1500, 2500, 750, 2.5, undefined, NaN, 12]);
  });

  it("prépare créations, mises à jour et lignes ignorées", () => {
    const grid = [
      ["Nom", "Prix de vente", "Prix d'achat", "Stock", "Unité"],
      ["riz  PARFUME", "1 000", "", "25", ""], // même produit : prix et stock changent, unité vide = inchangée
      ["Savon", "300", "200", "", "pièce"],
      [""],
      ["Savon", "350", "", "", ""], // doublon
      ["Huile", "", "", "", ""], // nouveau sans prix
      ["", "500"], // sans nom
      ["Exemple : Sucre", "650"],
      ["Thé", "-5"],
    ];
    const plan = planImport(grid, [riz]);
    expect(plan.columns).toEqual(["name", "sellPrice", "buyPrice", "stock", "unit"]);
    expect(plan.creates).toEqual([{ line: 3, name: "Savon", sellPrice: 300, buyPrice: 200, stockQty: 0, lowStockThreshold: 3, unit: "pièce", category: null, wholesalePrice: null, wholesaleMinQty: null, barcode: null }]);
    expect(plan.updates).toEqual([
      {
        line: 2, id: "p1", name: "Riz parfumé", patch: { sellPrice: 1000 }, stockDelta: 15,
        changes: [{ field: "sellPrice", from: 900, to: 1000 }, { field: "stock", from: 10, to: 25 }],
      },
    ]);
    expect(plan.errors.map((e) => [e.line, e.reason])).toEqual([[5, "duplicate"], [6, "no_price"], [7, "no_name"], [8, "example"], [9, "bad_price"]]);
  });

  it("compte les produits identiques et refuse un tableau sans en-tête", () => {
    const plan = planImport([["Produit", "Prix"], ["Riz parfumé", "900"]], [riz]);
    expect(plan).toMatchObject({ creates: [], updates: [], unchanged: 1, errors: [] });
    expect(() => planImport([["a", "b"], ["c", "d"]], [])).toThrow("no_header");
  });

  it("le modèle contient le stock actuel, ou des exemples ignorés à l'import", () => {
    const titles = { title: "Mes produits", hint: "Une ligne par produit" };
    expect(templateSheet([riz], titles).rows).toEqual([["Riz parfumé", 900, 750, 10, 5, "kg", null, null, null, null]]);
    const empty = readXlsx(buildXlsx([templateSheet([], titles)]));
    const plan = planImport(empty, []);
    expect(plan.creates).toEqual([]);
    expect(plan.errors.map((e) => e.reason)).toEqual(["example", "example"]);
  });
});

describe("import dans la base locale", () => {
  it("crée et met à jour en une fois, le stock part en stock_delta", () => {
    const id = createProduct(SHOP, { name: "Riz parfumé", buyPrice: 750, sellPrice: 900, stockQty: 10, lowStockThreshold: 5 });
    db.delete(outbox).run();
    const csv = strToU8("Nom;Prix de vente;Stock;Catégorie\nRiz parfumé;1000;4;Céréales\nSavon;300;40;\n");
    const plan = planFromBytes(SHOP, csv);
    expect(applyImport(SHOP, plan)).toEqual({ created: 1, updated: 1 });

    const rows = db.select().from(products).all();
    expect(rows.map((p) => [p.name, p.sellPrice, p.stockQty, p.category]).sort()).toEqual([
      ["Riz parfumé", 1000, 4, "Céréales"],
      ["Savon", 300, 40, null],
    ]);
    const queued = db.select().from(outbox).all();
    expect(queued.filter((o) => o.rowId === id).map((o) => o.fields)).toEqual([["sell_price", "category"]]);
    // Le stock du fichier est noté comme un inventaire : −6 (10 → 4), envoyé au serveur.
    const counts = queued.filter((o) => o.tableName === "stock_movements");
    expect(counts.map((o) => [o.payload.product_id, o.payload.kind, o.payload.qty_delta, o.payload.qty_before])).toEqual([[id, "count", -6, 10]]);
    expect(queued.filter((o) => o.tableName === "products" && o.rowId !== id)).toHaveLength(1);
  });
});

describe("prix de gros dans le fichier", () => {
  const grid = (...rows: string[][]) => [["Nom", "Prix de vente", "Prix de gros", "Gros à partir de"], ...rows];

  it("reconnaît les colonnes de gros avant « Prix »", () => {
    expect(["Prix de gros", "Gros à partir de", "Qté gros", "Gros dès", "Prix revendeur", "Prix"].map(headerField)).toEqual([
      "wholesalePrice",
      "wholesaleMinQty",
      "wholesaleMinQty",
      "wholesaleMinQty",
      "wholesalePrice",
      "sellPrice",
    ]);
  });

  it("crée avec un prix de gros, met à jour celui d'un produit existant", () => {
    const plan = planImport(grid(["Sucre", "700", "650", "12"], ["Riz parfumé", "", "850", "10"]), [riz]);
    expect(plan.creates[0]).toMatchObject({ name: "Sucre", wholesalePrice: 650, wholesaleMinQty: 12 });
    expect(plan.updates[0]!.patch).toEqual({ wholesalePrice: 850, wholesaleMinQty: 10 });
  });

  it("une case vide reprend la valeur actuelle ; refuse un prix de gros incomplet ou trop haut", () => {
    const rizGros = { ...riz, wholesalePrice: 850, wholesaleMinQty: 10 };
    const plan = planImport(
      grid(
        ["Riz parfumé", "", "", "20"], // quantité seule : garde 850 F
        ["Sucre", "700", "650", ""], // nouveau produit sans quantité
        ["Lait", "500", "500", "10"], // pas plus bas que le prix de vente
        ["Thé", "1500", "1400", "1"], // « gros » dès 1 unité
      ),
      [rizGros],
    );
    expect(plan.updates[0]!.patch).toEqual({ wholesaleMinQty: 20 });
    expect(plan.errors.map((e) => [e.name, e.reason])).toEqual([
      ["Sucre", "bad_wholesale"],
      ["Lait", "bad_wholesale"],
      ["Thé", "bad_wholesale"],
    ]);
    // Nouveau prix de vente sous le prix de gros actuel : ligne refusée.
    expect(planImport([["Nom", "Prix"], ["Riz parfumé", "800"]], [rizGros]).errors[0]!.reason).toBe("bad_wholesale");
  });

  it("le modèle contient les colonnes de gros", () => {
    const sheet = templateSheet([], { title: "T", hint: "H" });
    expect(sheet.columns.map((c) => c.header).slice(-3)).toEqual(["Prix de gros", "Gros à partir de", "Code-barres"]);
    expect(planImport(readXlsx(buildXlsx([sheet])), []).creates).toEqual([]); // lignes « Exemple » ignorées
  });

  it("à l'import, prix et quantité de gros partent ensemble au serveur", () => {
    const id = createProduct(SHOP, { name: "Riz parfumé", sellPrice: 900, buyPrice: 750, stockQty: 10, lowStockThreshold: 5, wholesalePrice: 850, wholesaleMinQty: 10 });
    const plan = planImport(grid(["Riz parfumé", "", "800", ""]), [{ ...riz, id, wholesalePrice: 850, wholesaleMinQty: 10 }]);
    applyImport(SHOP, plan);
    const last = db.select().from(outbox).all().at(-1)!;
    expect(last.fields).toEqual(["wholesale_price", "wholesale_min_qty"]);
    expect(db.select().from(products).get()).toMatchObject({ wholesalePrice: 800, wholesaleMinQty: 10 });
  });
});

describe("code-barres dans le fichier", () => {
  it("reconnaît la colonne, retrouve un produit par son code même si le nom diffère", () => {
    expect(["Code-barres", "EAN", "Code", "Gencod", "Code produit"].map(headerField)).toEqual(["barcode", "barcode", "barcode", "barcode", "barcode"]);
    const rizCode = { ...riz, barcode: "6111245591234" };
    const plan = planImport(
      [
        ["Nom", "Prix", "Code-barres"],
        ["RIZ PARFUME 1KG", "950", "6111245591234"], // même code : c'est le riz
        ["Sucre", "700", "036000291452"], // UPC-A lu par Excel : enregistré en EAN-13
        ["Lait", "500", "6111245591234"], // code déjà pris par une ligne du fichier
      ],
      [rizCode],
    );
    expect(plan.updates).toHaveLength(1);
    expect(plan.updates[0]).toMatchObject({ id: "p1", patch: { sellPrice: 950 } });
    expect(plan.creates[0]).toMatchObject({ name: "Sucre", barcode: "0036000291452" });
    expect(plan.errors.map((e) => [e.name, e.reason])).toEqual([["Lait", "duplicate"]]);
  });

  it("refuse un code trop long", () => {
    const plan = planImport([["Nom", "Prix", "EAN"], ["Riz", "900", "1".repeat(40)]], []);
    expect(plan.errors[0]!.reason).toBe("bad_barcode");
  });
});
