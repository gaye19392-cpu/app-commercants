import fr from "@/i18n/fr.json";
import wo from "@/i18n/wo.json";

type Tree = { [k: string]: string | Tree };
const keys = (tree: Tree, prefix = ""): string[] =>
  Object.entries(tree).flatMap(([k, v]) => (typeof v === "string" ? [`${prefix}${k}`] : keys(v, `${prefix}${k}.`)));

describe("traductions", () => {
  it("fr.json et wo.json ont exactement les mêmes clés", () => {
    expect(keys(wo as Tree).sort()).toEqual(keys(fr as Tree).sort());
  });
  it("aucun texte français vide", () => {
    const flat = (tree: Tree): string[] => Object.values(tree).flatMap((v) => (typeof v === "string" ? [v] : flat(v)));
    expect(flat(fr as Tree).filter((v) => !v.trim())).toEqual([]);
  });
});
