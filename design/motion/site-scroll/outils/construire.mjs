// Construit un site à partir d'un style : node design/motion/site-scroll/outils/construire.mjs <nom-du-style>
// Lit styles/<nom>/style.json, découpe les vidéos en images avec ffmpeg et écrit le site prêt à mettre en ligne
// dans sites/<nom>/. Il faut ffmpeg (avec libwebp).
import { readFile, writeFile, mkdir, rm, cp, readdir, stat, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const racine = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const nom = process.argv[2];
if (!nom) {
  const styles = await readdir(path.join(racine, 'styles'));
  console.error(`Indiquez un style : node outils/construire.mjs <nom>\nStyles disponibles : ${styles.join(', ')}`);
  process.exit(1);
}

const dossierStyle = path.join(racine, 'styles', nom);
const sortie = path.join(racine, 'sites', nom);
const existe = p => access(p).then(() => true, () => false);
const stop = msg => { console.error(`\n✗ ${msg}`); process.exit(1); };

let S;
try { S = JSON.parse(await readFile(path.join(dossierStyle, 'style.json'), 'utf8')); }
catch (e) { stop(`styles/${nom}/style.json est illisible : ${e.message}`); }
if (!S.nom) stop('style.json : il manque "nom".');

const V = { imagesParSeconde: 24, largeurOrdinateur: 1440, largeurTelephone: 720, qualite: 78, ...S.video };
const videoOrdi = V.ordinateur && path.join(dossierStyle, V.ordinateur);
const videoTel = V.telephone && path.join(dossierStyle, V.telephone);
const aOrdi = videoOrdi && await existe(videoOrdi);
const aTel = videoTel && await existe(videoTel);
if (!aOrdi && !aTel) stop(`Aucune vidéo trouvée. Mettez votre vidéo dans styles/${nom}/video/ et indiquez son nom dans style.json ("video" › "ordinateur" ou "telephone").`);

await rm(sortie, { recursive: true, force: true });
await mkdir(sortie, { recursive: true });

function decouper(video, dossier, filtre) {
  const out = path.join(sortie, dossier);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-an', '-vf', `fps=${V.imagesParSeconde},${filtre}`,
    '-c:v', 'libwebp', '-quality', String(V.qualite), path.join(out, '%04d.webp')]);
}
async function compter(dossier) {
  const fichiers = (await readdir(path.join(sortie, dossier))).filter(f => f.endsWith('.webp'));
  let poids = 0;
  for (const f of fichiers) poids += (await stat(path.join(sortie, dossier, f))).size;
  return { dossier, nombre: fichiers.length, poids };
}

const images = {};
console.log(`Découpage des vidéos de « ${S.nom} »…`);
if (aOrdi) {
  await mkdir(path.join(sortie, 'frames'));
  decouper(videoOrdi, 'frames', `scale='min(${V.largeurOrdinateur},iw)':-2`);
  images.ordinateur = await compter('frames');
}
await mkdir(path.join(sortie, 'frames-mobile'));
if (aTel) decouper(videoTel, 'frames-mobile', `scale='min(${V.largeurTelephone},iw)':-2`);
else decouper(videoOrdi, 'frames-mobile', `crop='min(iw,ih*9/16)':ih,scale='min(${V.largeurTelephone},iw)':-2`);
images.telephone = await compter('frames-mobile');
if (!images.ordinateur) images.ordinateur = images.telephone;

