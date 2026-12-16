// Fabrique les vidéos provisoires du style « exemple » à partir de outils/scene.html.
// Usage : node design/motion/site-scroll/outils/generer-images.mjs
// Écrit styles/exemple/video/ordinateur.mp4 (16:9) et telephone.mp4 (9:16), 6 secondes à 24 images/s.
// Il faut ffmpeg et Playwright avec Chromium (npm i -D playwright && npx playwright install chromium).
import { createRequire } from 'node:module';
import { mkdir, writeFile, rm, mkdtemp } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ici = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(import.meta.url)('playwright');
const total = 144;
const formats = [['ordinateur', 1440, 810], ['telephone', 720, 1280]];
const sortie = path.join(ici, '..', 'styles', 'exemple', 'video');
await mkdir(sortie, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage();

for (const [nom, w, h] of formats) {
  const tmp = await mkdtemp(path.join(tmpdir(), 'scene-'));
  await page.goto(pathToFileURL(path.join(ici, 'scene.html')).href + `?w=${w}&h=${h}`);
  await page.evaluate(() => window.ready);
  for (let i = 0; i < total; i++) {
    const data = await page.evaluate(([i, total]) => {
      window.renderFrame(i / (total - 1), i);
      return document.getElementById('c').toDataURL('image/png');
    }, [i, total]);
    await writeFile(path.join(tmp, String(i + 1).padStart(4, '0') + '.png'), Buffer.from(data.split(',')[1], 'base64'));
  }
  const mp4 = path.join(sortie, `${nom}.mp4`);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '24', '-i', path.join(tmp, '%04d.png'),
    '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4]);
  await rm(tmp, { recursive: true, force: true });
  console.log(`Écrit : ${mp4}`);
}

await browser.close();
