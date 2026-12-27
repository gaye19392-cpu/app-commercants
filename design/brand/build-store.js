/**
 * Visuels de la fiche Google Play à partir de captures brutes 1170x2532 de l'application
 * (mode démonstration, version web, 390x844 en x3 ; les mêmes que build-appstore.js) :
 *
 *   node design/brand/build-store.js <dossier-des-captures>
 *
 * Écrit store/google-play/screenshots/*.png (1080x1920, titre + capture) et
 * store/google-play/feature-graphic.png (1024x500).
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const OUT = path.join(ROOT, "store/google-play");
const RAW = path.resolve(process.argv[2] ?? ".");
const font = (w) =>
  fs.readFileSync(path.join(ROOT, `mobile/node_modules/@expo-google-fonts/inter/${w}/Inter_${w}.ttf`)).toString("base64");
const FONTS = `
  @font-face { font-family: I; font-weight: 500; src: url(data:font/ttf;base64,${font("500Medium")}); }
  @font-face { font-family: I; font-weight: 800; src: url(data:font/ttf;base64,${font("800ExtraBold")}); }`;
const img = (file) => `data:image/png;base64,${fs.readFileSync(file).toString("base64")}`;
const GREEN = "#1B7F4C";
const CREAM = "#FBF8F3";
const ORANGE = "#E8870E";

const SCREENS = [
  ["home", "Votre bénéfice du jour, d'un coup d'œil", "Ventes et dépenses calculées pour vous"],
  ["sale", "Une vente notée en 2 touches", "Espèces, Wave, Orange Money ou crédit"],
  ["debts", "Sachez qui vous doit combien", "Les retards en premier"],
  ["reminders", "Relancez poliment par WhatsApp", "Le téléphone vous dit qui relancer"],
  ["stock", "Plus de rupture de stock", "Alertes et valeur de votre stock"],
  ["wolof", "En français et en wolof", "Faranse ak wolof"],
];

function screenshotPage(shot, title, subtitle) {
  return `<!doctype html><html><head><style>${FONTS}
    html,body{margin:0;width:1080px;height:1920px;overflow:hidden;font-family:I}
    body{background:linear-gradient(${GREEN} 0 700px, ${CREAM} 700px)}
    h1{margin:0;padding:90px 80px 0;color:#fff;font-weight:800;font-size:70px;line-height:1.1;text-align:center;letter-spacing:-1px}
    p{margin:22px 80px 0;color:#DDF0E4;font-weight:500;font-size:38px;text-align:center}
    .phone{position:absolute;left:50%;top:450px;transform:translateX(-50%);width:640px;
      border:12px solid #1F2421;border-radius:64px;overflow:hidden;box-shadow:0 30px 80px rgba(0,0,0,.25);background:#fff}
    .phone img{display:block;width:100%}
  </style></head><body>
    <h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ""}
    <div class="phone"><img src="${img(path.join(RAW, `${shot}.png`))}"></div>
  </body></html>`;
}

function featurePage() {
  return `<!doctype html><html><head><style>${FONTS}
    html,body{margin:0;width:1024px;height:500px;overflow:hidden;font-family:I;background:${GREEN};position:relative}
    .logo{position:absolute;left:72px;top:92px;width:112px;height:112px;border-radius:28px;background:#fff}
    .logo img{width:100%;border-radius:28px}
    h1{position:absolute;left:72px;top:226px;margin:0;color:#fff;font-weight:800;font-size:64px;letter-spacing:-1px}
    p{position:absolute;left:72px;top:316px;width:520px;margin:0;color:#DDF0E4;font-weight:500;font-size:28px;line-height:1.35}
    .bar{position:absolute;left:72px;top:412px;width:84px;height:10px;border-radius:10px;background:${ORANGE}}
    .phone{position:absolute;right:70px;top:50px;width:300px;border:8px solid #1F2421;border-radius:36px;overflow:hidden;
      box-shadow:0 20px 50px rgba(0,0,0,.3);background:#fff}
    .phone img{display:block;width:100%}
  </style></head><body>
    <div class="logo"><img src="${img(path.join(OUT, "icon-512.png"))}"></div>
    <h1>Mon Commerce</h1>
    <p>Ventes, dettes et stock de votre boutique, même sans internet.</p>
    <div class="bar"></div>
    <div class="phone"><img src="${img(path.join(RAW, "home.png"))}"></div>
  </body></html>`;
}

(async () => {
  const browser = await chromium.launch();
  fs.mkdirSync(path.join(OUT, "screenshots"), { recursive: true });
  for (const [i, [shot, title, subtitle]] of SCREENS.entries()) {
    const p = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
    await p.setContent(screenshotPage(shot, title, subtitle));
    await p.evaluate(() => document.fonts.ready);
    const file = `screenshots/${String(i + 1).padStart(2, "0")}-${shot}.png`;
    await p.screenshot({ path: path.join(OUT, file) });
    await p.close();
    console.log(file);
  }
  const p = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  await p.setContent(featurePage());
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(OUT, "feature-graphic.png") });
  console.log("feature-graphic.png");
  await browser.close();
})();
