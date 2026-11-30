/**
 * Génère src/theme/tokens.ts à partir de design/tokens.json (source unique, alignée sur Figma).
 * Usage : npm run tokens
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

type Leaf = { $type: string; $value: unknown; $description?: string };
type Tree = { [key: string]: Tree | Leaf | string };

const root = resolve(import.meta.dirname, "..");
const source = resolve(root, "../design/tokens.json");
const target = resolve(root, "src/theme/tokens.ts");

const json = JSON.parse(readFileSync(source, "utf8")) as Tree;

function isLeaf(node: unknown): node is Leaf {
  return typeof node === "object" && node !== null && "$value" in node;
}

/** Remplace les références {font.family.bold} par leur valeur. */
function resolveRef(value: unknown): unknown {
  if (typeof value === "string" && /^\{.+\}$/.test(value)) {
    const path = value.slice(1, -1).split(".");
    let node: unknown = json;
    for (const key of path) node = (node as Tree)[key];
    if (!isLeaf(node)) throw new Error(`Référence introuvable : ${value}`);
    return resolveRef(node.$value);
  }
  if (Array.isArray(value)) return value.map(resolveRef);
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRef(v)]));
  }
  return value;
}

/** Transforme l'arbre en objet simple ; les clés en kebab-case deviennent camelCase. */
function flatten(node: Tree): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith("$")) continue;
    const camel = key.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    out[camel] = isLeaf(child) ? resolveRef(child.$value) : flatten(child as Tree);
  }
  return out;
}

const tokens = flatten(json);
const banner = `// FICHIER GÉNÉRÉ par scripts/build-tokens.ts depuis design/tokens.json : ne pas modifier.\n`;
const body = `export const tokens = ${JSON.stringify(tokens, null, 2)} as const;

export type ColorScheme = keyof typeof tokens.color;
export type ColorToken = keyof typeof tokens.color.light;
export type TypographyToken = keyof typeof tokens.typography;
`;
writeFileSync(target, banner + body);
console.log(`Tokens écrits dans ${target}`);
