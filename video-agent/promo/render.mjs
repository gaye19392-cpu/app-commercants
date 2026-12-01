/**
 * Rend la vidéo promo Mon Commerce (1080x1920, 30 i/s) : animation HTML (scene.js) filmée image
 * par image avec Chromium, voix off ElevenLabs, musique d'ambiance et quelques sons, -14 LUFS.
 *
 *   node video-agent/promo/render.mjs <captures-brutes> <musique.mp3> [--lang fr|wo] [--preview t1,t2,…]
 *
 * Entrées (langs.mjs) : video-agent/takes/<take>/voix.mp3, et voix-timings.json (voix ElevenLabs,
 * voix-elevenlabs.mjs) ou words.json (voix enregistrée, align.mjs) ; captures 1080x1920 de
 * l'application (01-accueil.png, 02-vente.png…, wo-01-accueil.png… pour le wolof).
 * Sortie : video-agent/edits/<out>/<out>.mp4 (+ .srt).
 */
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

import { LANGS } from "./langs.mjs";
import { words } from "./words.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const langArg = process.argv.indexOf("--lang");
const LANG = LANGS[langArg > 0 ? process.argv[langArg + 1] : "fr"];
const TAKE = join(ROOT, "video-agent/takes", LANG.take);
const OUT = join(ROOT, "video-agent/edits", LANG.out);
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
  ...Object.fromEntries(Object.entries(LANG.screens).map(([k, f]) => [k, b64(join(rawDir, `${f}.png`), "image/png")])),
};
const BOXES = JSON.parse(readFileSync(join(rawDir, LANG.boxes), "utf8"));
const WORDS = existsSync(join(TAKE, "words.json"))
  ? JSON.parse(readFileSync(join(TAKE, "words.json"), "utf8"))
  : words(join(TAKE, "voix-timings.json"));
// Fin : 1,6 s après le dernier mot (le temps de lire l'écran final).
const END = +(WORDS.at(-1).e + 1.6).toFixed(2);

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
#title{position:absolute;left:50%;top:110px;white-space:nowrap;padding:18px 40px;border-radius:999px;background:#1B7F4C;color:#fff;font-size:54px;letter-spacing:-1px;box-shadow:0 16px 40px rgba(27,127,76,.35);z-index:20}
#phone{position:absolute;left:0;top:0;width:600px;height:${Math.round(640 * 568 / 360) + 32}px;border:16px solid #1F2421;border-radius:76px;overflow:hidden;background:#fff;box-shadow:0 40px 90px rgba(0,0,0,.22);transform-origin:0 0}
#screen{position:absolute;inset:0;overflow:hidden}
#screen img{position:absolute;left:0;top:0;width:100%;height:100%}
#screen img.tall{height:auto}
#finger{position:absolute;left:0;top:0;width:88px;height:88px;border-radius:50%;background:rgba(255,255,255,.55);border:5px solid rgba(31,36,33,.55);box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:15}
#ripple{position:absolute;left:0;top:0;width:140px;height:140px;border-radius:50%;border:8px solid #E8870E;z-index:14}
#ring{position:absolute;left:0;top:0;border:8px solid #E8870E;border-radius:36px;box-shadow:0 0 40px rgba(232,135,14,.6);z-index:12}
#plus{position:absolute;left:0;top:0;width:300px;text-align:center;padding:20px 0;border-radius:999px;background:#E8870E;color:#fff;font-size:56px;box-shadow:0 18px 50px rgba(232,135,14,.5);z-index:13}
#wa{position:absolute;right:40px;top:760px;width:640px;padding:30px 36px;border-radius:36px 36px 8px 36px;background:#DCF8C6;color:#1F2421;font-weight:600;font-size:38px;line-height:1.3;box-shadow:0 20px 60px rgba(0,0,0,.2)}
#wa .wah{color:#128C7E;font-weight:800;font-size:30px;margin-bottom:8px}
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
#cap{position:absolute;left:40px;right:40px;top:1470px;display:flex;justify-content:center;font-size:62px;line-height:1.25;letter-spacing:-1px;z-index:30}
#cap>div{padding:16px 26px;border-radius:32px;background:rgba(251,248,243,.95);color:#1F2421;box-shadow:0 12px 40px rgba(0,0,0,.12);text-align:center}
#cap.green>div{background:none;box-shadow:none;color:#fff}
#cap span{display:inline-block;padding:2px 10px;border-radius:16px}
#cap span.on{background:#E8870E;color:#fff;transform:scale(1.08)}
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>
<script>const WORDS=${JSON.stringify(WORDS)};const IMG=${JSON.stringify(IMG)};const LANG=${JSON.stringify(LANG)};const BOXES=${JSON.stringify(BOXES)};const END=${END};</script>
<script>${readFileSync(join(HERE, "scene.js"), "utf8")}</script></body></html>`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on("pageerror", (e) => console.error("Erreur dans la page :", e.message));
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
const cues = Object.fromEntries(await Promise.all(Object.keys(LANG.cues).map(async (k) => [k, await page.evaluate((n) => window.cue(n), k)])));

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
const hits = [
  ["zhhh", cues.logo - 0.2, -16],
  ...[0, 1, 2, 3].map((i) => ["pop-back", cues[`chip${i}`] - 0.05, -20]),
  ["pop-back", cues.counter - 0.1, -18],
  ["pop-back", cues.wa - 0.1, -18],
  ["pop-back", cues.alert, -20],
  ["pop-back", cues.off - 0.1, -20],
  ["zhhh", cues.end - 0.15, -16],
  ["pop-back", cues.play - 0.1, -16],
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
const final = join(OUT, `${LANG.out}.mp4`);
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
writeFileSync(join(OUT, `${LANG.out}.srt`), lines.map((l, i) => `${i + 1}\n${srtTime(l[0].s)} --> ${srtTime(l.at(-1).e + 0.2)}\n${l.map((w) => w.w).join(" ")}\n`).join("\n"));
console.log(`Vidéo : ${final}`);
