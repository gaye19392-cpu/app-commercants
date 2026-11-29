/** Vérifie que fr.json et wo.json ont les mêmes clés et liste les traductions wolof manquantes. */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type Tree = { [k: string]: string | Tree };
const load = (name: string) =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, `../src/i18n/${name}.json`), "utf8")) as Tree;

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "string") out.set(key, v);
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv);
  }
  return out;
}

const fr = flatten(load("fr"));
const wo = flatten(load("wo"));
const missingInWo = [...fr.keys()].filter((k) => !wo.has(k));
const extraInWo = [...wo.keys()].filter((k) => !fr.has(k));
const untranslated = [...fr.keys()].filter((k) => wo.has(k) && !wo.get(k)?.trim());

// Une traduction doit garder exactement les mêmes variables {{…}} que le français.
const vars = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort().join(",");
const badVars = [...fr.keys()].filter((k) => wo.get(k)?.trim() && vars(fr.get(k)!) !== vars(wo.get(k)!));
if (badVars.length) {
  console.error("Variables différentes entre français et wolof :", badVars);
  process.exit(1);
}

if (missingInWo.length || extraInWo.length) {
  console.error("Clés différentes entre fr.json et wo.json :", { missingInWo, extraInWo });
  process.exit(1);
}
console.log(`${fr.size} textes · wolof traduit : ${fr.size - untranslated.length}/${fr.size}`);
if (process.argv.includes("--list")) for (const k of untranslated) console.log(`  [wolof] ${k} = ${fr.get(k)}`);
