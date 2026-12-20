/**
 * Captures de la fiche App Store (iPhone 6,9 pouces, 1290x2796) à partir de captures brutes
 * 1170x2532 de l'application (mode démonstration, version web, 390x844 en x3) :
 *
 *   node design/brand/build-appstore.js <dossier-des-captures>
 *
 * Écrit store/app-store/screenshots/*.png.
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "store/app-store/screenshots");
const RAW = path.resolve(process.argv[2] ?? ".");
const font = (w) =>
  fs.readFileSync(path.join(ROOT, `mobile/node_modules/@expo-google-fonts/inter/${w}/Inter_${w}.ttf`)).toString("base64");
const FONTS = `
  @font-face { font-family: I; font-weight: 500; src: url(data:font/ttf;base64,${font("500Medium")}); }
  @font-face { font-family: I; font-weight: 800; src: url(data:font/ttf;base64,${font("800ExtraBold")}); }`;
const img = (file) => `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
const GREEN = "#1B7F4C";
const CREAM = "#FBF8F3";
const W = 1290;
const H = 2796;

const SCREENS = [
  ["home", "Votre bénéfice du jour, d'un coup d'œil", "Ventes et dépenses calculées pour vous"],
  ["sale", "Une vente notée en 2 touches", "Espèces, Wave, Orange Money ou crédit"],
  ["debts", "Sachez qui vous doit combien", "Les retards en premier"],
  ["reminders", "Relancez poliment par WhatsApp", "Le téléphone vous dit qui relancer"],
  ["stock", "Plus de rupture de stock", "Alertes et valeur de votre stock"],
  ["wolof", "En français et en wolof", "Faranse ak wolof"],
];

const page = (shot, title, subtitle) => `<!doctype html><html><head><style>${FONTS}
  html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;font-family:I}
  body{background:linear-gradient(${GREEN} 0 1050px, ${CREAM} 1050px)}
  h1{margin:0;padding:170px 100px 0;color:#fff;font-weight:800;font-size:100px;line-height:1.1;text-align:center;letter-spacing:-1.5px}
  p{margin:36px 100px 0;color:#DDF0E4;font-weight:500;font-size:52px;text-align:center}
  .phone{position:absolute;left:50%;top:660px;transform:translateX(-50%);width:940px;
    border:18px solid #1F2421;border-radius:96px;overflow:hidden;box-shadow:0 40px 100px rgba(0,0,0,.25);background:#fff}
  .phone img{display:block;width:100%}
</style></head><body>
  <h1>${title}</h1><p>${subtitle}</p>
  <div class="phone"><img src="${img(path.join(RAW, `${shot}.png`))}"></div>
</body></html>`;

(async () => {
  const browser = await chromium.launch();
  fs.mkdirSync(OUT, { recursive: true });
  for (const [i, [shot, title, subtitle]] of SCREENS.entries()) {
    const p = await browser.newPage({ viewport: { width: W, height: H } });
    await p.setContent(page(shot, title, subtitle));
    await p.evaluate(() => document.fonts.ready);
    const file = `${String(i + 1).padStart(2, "0")}-${shot}.png`;
    await p.screenshot({ path: path.join(OUT, file) });
    await p.close();
    console.log(file);
  }
  await browser.close();
})();
