/**
 * Rend la vidéo promo Mon Commerce (1080x1920, 30 i/s) : animation HTML (scene.js) filmée image
 * par image avec Chromium, voix off ElevenLabs, musique d'ambiance et quelques sons, -14 LUFS.
 *
 *   node video-agent/promo/render.mjs <captures-brutes> <musique.mp3> [--preview t1,t2,…]
 *
 * Entrées : video-agent/takes/promo-mon-commerce/voix.mp3 et voix-timings.json (voix-elevenlabs.mjs),
 * captures 1080x1920 de l'application (01-accueil.png, 02-vente.png… comme pour la fiche Google Play).
 * Sortie : video-agent/edits/promo-mon-commerce/promo-mon-commerce.mp4 (+ .srt).
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

import { words } from "./words.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const TAKE = join(ROOT, "video-agent/takes/promo-mon-commerce");
const OUT = join(ROOT, "video-agent/edits/promo-mon-commerce");
const SFX = join(ROOT, ".claude/skills/short-editing/assets/sfx");
const [rawDir, musicFile] = process.argv.slice(2);
const previewArg = process.argv.indexOf("--preview");
const preview = previewArg > 0 ? process.argv[previewArg + 1].split(",").map(Number) : null;
const FPS = 30;
const W = 1080;
const H = 1920;

const b64 = (file, type) => `data:${type};base64,${readFileSync(file).toString("base64")}`;
const font = (w) => b64(join(ROOT, `mobile/node_modules/@expo-google-fonts/inter/${w}/Inter_${w}.ttf`), "font/ttf");
const IMG = {
  icon: b64(join(ROOT, "store/google-play/icon-512.png"), "image/png"),
  accueil: b64(join(rawDir, "01-accueil.png"), "image/png"),
  vente: b64(join(rawDir, "02-vente.png"), "image/png"),
  dettes: b64(join(rawDir, "03-dettes.png"), "image/png"),
  stock: b64(join(rawDir, "04-stock.png"), "image/png"),
  marketplace: b64(join(rawDir, "07-marketplace.png"), "image/png"),
  wolof: b64(join(rawDir, "10-wolof.png"), "image/png"),
};
const WORDS = words(join(TAKE, "voix-timings.json"));

const CSS = `
@font-face{font-family:I;font-weight:600;src:url(${font("600SemiBold")})}
@font-face{font-family:I;font-weight:800;src:url(${font("800ExtraBold")})}
*{box-sizing:border-box}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:I;font-weight:800}
#bg{position:absolute;inset:0}
.blob{position:absolute;border-radius:50%;filter:blur(60px)}
#blob1{width:700px;height:700px;left:-200px;top:-150px}
#blob2{width:600px;height:600px;right:-220px;bottom:200px}
#hook{position:absolute;left:70px;right:70px;top:520px;color:#fff;font-size:104px;line-height:1.12;letter-spacing:-2px;text-align:center}
#hook span{display:inline-block}
#logo{position:absolute;left:50%;top:44%;white-space:nowrap;display:flex;flex-direction:column;align-items:center;gap:34px;color:#fff;font-size:92px;letter-spacing:-2px}
#logo img{width:260px;border-radius:64px;box-shadow:0 30px 80px rgba(0,0,0,.25)}
#title{position:absolute;left:50%;top:150px;white-space:nowrap;color:#1B7F4C;font-size:70px;letter-spacing:-1.5px}
#phone{position:absolute;left:50%;top:290px;width:600px;height:1067px;border:16px solid #1F2421;border-radius:76px;overflow:hidden;background:#fff;box-shadow:0 40px 90px rgba(0,0,0,.22)}
#phone img{position:absolute;inset:0;width:100%;height:100%}
.chip{position:absolute;padding:22px 36px;border-radius:999px;background:#fff;color:#1B7F4C;font-size:44px;box-shadow:0 14px 40px rgba(0,0,0,.18);border:4px solid #1B7F4C}
#chip0{left:40px;top:560px}#chip1{right:40px;top:700px}#chip2{left:30px;top:860px;background:#E8870E;color:#fff;border-color:#E8870E}#chip3{right:40px;top:1010px}
#counter{position:absolute;left:50%;top:640px;padding:36px 56px;border-radius:44px;background:#1B7F4C;color:#fff;text-align:center;box-shadow:0 30px 80px rgba(27,127,76,.45);white-space:nowrap}
#counter small{display:block;font-weight:600;font-size:36px;opacity:.9}
#counter b{display:block;font-size:150px;letter-spacing:-4px;line-height:1.05}
#wa{position:absolute;right:40px;top:760px;width:640px;padding:30px 36px;border-radius:36px 36px 8px 36px;background:#DCF8C6;color:#1F2421;font-weight:600;font-size:38px;line-height:1.3;box-shadow:0 20px 60px rgba(0,0,0,.2)}
#wa .wah{color:#128C7E;font-weight:800;font-size:30px;margin-bottom:8px}
#alert{position:absolute;left:60px;top:560px;padding:24px 40px;border-radius:999px;background:#E8870E;color:#fff;font-size:46px;box-shadow:0 18px 50px rgba(232,135,14,.5)}
#pin{position:absolute;left:50%;margin-left:-260px;top:1060px;width:520px;display:flex;gap:16px;align-items:center;justify-content:center;padding:24px 30px;border-radius:999px;background:#E8870E;color:#fff;font-size:44px;box-shadow:0 18px 50px rgba(0,0,0,.2)}
#offline{position:absolute;left:50%;margin-left:-400px;top:620px;width:800px;display:flex;gap:22px;align-items:center;justify-content:center;padding:34px;border-radius:40px;background:#1F2421;color:#fff;font-size:50px;box-shadow:0 30px 80px rgba(0,0,0,.35)}
#langs{position:absolute;left:50%;top:1110px;display:flex;gap:24px}
#langs span{padding:22px 44px;border-radius:999px;background:#1B7F4C;color:#fff;font-size:50px;box-shadow:0 18px 50px rgba(0,0,0,.2)}
#langs span+span{background:#E8870E}
#end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#fff;padding-bottom:180px}
#end img{width:300px;border-radius:72px;box-shadow:0 30px 90px rgba(0,0,0,.3);margin-bottom:40px}
#end h1{margin:0;font-size:116px;letter-spacing:-3px}
#end p{margin:0 0 60px;font-weight:600;font-size:54px;color:#DDF0E4}
#play{display:flex;gap:24px;align-items:center;padding:26px 52px 26px 40px;border-radius:30px;background:#1F2421;color:#fff;font-size:52px;line-height:1}
#play small{display:block;font-weight:600;font-size:28px;opacity:.85;margin-bottom:6px}
#cap{position:absolute;left:60px;right:60px;top:1450px;text-align:center;font-size:66px;line-height:1.25;letter-spacing:-1px}
#cap span{display:inline-block;padding:2px 10px;border-radius:16px}
#cap span.on{background:#E8870E;color:#fff;transform:scale(1.08)}
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<script>const WORDS=${JSON.stringify(WORDS)};const IMG=${JSON.stringify(IMG)};</script>
<script>${readFileSync(join(HERE, "scene.js"), "utf8")}</script></body></html>`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on("pageerror", (e) => console.error("Erreur dans la page :", e.message));
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const END = await page.evaluate(() => window.END);

if (preview) {
  for (const t of preview) {
    await page.evaluate((x) => window.render(x), t);
    await page.screenshot({ path: join(OUT, `apercu-${t.toFixed(1)}.png`) });
  }
  await browser.close();
  console.log(`Aperçus : ${OUT}`);
  process.exit(0);
}

// 1. Images → vidéo muette.
const silent = join(OUT, "video-muette.mp4");
const ff = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "pipe:0",
  "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS), silent], { stdio: ["pipe", "inherit", "inherit"] });
const frames = Math.ceil(END * FPS);
for (let f = 0; f < frames; f++) {
  await page.evaluate((x) => window.render(x), f / FPS);
  const jpg = await page.screenshot({ type: "jpeg", quality: 92 });
  if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once("drain", r));
  if (f % 150 === 0) console.log(`image ${f}/${frames}`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await browser.close();

// 2. Sons : un « pop » sur chaque élément qui apparaît, un souffle sur le logo et la fin.
const at = (word, n = 1) => {
  let k = 0;
  const norm = (x) => x.toLowerCase().replace(/[^\p{L}'-]/gu, "");
  return WORDS.find((w) => norm(w.w) === norm(word) && ++k === n).s;
};
const hits = [
  ["zhhh", at("Avec") - 0.35, -16],
  ...["espèces", "Wave", "Orange", "crédit"].map((w) => ["pop-back", at(w) - 0.05, -20]),
  ["pop-back", at("bénéfice") - 0.1, -18],
  ["pop-back", at("rappel") - 0.1, -18],
  ["pop-back", at("prévient"), -20],
  ["pop-back", at("internet") - 0.1, -20],
  ["zhhh", at("Mon", 2) - 0.45, -16],
  ["pop-back", at("Bientôt") - 0.1, -16],
].filter(([name]) => existsSync(join(SFX, `${name}.mp3`)));

const inputs = ["-i", silent, "-i", join(TAKE, "voix.mp3"), "-stream_loop", "-1", "-i", musicFile];
hits.forEach(([name]) => inputs.push("-i", join(SFX, `${name}.mp3`)));
const sfxChains = hits.map(([, t, db], i) => `[${i + 3}:a]adelay=${Math.round(t * 1000)}|${Math.round(t * 1000)},volume=${db}dB[s${i}]`);
const filter = [
  "[1:a]aformat=channel_layouts=stereo,volume=1.0,asplit=2[voice][key]",
  // Musique sous la voix : -22 dB, et elle baisse encore quand la voix parle.
  `[2:a]atrim=0:${END},volume=-22dB,afade=t=in:d=0.6,afade=t=out:st=${(END - 1.2).toFixed(2)}:d=1.2[bed]`,
  "[bed][key]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[ducked]",
  ...sfxChains,
  `[voice][ducked]${hits.map((_, i) => `[s${i}]`).join("")}amix=inputs=${2 + hits.length}:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=11[a]`,
].join(";");
const final = join(OUT, "promo-mon-commerce.mp4");
execFileSync("ffmpeg", ["-v", "error", "-y", ...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[a]",
  "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", END.toFixed(2), "-movflags", "+faststart", final], { stdio: "inherit" });

// 3. Sous-titres .srt (pour TikTok / YouTube s'ils ne lisent pas ceux de l'image).
const srtTime = (s) => new Date(s * 1000).toISOString().slice(11, 23).replace(".", ",");
const lines = [];
let line = [];
for (const w of WORDS) {
  line.push(w);
  if (line.length >= 6 || w.eol || /[.?]$/.test(w.w)) {
    lines.push(line);
    line = [];
  }
}
if (line.length) lines.push(line);
writeFileSync(join(OUT, "promo-mon-commerce.srt"), lines.map((l, i) => `${i + 1}\n${srtTime(l[0].s)} --> ${srtTime(l.at(-1).e + 0.2)}\n${l.map((w) => w.w).join(" ")}\n`).join("\n"));
console.log(`Vidéo : ${final}`);
