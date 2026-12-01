/** Mots de la voix off avec leurs temps (début du premier caractère, fin du dernier). */
import { readFileSync } from "node:fs";

export function words(timingsFile) {
  const { alignment: a } = JSON.parse(readFileSync(timingsFile, "utf8"));
  const out = [];
  let cur = null;
  a.characters.forEach((c, i) => {
    if (c === " " || c === "\n") {
      if (cur) out.push(cur);
      cur = null;
      if (c === "\n" && out.length) out.at(-1).eol = true;
      return;
    }
    if (!cur) cur = { w: "", s: a.character_start_times_seconds[i] };
    cur.w += c;
    cur.e = a.character_end_times_seconds[i];
  });
  if (cur) out.push(cur);
  // Ponctuation isolée (« ? », « : ») rattachée au mot précédent.
  return out.reduce((acc, w) => {
    if (/^[?:!;…]+$/.test(w.w) && acc.length) {
      acc.at(-1).w += ` ${w.w}`;
      acc.at(-1).e = w.e;
      acc.at(-1).eol ||= w.eol;
    } else acc.push(w);
    return acc;
  }, []);
}
