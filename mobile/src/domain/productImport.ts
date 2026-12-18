/**
 * Import de produits depuis un tableau Excel ou CSV : repérage des colonnes (noms libres :
 * « Prix de vente », « PV », « Qté »…), lecture des montants écrits à la main (« 1 500 F »),
 * contrôle de chaque ligne, puis plan d'import : produits à créer, produits à mettre à jour
 * (même nom, sans tenir compte des majuscules ni des accents), lignes ignorées avec la raison.
 *
 * Le stock du fichier est un COMPTAGE (inventaire) : pour un produit existant, on envoie la
 * différence avec le stock actuel (stock_delta), jamais une valeur qui écraserait les ventes
 * faites sur un autre téléphone.
 *
 * Prix de gros : « Prix de gros » et « Gros à partir de » vont ensemble (une case vide reprend
 * la valeur actuelle du produit) ; le prix de gros doit rester sous le prix de vente.
 *
 * Code-barres : un produit est d'abord retrouvé par son code-barres, sinon par son nom.
 */
import type { Cell, Sheet } from "@/lib/xlsx";

import { normalizeBarcode } from "./barcode";
import { WHOLESALE_MIN_QTY } from "./wholesale";

export type ImportField = "name" | "sellPrice" | "buyPrice" | "stock" | "threshold" | "unit" | "category" | "wholesalePrice" | "wholesaleMinQty" | "barcode";
export type ColumnMap = Partial<Record<ImportField, number>>;

export type ExistingProduct = {
  id: string;
  name: string;
  sellPrice: number;
  buyPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  unit: string | null;
  category: string | null;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  barcode: string | null;
};

export type ErrorReason = "no_name" | "no_price" | "bad_price" | "bad_number" | "bad_wholesale" | "bad_barcode" | "too_long" | "duplicate" | "example";
export type RowError = { line: number; name: string; reason: ErrorReason };

export type NewProduct = {
  line: number;
  name: string;
  sellPrice: number;
  buyPrice: number;
  stockQty: number;
  lowStockThreshold: number;
  unit: string | null;
  category: string | null;
  wholesalePrice: number | null;
  wholesaleMinQty: number | null;
  barcode: string | null;
};

export type ChangeField = "sellPrice" | "buyPrice" | "stock" | "threshold" | "unit" | "category" | "wholesalePrice" | "wholesaleMinQty" | "barcode";
export type Change = { field: ChangeField; from: number | string | null; to: number | string | null };
export type ProductUpdate = {
  line: number;
  id: string;
  name: string;
  patch: Partial<Pick<ExistingProduct, "sellPrice" | "buyPrice" | "lowStockThreshold" | "unit" | "category" | "wholesalePrice" | "wholesaleMinQty" | "barcode">>;
  stockDelta: number;
  changes: Change[];
};

export type ImportPlan = {
  columns: ImportField[];
  creates: NewProduct[];
  updates: ProductUpdate[];
  unchanged: number;
  errors: RowError[];
};

export const MAX_ROWS = 2000;
export const NAME_MAX = 80;
export const CATEGORY_MAX = 40;
export const UNIT_MAX = 16;
const AMOUNT_MAX = 1_000_000_000;
const QTY_MAX = 1_000_000;
/** Même valeur que le formulaire « Nouveau produit ». */
export const DEFAULT_THRESHOLD = 3;

