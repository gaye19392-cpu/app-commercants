// Produit les images provisoires de la démo à partir de outils/scene.html.
// Usage : node design/motion/site-scroll/outils/generer-images.mjs [nombre_images]
// Écrit deux séries : frames/ (paysage, ordinateur) et frames-mobile/ (vertical, téléphone).
// Il faut Playwright avec Chromium (npm i -D playwright && npx playwright install chromium).
import { createRequire } from 'node:module';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const ici = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const total = Number(process.argv[2] || 144);
const formats = [['frames', 1440, 810], ['frames-mobile', 720, 1280]];

const browser = await chromium.launch();
const page = await browser.newPage();

for (const [dossier, w, h] of formats) {
  const sortie = path.join(ici, '..', dossier);
  await rm(sortie, { recursive: true, force: true });
  await mkdir(sortie, { recursive: true });
  await page.goto(pathToFileURL(path.join(ici, 'scene.html')).href + `?w=${w}&h=${h}`);
  await page.evaluate(() => window.ready);

  for (let i = 0; i < total; i++) {
    const data = await page.evaluate(([i, total]) => {
      window.renderFrame(i / (total - 1), i);
      return document.getElementById('c').toDataURL('image/webp', 0.8);
    }, [i, total]);
    const nom = String(i + 1).padStart(4, '0') + '.webp';
    await writeFile(path.join(sortie, nom), Buffer.from(data.split(',')[1], 'base64'));
    if ((i + 1) % 48 === 0) console.log(`${dossier} ${i + 1}/${total}`);
  }
  console.log(`${total} images écrites dans ${sortie}`);
}

await browser.close();
