/**
 * Cale le texte d'un script sur une voix enregistrée (téléphone, WhatsApp…) sans reconnaissance
 * vocale (le wolof n'est pas reconnu) : les pauses séparent les phrases, une par ligne du script,
 * puis les mots sont répartis dans chaque phrase selon leur longueur.
 *
 *   node video-agent/promo/align.mjs <enregistrement> <script.md> <dossier-de-sortie>
 *
 * Écrit voix.mp3 (début et fin de silence retirés, volume égalisé) et words.json
 * ([{ w, s, e, eol }], comme words.mjs pour une voix ElevenLabs).
 */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [input, scriptFile, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });

const md = readFileSync(scriptFile, "utf8").split(/^---\s*$/m);
const sentences = md[1].trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

// 1. Voix nettoyée : mono → stéréo 44,1 kHz, filtre des graves (bruit de fond), volume égalisé.
const clean = join(outDir, "voix-brute.wav");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", input, "-ac", "1", "-ar", "44100", "-af", "highpass=f=80,loudnorm=I=-16:TP=-1.5", clean]);

// 2. Silences (au moins 0,25 s sous -38 dB).
const probe = (f) => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim();
const total = probe(clean);
// ffmpeg écrit les silences trouvés dans son journal (stderr).
const run = (threshold) =>
  spawnSync("ffmpeg", ["-hide_banner", "-nostats", "-i", clean, "-af", `silencedetect=noise=${threshold}dB:d=0.25`, "-f", "null", "-"], { encoding: "utf8" }).stderr ?? "";
let gaps = [];
for (const th of [-38, -34, -30, -42]) {
  const log = run(th) || "";
  const starts = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]);
  const ends = [...log.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
  gaps = starts.map((s, i) => ({ s, e: ends[i] ?? total })).filter((g) => g.e > g.s);
  const inner = gaps.filter((g) => g.s > 0.05 && g.e < total - 0.05);
  if (inner.length >= sentences.length - 1) break;
}
const lead = gaps.find((g) => g.s <= 0.05)?.e ?? 0;
const tail = gaps.find((g) => g.e >= total - 0.05)?.s ?? total;
// Les pauses les plus longues entre le début et la fin de la parole séparent les phrases.
const inner = gaps.filter((g) => g.s > lead && g.e < tail);
if (inner.length < sentences.length - 1) {
  console.error(`Seulement ${inner.length + 1} phrases repérées pour ${sentences.length} attendues : marquez une pause d'une demi-seconde entre chaque phrase, puis réenregistrez.`);
  process.exit(1);
}
// Choix des pauses : chaque phrase doit durer à peu près en proportion de son nombre de lettres,
// et les pauses retenues doivent être longues (une pause dans une phrase est souvent plus courte).
const letters = sentences.map((x) => x.replace(/[^\p{L}\d]/gu, "").length);
const speech = tail - lead - inner.reduce((x, g) => x + (g.e - g.s), 0);
const rate = speech / letters.reduce((x, y) => x + y, 0);
const K = sentences.length - 1;
const cand = [...inner].sort((a, b) => a.s - b.s);
const segCost = (i, from, to) => {
  const dur = Math.max(0.2, to - from);
  return Math.log(dur / (letters[i] * rate)) ** 2;
};
// best[k][j] : coût minimal avec la k-ième coupure placée sur la pause j.
const best = Array.from({ length: K }, () => cand.map(() => ({ cost: Infinity, prev: -1 })));
cand.forEach((g, j) => (best[0][j] = { cost: segCost(0, lead, g.s) - 0.6 * (g.e - g.s), prev: -1 }));
for (let k = 1; k < K; k++)
  cand.forEach((g, j) => {
    for (let p = 0; p < j; p++) {
      const c = best[k - 1][p].cost + segCost(k, cand[p].e, g.s) - 0.6 * (g.e - g.s);
      if (c < best[k][j].cost) best[k][j] = { cost: c, prev: p };
    }
  });
let j = -1;
let bestCost = Infinity;
cand.forEach((g, jj) => {
  const c = best[K - 1][jj].cost + segCost(K, g.e, tail);
  if (c < bestCost) [bestCost, j] = [c, jj];
});
const picked = [];
for (let k = K - 1; k >= 0; k--) {
  picked.unshift(cand[j]);
  j = best[k][j].prev;
}
const cuts = picked;

// 3. Voix finale : 0,15 s de silence gardé avant et après.
const start = Math.max(0, lead - 0.15);
const end = Math.min(total, tail + 0.25);
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", clean, "-ss", start.toFixed(3), "-to", end.toFixed(3), "-ac", "2", "-c:a", "libmp3lame", "-b:a", "192k", join(outDir, "voix.mp3")]);

// 4. Mots répartis dans chaque phrase selon leur nombre de lettres.
const bounds = [lead, ...cuts.flatMap((c) => [c.s, c.e]), tail];
const words = [];
sentences.forEach((sentence, i) => {
  const [a, b] = [bounds[2 * i] - start, bounds[2 * i + 1] - start];
  const ws = sentence.split(/\s+/).reduce((acc, w) => {
    if (/^[?:!;…]+$/.test(w) && acc.length) acc[acc.length - 1] += ` ${w}`;
    else acc.push(w);
    return acc;
  }, []);
  const weight = (w) => w.replace(/[^\p{L}\d]/gu, "").length + 2;
  const sum = ws.reduce((x, w) => x + weight(w), 0);
  let t = a;
  ws.forEach((w, j) => {
    const d = ((b - a) * weight(w)) / sum;
    words.push({ w, s: +t.toFixed(3), e: +(t + d).toFixed(3), ...(j === ws.length - 1 && i < sentences.length - 1 ? { eol: true } : {}) });
    t += d;
  });
});
writeFileSync(join(outDir, "words.json"), JSON.stringify(words, null, 1));
console.log(`${sentences.length} phrases calées sur ${(end - start).toFixed(1)} s : ${join(outDir, "voix.mp3")}`);
sentences.forEach((s, i) => console.log(`  ${(bounds[2 * i] - start).toFixed(1)}–${(bounds[2 * i + 1] - start).toFixed(1)} s  ${s.slice(0, 60)}`));
