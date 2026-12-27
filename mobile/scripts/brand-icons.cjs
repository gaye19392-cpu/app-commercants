/**
 * Génère les icônes de l'application à partir du logo vectoriel (assets/brand/mark.svg).
 * Lancer depuis mobile/ : node scripts/brand-icons.cjs
 * (le logo dans l'application est dessiné par src/components/Brand.tsx, avec les mêmes tracés).
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const root = path.join(__dirname, "..");
const mark = fs.readFileSync(path.join(root, "assets/brand/mark.svg"), "utf8");
const white = mark
  .replace(/fill="url\(#\w+\)"/g, 'fill="#FFFFFF"')
  .replace(/fill="#[0-9A-Fa-f]{6}"/g, 'fill="#FFFFFF"')
  .replace(/stroke="#[0-9A-Fa-f]{6}"/g, 'stroke="#FFFFFF"');
const GREEN_BG = "radial-gradient(circle at 30% 20%, #23A563 0%, #1B7F4C 45%, #0B4D2E 100%)";

/** [fichier, taille, fond (null = transparent), largeur du logo en %, coins arrondis en %, logo blanc] */
const OUT = [
  ["assets/icon.png", 1024, GREEN_BG, 74, 0, false],
  // Icône de la fiche Google Play (512 x 512, carré plein : Google arrondit lui-même).
  ["../store/google-play/icon-512.png", 512, GREEN_BG, 74, 0, false],
  ["assets/android-icon-foreground.png", 512, null, 54, 0, false],
  ["assets/android-icon-background.png", 512, GREEN_BG, 0, 0, false],
  ["assets/android-icon-monochrome.png", 432, null, 54, 0, true],
  ["assets/splash-icon.png", 1024, GREEN_BG, 70, 22, false],
  ["assets/favicon.png", 48, GREEN_BG, 84, 0, false],
];

(async () => {
  const browser = await chromium.launch();
  for (const [file, size, bg, pct, radius, mono] of OUT) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    const svg = (mono ? white : mark).replace("<svg ", `<svg style="width:${pct}%;margin-left:-3%" `);
    await page.setContent(
      `<html><body style="margin:0;background:transparent">
        <div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;
          background:${bg ?? "transparent"};border-radius:${radius}%;overflow:hidden">${pct ? svg : ""}</div>
      </body></html>`,
    );
    await page.screenshot({ path: path.join(root, file), omitBackground: !bg || radius > 0 });
    await page.close();
    console.log("ok", file);
  }
  await browser.close();
})();