/** « Catégorie » → « categorie » : minuscules, sans accents ni ponctuation. */
export function normalizeHeader(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/** Clé de comparaison des noms : « Riz  Parfumé » et « riz parfume » sont le même produit. */
export function nameKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Devine le champ d'un titre de colonne. L'ordre des tests compte : « Prix de gros » avant
 * « Prix », « Prix d'achat » avant « Prix ».
 */
export function headerField(header: string): ImportField | null {
  const h = normalizeHeader(header);
  if (!h || header.length > 40) return null;
  if (h.includes("gros") || h.includes("revend")) {
    const qty = ["partir", "quantit", "qte", "qty", "min", "seuil"].some((w) => h.includes(w)) || h.endsWith("des");
    return qty ? "wholesaleMinQty" : "wholesalePrice";
  }
  if (h.includes("barre") || h.includes("ean") || h.includes("gencod") || h.startsWith("code") || h === "upc") return "barcode";
  if (h.startsWith("unit")) return "unit";
  if (h.includes("achat") || h.includes("cout") || h === "pa") return "buyPrice";
  if (h.includes("vente") || h === "pv") return "sellPrice";
  if (h.includes("seuil") || h.includes("alerte") || h.includes("minimum") || h === "min") return "threshold";
  if (h.includes("categ") || h.includes("famille") || h.includes("rayon")) return "category";
  if (h.includes("prix") || h.includes("price") || h.includes("tarif")) return "sellPrice";
  if (h.includes("stock") || h.includes("quantit") || h === "qte" || h === "qty") return "stock";
  if (h.includes("nom") || h.includes("produit") || h.includes("article") || h.includes("design") || h.includes("libell") || h === "name")
    return "name";
  return null;
}

/** Ligne d'en-tête : la première (parmi les 15 premières) qui a un nom ET au moins une autre colonne connue. */
export function findHeader(grid: string[][]): { row: number; map: ColumnMap } | null {
  for (let r = 0; r < Math.min(grid.length, 15); r++) {
    const map: ColumnMap = {};
    (grid[r] ?? []).forEach((cell, c) => {
      const field = headerField(cell ?? "");
      if (field && map[field] === undefined) map[field] = c;
    });
    if (map.name !== undefined && Object.keys(map).length >= 2) return { row: r, map };
  }
  return null;
}

/**
 * Montant ou quantité écrit à la main : « 1 500 », « 1.500 F », « 2 500 FCFA », « 2,5 ».
 * undefined si la case est vide, NaN si ce n'est pas un nombre.
 */
export function parseNumber(raw: string | undefined): number | undefined {
  const s = (raw ?? "")
    .trim()
    .replace(/(f\s*cfa|cfa|xof|frs?|f)$/i, "")
    .replace(/[\s\u00a0\u202f]/g, "");
  if (!s) return undefined;
  const thousands = /^-?\d{1,3}([.,]\d{3})+$/.test(s);
  const n = Number(thousands ? s.replace(/[.,]/g, "") : s.replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

const cellAt = (row: string[], col: number | undefined) => (col === undefined ? "" : (row[col] ?? "").trim());
const textOrNull = (s: string, max: number) => (s ? s.slice(0, max) : null);

type Parsed = {
  name: string;
  sellPrice?: number;
  buyPrice?: number;
  stock?: number;
  threshold?: number;
  unit?: string | null;
  category?: string | null;
  wholesalePrice?: number;
  wholesaleMinQty?: number;
  barcode?: string;
};

/** Lit une ligne. Les cases vides restent undefined : « ne pas toucher » pour un produit existant. */
function parseRow(row: string[], map: ColumnMap): Parsed | ErrorReason {
  const name = cellAt(row, map.name).replace(/\s+/g, " ");
  const num = (f: ImportField) => parseNumber(cellAt(row, map[f]));
  const sellPrice = num("sellPrice");
  const buyPrice = num("buyPrice");
  const stock = num("stock");
  const threshold = num("threshold");
  const wholesalePrice = num("wholesalePrice");
  const wholesaleMinQty = num("wholesaleMinQty");
  if (!name) return "no_name";
  if (name.length > NAME_MAX) return "too_long";
  if (/^exemple\b/.test(nameKey(name))) return "example";
  if (sellPrice !== undefined && !(sellPrice > 0 && sellPrice <= AMOUNT_MAX)) return "bad_price";
  if (buyPrice !== undefined && !(buyPrice >= 0 && buyPrice <= AMOUNT_MAX)) return "bad_price";
  for (const q of [stock, threshold]) if (q !== undefined && !(q >= 0 && q <= QTY_MAX)) return "bad_number";
  if (wholesalePrice !== undefined && !(wholesalePrice >= 1 && wholesalePrice <= AMOUNT_MAX)) return "bad_wholesale";
  if (wholesaleMinQty !== undefined && !(wholesaleMinQty >= WHOLESALE_MIN_QTY && wholesaleMinQty <= QTY_MAX)) return "bad_wholesale";
  const round = (n: number | undefined) => (n === undefined ? undefined : Math.round(n));
  const out: Parsed = {
    name,
    sellPrice: round(sellPrice),
    buyPrice: round(buyPrice),
    stock: round(stock),
    threshold: round(threshold),
    wholesalePrice: round(wholesalePrice),
    wholesaleMinQty: round(wholesaleMinQty),
  };
  const rawCode = cellAt(row, map.barcode);
  if (rawCode) {
    const code = normalizeBarcode(rawCode);
    if (!code) return "bad_barcode";
    out.barcode = code;
  }
  if (map.unit !== undefined) out.unit = textOrNull(cellAt(row, map.unit), UNIT_MAX);
  if (map.category !== undefined) out.category = textOrNull(cellAt(row, map.category), CATEGORY_MAX);
  if (out.sellPrice === 0) return "bad_price";
  return out;
}

/** Une ligne est vide si toutes ses cases le sont (lignes de séparation, fin du tableau). */
const isBlank = (row: string[] | undefined) => !row || row.every((c) => !(c ?? "").trim());

export function planImport(grid: string[][], existing: ExistingProduct[]): ImportPlan {
  const header = findHeader(grid);
  if (!header) throw new Error("no_header");
  const rows = grid.slice(header.row + 1);
  if (rows.filter((r) => !isBlank(r)).length > MAX_ROWS) throw new Error("too_many");
  const byName = new Map<string, ExistingProduct>();
  const byCode = new Map<string, ExistingProduct>();
  for (const p of existing) {
    if (!byName.has(nameKey(p.name))) byName.set(nameKey(p.name), p);
    if (p.barcode && !byCode.has(p.barcode)) byCode.set(p.barcode, p);
  }
  const seen = new Set<string>();
  const plan: ImportPlan = {
    columns: (Object.keys(header.map) as ImportField[]).sort((a, b) => header.map[a]! - header.map[b]!),
    creates: [],
    updates: [],
    unchanged: 0,
    errors: [],
  };

  rows.forEach((row, i) => {
    if (isBlank(row)) return;
    const line = header.row + i + 2; // numéro de ligne tel qu'Excel l'affiche
    const parsed = parseRow(row, header.map);
    const rawName = cellAt(row, header.map.name);
    if (typeof parsed === "string") {
      plan.errors.push({ line, name: rawName, reason: parsed });
      return;
    }
    // Le code-barres désigne le produit en priorité (le nom peut être écrit autrement).
    const current = (parsed.barcode ? byCode.get(parsed.barcode) : undefined) ?? byName.get(nameKey(parsed.name));
    const keys = [current ? `id:${current.id}` : `name:${nameKey(parsed.name)}`, ...(parsed.barcode ? [`code:${parsed.barcode}`] : [])];
    if (keys.some((k) => seen.has(k))) {
      plan.errors.push({ line, name: parsed.name, reason: "duplicate" });
      return;
    }
    keys.forEach((k) => seen.add(k));
    // Prix de gros final (case vide : valeur actuelle) : complet et sous le prix de vente.
    const sell = parsed.sellPrice ?? current?.sellPrice;
    const wPrice = parsed.wholesalePrice ?? current?.wholesalePrice ?? null;
    const wQty = parsed.wholesaleMinQty ?? current?.wholesaleMinQty ?? null;
    const touchesWholesale = parsed.wholesalePrice !== undefined || parsed.wholesaleMinQty !== undefined;
    if (touchesWholesale && (wPrice === null || wQty === null || (sell !== undefined && wPrice >= sell))) {
      plan.errors.push({ line, name: parsed.name, reason: "bad_wholesale" });
      return;
    }
    if (!current) {
      if (parsed.sellPrice === undefined) {
        plan.errors.push({ line, name: parsed.name, reason: "no_price" });
        return;
      }
      plan.creates.push({
        line,
        name: parsed.name,
        sellPrice: parsed.sellPrice,
        buyPrice: parsed.buyPrice ?? 0,
        stockQty: parsed.stock ?? 0,
        lowStockThreshold: parsed.threshold ?? DEFAULT_THRESHOLD,
        unit: parsed.unit ?? null,
        category: parsed.category ?? null,
        wholesalePrice: wPrice,
        wholesaleMinQty: wQty,
        barcode: parsed.barcode ?? null,
      });
      return;
    }
    // Nouveau prix de vente sous le prix de gros actuel (non modifié dans le fichier).
    if (!touchesWholesale && wPrice !== null && sell !== undefined && wPrice >= sell) {
      plan.errors.push({ line, name: parsed.name, reason: "bad_wholesale" });
      return;
    }
    const update: ProductUpdate = { line, id: current.id, name: current.name, patch: {}, stockDelta: 0, changes: [] };
    const pairs: [ChangeField, keyof ProductUpdate["patch"] | null, number | string | null | undefined, number | string | null][] = [
      ["sellPrice", "sellPrice", parsed.sellPrice, current.sellPrice],
      ["buyPrice", "buyPrice", parsed.buyPrice, current.buyPrice],
      ["threshold", "lowStockThreshold", parsed.threshold, current.lowStockThreshold],
      ["unit", "unit", parsed.unit, current.unit],
      ["category", "category", parsed.category, current.category],
      ["wholesalePrice", "wholesalePrice", parsed.wholesalePrice, current.wholesalePrice],
      ["wholesaleMinQty", "wholesaleMinQty", parsed.wholesaleMinQty, current.wholesaleMinQty],
      ["barcode", "barcode", parsed.barcode, current.barcode],
      ["stock", null, parsed.stock, current.stockQty],
    ];
    for (const [field, key2, to, from] of pairs) {
      if (to === undefined || to === from) continue;
      // Une case vide (unité, catégorie) n'efface pas ce qui existe déjà.
      if (to === null) continue;
      update.changes.push({ field, from, to });
      if (key2) (update.patch as Record<string, unknown>)[key2] = to;
      else update.stockDelta = (to as number) - (from as number);
    }
    if (update.changes.length) plan.updates.push(update);
    else plan.unchanged++;
  });
  return plan;
}

export const TEMPLATE_HEADERS = ["Nom", "Prix de vente", "Prix d'achat", "Stock", "Seuil d'alerte", "Unité", "Catégorie", "Prix de gros", "Gros à partir de", "Code-barres"];

/**
 * Modèle à remplir : le stock actuel (pour tout modifier d'un coup dans Excel), ou deux
 * lignes « Exemple » quand il n'y a encore aucun produit (ignorées à l'import).
 */
export function templateSheet(products: ExistingProduct[], titles: { title: string; hint: string }): Sheet {
  const rows: Cell[][] = products.length
    ? products.map((p) => [p.name, p.sellPrice, p.buyPrice, p.stockQty, p.lowStockThreshold, p.unit, p.category, p.wholesalePrice, p.wholesaleMinQty, p.barcode])
    : [
        ["Exemple : Riz parfumé 1 kg", 900, 750, 25, 5, "kg", "Alimentation", 850, 10, "6111245591234"],
        ["Exemple : Savon Madar", 300, 225, 40, 10, "pièce", "Hygiène", null, null, null],
      ];
  return {
    name: "Produits",
    title: [titles.title, titles.hint],
    columns: TEMPLATE_HEADERS.map((header, i) => ({ header, width: i === 0 ? 32 : i === 9 ? 18 : 15, amount: i === 1 || i === 2 || i === 7 })),
    rows,
  };
}