// Polices Google Fonts
const P = { titres: { famille: 'Archivo', graisse: 900, largeur: 100 }, texte: { famille: 'Archivo', graisse: 400 }, ...S.polices };
const propre = f => String(f || '').replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'Archivo';
const familles = new Map();
const ajouter = (f, w, l = 100) => { f = propre(f); if (!familles.has(f)) familles.set(f, new Set()); familles.get(f).add(`${l},${w}`); };
ajouter(P.titres.famille, P.titres.graisse || 900, P.titres.largeur || 100);
ajouter(P.texte.famille, P.texte.graisse || 400);
ajouter(P.texte.famille, 600);
const policesUrl = 'https://fonts.googleapis.com/css2?' + [...familles].map(([f, set]) => {
  const t = [...set].map(s => s.split(',').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const large = t.some(([l]) => l !== 100);
  const axes = large ? `wdth,wght@${t.map(([l, w]) => `${l},${w}`).join(';')}` : `wght@${[...new Set(t.map(([, w]) => w))].join(';')}`;
  return `family=${f.replace(/ /g, '+')}:${axes}`;
}).join('&') + '&display=swap';

// Couleurs et typographie en variables CSS
const C = { fond: '#0b0b0d', texte: '#f1ece4', surVideo: '#ffffff', discret: '#a39d94', accent: '#e0262f', lueur: '#5ef2e0', ligne: '#2a2827', ...S.couleurs };
const couleur = (k, v) => /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl|oklch)a?\([0-9.,%\s/a-z-]+\))$/i.test(String(v)) ? v : stop(`Couleur « ${k} » invalide : ${v}`);
const variables = [
  ...Object.entries(C).map(([k, v]) => `--${k}:${couleur(k, v)}`),
  `--h-famille:'${propre(P.titres.famille)}'`, `--h-graisse:${Number(P.titres.graisse) || 900}`,
  `--h-largeur:${Number(P.titres.largeur) || 100}%`, `--h-casse:${P.titres.majuscules === false ? 'none' : 'uppercase'}`,
  `--t-famille:'${propre(P.texte.famille)}'`, `--t-graisse:${Number(P.texte.graisse) || 400}`,
].join(';');

// Logo
const chargement = { ...S.chargement };
if (chargement.logo) {
  const src = path.join(dossierStyle, chargement.logo);
  if (!(await existe(src))) stop(`Logo introuvable : styles/${nom}/${chargement.logo}`);
  const dest = 'logo' + path.extname(src);
  await cp(src, path.join(sortie, dest));
  chargement.logo = dest;
}

// Page finale
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const site = { ...S, chargement, images: { ordinateur: images.ordinateur, telephone: images.telephone } };
delete site.video;
const json = JSON.stringify(site).replace(/</g, '\\u003c');
const recherche = `${S.nom} : site vitrine en motion design. En faisant défiler la page, la caméra avance dans le lieu image par image, avec de grands titres qui apparaissent et s'effacent. ${S.description || ''}`.slice(0, 590);

let html = await readFile(path.join(racine, 'modele', 'index.html'), 'utf8');
html = html
  .replace('{{LANGUE}}', esc(S.langue || 'fr'))
  .replace('{{TITRE}}', esc(S.nom))
  .replace('{{RECHERCHE}}', esc(recherche))
  .replace('{{DESCRIPTION}}', esc(S.description || S.nom))
  .replace('{{POLICES_URL}}', esc(policesUrl))
  .replace('/*VARIABLES*/', variables)
  .replace('{{SITE}}', () => json);
await writeFile(path.join(sortie, 'index.html'), html);
await cp(path.join(racine, 'modele', 'vendor'), path.join(sortie, 'vendor'), { recursive: true });

// Résumé
const mo = n => (n / 1048576).toFixed(1) + ' Mo';
console.log(`\n✓ Site construit : design/motion/site-scroll/sites/${nom}/`);
for (const [k, v] of Object.entries(images)) if (k === 'telephone' || v !== images.telephone)
  console.log(`  ${k.padEnd(10)} ${v.nombre} images, ${mo(v.poids)}`);
for (const v of Object.values(images)) {
  if (v.nombre > 300) console.log(`  ⚠ ${v.dossier} : ${v.nombre} images, c'est beaucoup. Baissez "imagesParSeconde" ou raccourcissez la vidéo.`);
  if (v.poids > 8 * 1048576) console.log(`  ⚠ ${v.dossier} : ${mo(v.poids)}, le chargement sera long. Baissez "qualite" ou la largeur.`);
}
console.log(`\nPour le voir : cd design/motion/site-scroll/sites/${nom} && python3 -m http.server 8000, puis http://localhost:8000`);
