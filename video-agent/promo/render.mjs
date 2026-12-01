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
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:I;font-weight:800;background:#06190F}
#world{position:absolute;inset:0;transform-origin:50% 45%}
#bg{position:absolute;inset:-400px;background:#FBF8F3}
body.dark #bg{background:radial-gradient(ellipse at 35% 25%,#1F6B45 0%,#0C3A24 38%,#06190F 75%)}
.glow{position:absolute;border-radius:50%;filter:blur(130px)}
#glow1{width:900px;height:900px;left:100px;top:300px;background:rgba(27,127,76,.16)}
#glow2{width:800px;height:800px;left:900px;top:1500px;background:rgba(232,135,14,.16)}
body.dark #glow1{background:rgba(70,200,130,.28)}
body.dark #glow2{background:rgba(232,135,14,.14)}
#swirl{position:absolute;left:0;top:0;width:1880px;height:2720px;transform-origin:50% 50%}
#swirl ellipse{fill:none;stroke:rgba(255,255,255,.08);stroke-width:2.5}
.hook{position:absolute;left:70px;right:70px;top:560px;color:#fff;font-size:100px;line-height:1.12;letter-spacing:-2px;text-align:center}
.hook span{display:inline-block}
#tags{position:absolute;left:50%;top:1230px;transform:translateX(-50%);display:flex;gap:22px;white-space:nowrap}
#tags span{position:relative;display:inline-block;padding:18px 34px;border-radius:999px;background:rgba(255,255,255,.1);border:2px solid rgba(255,255,255,.22);color:#fff;font-weight:600;font-size:42px}
#tags span i{position:absolute;left:8%;top:50%;height:6px;margin-top:-3px;border-radius:6px;background:#E8870E;max-width:84%}
.logo{position:absolute;left:50%;top:46%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:44px;white-space:nowrap}
.mark{position:relative;display:flex;align-items:center;justify-content:center;background:linear-gradient(160deg,#23955B,#1B7F4C 55%,#146B3F);box-shadow:0 40px 90px rgba(0,0,0,.4),inset 0 2px 0 rgba(255,255,255,.25)}
.mark .m{color:#fff;font-weight:800;line-height:1;margin-top:-8%}
.mark .bar{position:absolute;left:50%;transform:translateX(-50%);border-radius:99px;background:#E8870E}
.word{color:#fff;font-size:96px;letter-spacing:-2px}
.word span{display:inline-block}
#end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;padding-bottom:220px}
#end .logo{position:relative;left:auto;top:auto;transform:none}
#endSub{margin:34px 0 0;font-weight:600;font-size:56px;color:#DDF0E4}
#endSub span{display:inline-block}
#endLine{height:7px;border-radius:7px;background:#E8870E;margin:18px auto 60px;box-shadow:0 0 20px rgba(232,135,14,.6)}
#play{display:flex;gap:24px;align-items:center;padding:26px 52px 26px 40px;border-radius:30px;color:#fff;font-size:52px;line-height:1}
#play small{display:block;font-weight:600;font-size:28px;opacity:.85;margin-bottom:6px}
.glass{background:rgba(255,255,255,.74);border:2px solid rgba(255,255,255,.95);backdrop-filter:blur(26px);box-shadow:0 34px 90px rgba(20,40,30,.22),inset 0 1px 0 rgba(255,255,255,.9);border-radius:44px;color:#1F2421}
.glass.dark{background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.24);color:#fff;box-shadow:0 34px 90px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.25)}
.card{position:absolute;left:0;top:0;width:820px;padding:46px 56px;display:flex;gap:30px;align-items:center;z-index:16}
.card small{display:block;font-weight:600;font-size:40px;opacity:.75;margin-bottom:6px}
.card b{display:block;font-size:150px;letter-spacing:-5px;line-height:1.02;color:#1B7F4C}
.card.dark b{color:#fff}
.card.warn{border-color:rgba(232,135,14,.75);box-shadow:0 0 70px rgba(232,135,14,.35),0 34px 90px rgba(0,0,0,.45)}
.card.warn b{font-size:66px;letter-spacing:-1px;line-height:1.15}
.card .ico{font-size:100px;color:#E8870E}
#phone{position:absolute;left:0;top:0;width:600px;height:${Math.round(640 * 568 / 360) + 32}px;border:16px solid #1F2421;border-radius:76px;overflow:hidden;background:#fff;box-shadow:0 50px 110px rgba(0,0,0,.35);transform-origin:0 0}
#screen{position:absolute;inset:0;overflow:hidden}
#screen img{position:absolute;left:0;top:0;width:100%;height:100%}
#screen img.tall{height:auto}
#finger{position:absolute;left:0;top:0;width:88px;height:88px;border-radius:50%;background:rgba(255,255,255,.55);border:5px solid rgba(31,36,33,.55);box-shadow:0 10px 30px rgba(0,0,0,.35);z-index:15}
#ripple{position:absolute;left:0;top:0;width:140px;height:140px;border-radius:50%;border:8px solid #E8870E;z-index:14}
#plus{position:absolute;left:0;top:0;width:300px;text-align:center;padding:20px 0;border-radius:999px;background:#E8870E;color:#fff;font-size:56px;box-shadow:0 18px 50px rgba(232,135,14,.5);z-index:17}
#wa{position:absolute;left:0;top:0;width:620px;padding:30px 36px;border-radius:36px 36px 8px 36px;background:rgba(220,248,198,.94);font-weight:600;font-size:38px;line-height:1.3;z-index:17}
#wa .wah{color:#128C7E;font-weight:800;font-size:30px;margin-bottom:8px}
#pin{position:absolute;left:50%;margin-left:-260px;top:1080px;width:520px;display:flex;gap:16px;align-items:center;justify-content:center;padding:24px 30px;border-radius:999px;background:#E8870E;color:#fff;font-size:44px;box-shadow:0 18px 50px rgba(0,0,0,.2);z-index:17}
#toggles{position:absolute;left:50%;top:860px;width:860px;padding:26px 44px}
#toggles .row{display:flex;align-items:center;gap:26px;padding:26px 0;border-bottom:2px solid rgba(255,255,255,.1)}
#toggles .row:last-child{border-bottom:none}
#toggles .n{width:58px;height:58px;border-radius:16px;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-weight:600;font-size:30px}
#toggles .lbl{flex:1;font-size:58px;letter-spacing:-1px}
#toggles .sw{position:relative;width:124px;height:72px;border-radius:99px}
#toggles .sw i{position:absolute;left:10px;top:10px;width:52px;height:52px;border-radius:50%;background:#fff;box-shadow:0 4px 12px rgba(0,0,0,.3)}
#langs{position:absolute;left:50%;top:1140px;display:flex;gap:24px;z-index:17}
#langs span{padding:22px 44px;border-radius:999px;background:#1B7F4C;color:#fff;font-size:50px;box-shadow:0 18px 50px rgba(0,0,0,.2)}
#langs span+span{background:#E8870E}
#title{position:absolute;left:50%;top:120px;white-space:nowrap;padding:18px 42px;border-radius:999px;background:#1B7F4C;color:#fff;font-size:54px;letter-spacing:-1px;box-shadow:0 16px 40px rgba(27,127,76,.35);z-index:20}
body.dark #title{background:rgba(255,255,255,.12);border:2px solid rgba(255,255,255,.25);box-shadow:0 16px 40px rgba(0,0,0,.35);backdrop-filter:blur(20px)}
#streaks{position:absolute;inset:-200px;pointer-events:none;z-index:40;background:repeating-linear-gradient(180deg,transparent 0 40px,rgba(255,255,255,.28) 40px 43px,transparent 43px 97px,rgba(200,255,220,.18) 97px 99px,transparent 99px 150px);filter:blur(1.5px)}
#cap{position:absolute;left:40px;right:40px;top:1480px;display:flex;justify-content:center;font-size:62px;line-height:1.25;letter-spacing:-1px;z-index:50}
#cap>div{padding:16px 26px;border-radius:32px;background:rgba(255,255,255,.82);backdrop-filter:blur(20px);color:#1F2421;box-shadow:0 12px 40px rgba(0,0,0,.12);text-align:center}
body.dark #cap>div{background:none;box-shadow:none;backdrop-filter:none;color:#fff}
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
const SFX_LIST = await page.evaluate(() => window.sfx());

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

// 2. Sons : la scène donne la liste (souffle sur chaque raccord, « pop » sur chaque carte…).
const hits = SFX_LIST.filter(([name, t]) => t > 0 && existsSync(join(SFX, `${name}.mp3`)));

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
