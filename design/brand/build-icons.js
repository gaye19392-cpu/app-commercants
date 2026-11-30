/**
 * Icônes de l'application et visuels Google Play, dessinés en HTML puis photographiés avec
 * Chromium (Playwright) : « M » blanc en Inter ExtraBold sur le vert de la marque, trait orange.
 *
 *   node design/brand/build-icons.js
 *
 * Écrit mobile/assets/{icon,android-icon-*,splash-icon,favicon}.png et
 * store/google-play/icon-512.png. Couleurs : design/tokens.json.
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const FONT = path.join(ROOT, "mobile/node_modules/@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf");
const FONT_DATA = fs.readFileSync(FONT).toString("base64");
const GREEN = "#1B7F4C";
const ORANGE = "#E8870E";
const WHITE = "#FFFFFF";

/** Le logo : « M » et trait orange, dimensionnés par rapport à `s` (taille du carré utile). */
function mark(s, { color = WHITE, bar = ORANGE } = {}) {
  return `
    <div style="position:relative;width:${s}px;height:${s}px;display:flex;align-items:center;justify-content:center">
      <div style="font-family:InterX;font-size:${s * 0.78}px;line-height:1;color:${color};letter-spacing:-${s * 0.02}px;transform:translateY(-${s * 0.06}px)">M</div>
      <div style="position:absolute;left:${s * 0.2}px;right:${s * 0.2}px;bottom:${s * 0.13}px;height:${s * 0.085}px;border-radius:${s}px;background:${bar}"></div>
    </div>`;
}

function page(size, body, background = "transparent") {
  return `<!doctype html><html><head><style>
    @font-face { font-family: InterX; src: url("data:font/ttf;base64,${FONT_DATA}"); }
    html,body{margin:0;width:${size}px;height:${size}px;background:${background};overflow:hidden}
    body{display:flex;align-items:center;justify-content:center}
  </style></head><body>${body}</body></html>`;
}

const ICONS = [
  // Icône iOS / générale : carré plein, sans transparence.
  { file: "mobile/assets/icon.png", size: 1024, bg: GREEN, body: (s) => mark(s * 0.62), opaque: true },
  { file: "store/google-play/icon-512.png", size: 512, bg: GREEN, body: (s) => mark(s * 0.62), opaque: true },
  // Android adaptatif : le contenu reste dans la zone sûre (66 % du centre).
  { file: "mobile/assets/android-icon-foreground.png", size: 512, bg: "transparent", body: (s) => mark(s * 0.46) },
  { file: "mobile/assets/android-icon-background.png", size: 512, bg: GREEN, body: () => "", opaque: true },
  { file: "mobile/assets/android-icon-monochrome.png", size: 432, bg: "transparent", body: (s) => mark(s * 0.46, { bar: WHITE }) },
  // Écran de démarrage (fond crème défini dans app.config.ts) : pastille verte arrondie.
  {
    file: "mobile/assets/splash-icon.png",
    size: 1024,
    bg: "transparent",
    body: (s) => `<div style="width:${s * 0.8}px;height:${s * 0.8}px;border-radius:${s * 0.2}px;background:${GREEN};display:flex;align-items:center;justify-content:center">${mark(s * 0.5)}</div>`,
  },
  { file: "mobile/assets/favicon.png", size: 48, bg: GREEN, body: (s) => mark(s * 0.7), opaque: true },
];

(async () => {
  const browser = await chromium.launch();
  for (const icon of ICONS) {
    const p = await browser.newPage({ viewport: { width: icon.size, height: icon.size }, deviceScaleFactor: 1 });
    await p.setContent(page(icon.size, icon.body(icon.size), icon.bg));
    await p.evaluate(() => document.fonts.ready);
    const out = path.join(ROOT, icon.file);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    await p.screenshot({ path: out, omitBackground: !icon.opaque });
    await p.close();
    console.log(icon.file);
  }
  await browser.close();
})();
