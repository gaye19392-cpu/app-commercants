/**
 * Génère les fichiers de motion design de la marque à partir de design/tokens.json :
 *  - design/motion/after-effects/scripts/MonCommerce_Projet.jsx : script After Effects qui
 *    crée le projet (dossiers, couleurs, compositions de marque prêtes à animer) ;
 *  - design/motion/brand/MonCommerce.ase : nuancier Adobe (After Effects, Illustrator,
 *    Photoshop, Premiere) ;
 *  - design/motion/brand/motion-tokens.json : durées et courbes pour les motion designers.
 * Usage : npm run motion (lance aussi npm run lottie)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { tokens } from "../src/theme/tokens";

const ROOT = resolve(import.meta.dirname, "../../design/motion");
const { color, motion } = tokens;

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map((v) => Math.round(v * 1000) / 1000);
};

const PALETTE: [string, string][] = [
  ["Vert principal", color.light.primary],
  ["Vert doux", color.light.primarySoft],
  ["Orange accent", color.light.accent],
  ["Orange doux", color.light.accentSoft],
  ["Fond papier", color.light.background],
  ["Surface", color.light.surface],
  ["Texte", color.light.text],
  ["Texte secondaire", color.light.textSecondary],
  ["Danger", color.light.danger],
  ["Fond sombre", color.dark.background],
];

// ---------------------------------------------------------------- Nuancier .ase

function ase(colors: [string, string][]): Buffer {
  const blocks = colors.map(([name, hex]) => {
    const title = Buffer.from(`${name}\0`, "utf16le").swap16();
    const body = Buffer.alloc(2 + title.length + 4 + 12 + 2);
    let o = body.writeUInt16BE(name.length + 1, 0);
    o += title.copy(body, o);
    o += body.write("RGB ", o, "ascii");
    for (const v of rgb(hex)) o = body.writeFloatBE(v, o);
    body.writeUInt16BE(2, o); // couleur normale (ni globale ni ton direct)
    const head = Buffer.alloc(6);
    head.writeUInt16BE(0x0001, 0);
    head.writeUInt32BE(body.length, 2);
    return Buffer.concat([head, body]);
  });
  const header = Buffer.alloc(12);
  header.write("ASEF", 0, "ascii");
  header.writeUInt16BE(1, 4);
  header.writeUInt16BE(0, 6);
  header.writeUInt32BE(blocks.length, 8);
  return Buffer.concat([header, ...blocks]);
}

// ---------------------------------------------------------------- Script After Effects

/** Influence After Effects d'une courbe de Bézier CSS : sortie = x1, entrée = 1 - x2. */
const influence = (b: readonly number[]) => ({ out: Math.round(b[0]! * 100) || 1, in: Math.round((1 - b[2]!) * 100) || 1 });

function jsx(): string {
  const c = (hex: string) => JSON.stringify(rgb(hex));
  const s = (ms: number) => ms / 1000;
  const ease = influence(motion.easing.standard);
  const enter = influence(motion.easing.enter);
  return `/*
 * Mon Commerce — projet de motion design (After Effects 2022 ou plus récent).
 * FICHIER GÉNÉRÉ par mobile/scripts/build-motion.ts depuis design/tokens.json : ne pas modifier,
 * relancer « npm run motion » après un changement de couleur ou de durée.
 *
 * Utilisation : After Effects > Fichier > Scripts > Exécuter le fichier de script… > ce fichier.
 * Crée dans le projet ouvert (ou un nouveau projet) :
 *   01_Compositions : MC_Logo_Reveal (9:16), MC_Short_Template (9:16, zones sûres),
 *                     MC_Story_Carre (1:1)
 *   02_Lottie       : MC_Succes, MC_Badge (512×512, calques de forme seulement : exportables
 *                     avec Bodymovin vers mobile/assets/animations/success.json et badge.json)
 *   03_Couleurs     : un solide par couleur de la marque
 * Police : Inter (gratuite, https://rsms.me/inter/) doit être installée sur l'ordinateur.
 */
(function () {
  var COLORS = {
    primary: ${c(color.light.primary)}, primarySoft: ${c(color.light.primarySoft)},
    accent: ${c(color.light.accent)}, background: ${c(color.light.background)},
    surface: ${c(color.light.surface)}, text: ${c(color.light.text)},
    textSecondary: ${c(color.light.textSecondary)}, white: ${c(color.light.onPrimary)}
  };
  var D = { fast: ${s(motion.duration.fast)}, base: ${s(motion.duration.base)}, slow: ${s(motion.duration.slow)}, celebrate: ${s(motion.duration.celebrate)} };
  var EASE = { out: ${ease.out}, inn: ${ease.in} };
  var ENTER = { out: ${enter.out}, inn: ${enter.in} };
  var PALETTE = ${JSON.stringify(PALETTE.map(([n, h]) => [n, rgb(h)]))};

  if (!app.project) app.newProject();
  var project = app.project;
  app.beginUndoGroup("Mon Commerce : projet de marque");

  function folder(name) {
    for (var i = 1; i <= project.numItems; i++) {
      var it = project.item(i);
      if (it instanceof FolderItem && it.name === name) return it;
    }
    return project.items.addFolder(name);
  }
  var fComps = folder("01_Compositions"), fLottie = folder("02_Lottie"), fColors = folder("03_Couleurs");
  folder("04_Rushes"); folder("05_Sons");

  function comp(name, w, h, seconds, fps, parent) {
    var cp = project.items.addComp(name, w, h, 1, seconds, fps);
    cp.parentFolder = parent;
    cp.bgColor = COLORS.background;
    return cp;
  }

  /** Clés avec la courbe de la marque (influence en %, vitesse nulle aux extrémités). */
  function animate(prop, keys, curve) {
    var k = curve || EASE;
    for (var i = 0; i < keys.length; i++) prop.setValueAtTime(keys[i][0], keys[i][1]);
    var dims = prop.value instanceof Array ? prop.value.length : 1;
    if (prop.propertyValueType === PropertyValueType.TwoD_SPATIAL || prop.propertyValueType === PropertyValueType.ThreeD_SPATIAL) dims = 1;
    for (var j = 1; j <= prop.numKeys; j++) {
      var outE = [], inE = [];
      for (var d = 0; d < dims; d++) { outE.push(new KeyframeEase(0, k.out)); inE.push(new KeyframeEase(0, k.inn)); }
      prop.setTemporalEaseAtKey(j, inE, outE);
    }
  }

  function shapeLayer(cp, name) {
    var l = cp.layers.addShape();
    l.name = name;
    var g = l.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group");
    g.name = name;
    return { layer: l, items: g.property("ADBE Vectors Group") };
  }
  function ellipse(items, size) { items.addProperty("ADBE Vector Shape - Ellipse").property("ADBE Vector Ellipse Size").setValue([size, size]); }
  function fill(items, rgb) { items.addProperty("ADBE Vector Graphic - Fill").property("ADBE Vector Fill Color").setValue(rgb); }
  function stroke(items, rgb, width) {
    var st = items.addProperty("ADBE Vector Graphic - Stroke");
    st.property("ADBE Vector Stroke Color").setValue(rgb);
    st.property("ADBE Vector Stroke Width").setValue(width);
    st.property("ADBE Vector Stroke Line Cap").setValue(2);
    st.property("ADBE Vector Stroke Line Join").setValue(2);
    return st;
  }
  function text(cp, value, size, rgb, pos, bold) {
    var l = cp.layers.addText(value);
    var p = l.property("ADBE Text Properties").property("ADBE Text Document");
    var t = p.value;
    try { t.font = bold ? "Inter-Bold" : "Inter-Regular"; } catch (e) {}
    t.fontSize = size;
    t.fillColor = rgb;
    t.applyFill = true;
    t.applyStroke = false;
    t.justification = ParagraphJustification.CENTER_JUSTIFY;
    p.setValue(t);
    l.property("ADBE Transform Group").property("ADBE Position").setValue(pos);
    return l;
  }
  function tr(l, name) { return l.property("ADBE Transform Group").property(name); }

  // ------------------------------------------------ 03_Couleurs
  var swatches = comp("MC_Couleurs", 1080, 1080, 1, 30, fColors);
  for (var i = 0; i < PALETTE.length; i++) {
    var solid = swatches.layers.addSolid(PALETTE[i][1], "MC " + PALETTE[i][0], 1080, 108, 1);
    tr(solid, "ADBE Position").setValue([540, 54 + 108 * i]);
  }

  // ------------------------------------------------ MC_Logo_Reveal (9:16, 3 s)
  var logo = comp("MC_Logo_Reveal", 1080, 1920, 3, 30, fComps);
  var disc = shapeLayer(logo, "Disque");
  ellipse(disc.items, 360); fill(disc.items, COLORS.primary);
  tr(disc.layer, "ADBE Position").setValue([540, 820]);
  animate(tr(disc.layer, "ADBE Scale"), [[0, [0, 0]], [D.slow, [110, 110]], [D.slow + D.fast, [100, 100]]], ENTER);
  var initial = text(logo, "M", 200, COLORS.white, [540, 890], true);
  animate(tr(initial, "ADBE Opacity"), [[D.base, 0], [D.slow + D.base, 100]]);
  var name = text(logo, "Mon Commerce", 110, COLORS.text, [540, 1180], true);
  animate(tr(name, "ADBE Opacity"), [[D.slow, 0], [D.slow + D.slow, 100]]);
  animate(tr(name, "ADBE Position"), [[D.slow, [540, 1240]], [D.slow + D.slow, [540, 1180]]], ENTER);
  var tagline = text(logo, "Ventes · Dettes · Stock", 56, COLORS.textSecondary, [540, 1280], false);
  animate(tr(tagline, "ADBE Opacity"), [[D.slow + D.base, 0], [D.slow * 2 + D.base, 100]]);

  // ------------------------------------------------ MC_Short_Template (9:16, 20 s)
  var short = comp("MC_Short_Template", 1080, 1920, 20, 30, fComps);
  var paper = short.layers.addSolid(COLORS.background, "Fond papier", 1080, 1920, 1);
  paper.locked = true;
  var safe = short.layers.addShape();
  safe.name = "GUIDE zones sûres (non rendu)";
  var sg = safe.property("ADBE Root Vectors Group").addProperty("ADBE Vector Group").property("ADBE Vectors Group");
  var rect = sg.addProperty("ADBE Vector Shape - Rect");
  rect.property("ADBE Vector Rect Size").setValue([1080 - 2 * 60, 1920 - 220 - 420]);
  rect.property("ADBE Vector Rect Position").setValue([0, (220 - 420) / 2]);
  stroke(sg, COLORS.accent, 4);
  tr(safe, "ADBE Position").setValue([540, 960]);
  safe.guideLayer = true;
  var parts = [["ACCROCHE : la phrase qui arrête le pouce", 0, 3], ["POINT 1", 3, 7], ["POINT 2", 7, 11], ["POINT 3", 11, 15], ["Téléchargez Mon Commerce", 15, 20]];
  for (var p = 0; p < parts.length; p++) {
    var tl = text(short, parts[p][0], p === 0 ? 84 : 72, p === parts.length - 1 ? COLORS.primary : COLORS.text, [540, 860], true);
    tl.inPoint = parts[p][1];
    tl.outPoint = parts[p][2];
    animate(tr(tl, "ADBE Scale"), [[parts[p][1], [92, 92]], [parts[p][1] + D.base, [100, 100]]], ENTER);
    short.markerProperty.setValueAtTime(parts[p][1], new MarkerValue(parts[p][0]));
  }
  var bar = shapeLayer(short, "Barre de marque");
  var br = bar.items.addProperty("ADBE Vector Shape - Rect");
  br.property("ADBE Vector Rect Size").setValue([1080, 16]);
  fill(bar.items, COLORS.primary);
  tr(bar.layer, "ADBE Position").setValue([540, 1912]);

  // ------------------------------------------------ MC_Story_Carre (1:1, 6 s)
  var square = comp("MC_Story_Carre", 1080, 1080, 6, 30, fComps);
  var card = shapeLayer(square, "Carte");
  var cr = card.items.addProperty("ADBE Vector Shape - Rect");
  cr.property("ADBE Vector Rect Size").setValue([860, 520]);
  cr.property("ADBE Vector Rect Roundness").setValue(${tokens.radius.xl * 2});
  fill(card.items, COLORS.surface);
  tr(card.layer, "ADBE Position").setValue([540, 540]);
  animate(tr(card.layer, "ADBE Position"), [[0, [540, 640]], [D.slow, [540, 540]]], ENTER);
  animate(tr(card.layer, "ADBE Opacity"), [[0, 0], [D.base, 100]]);
  text(square, "Ce que j'ai gagné aujourd'hui", 44, COLORS.textSecondary, [540, 470], false);
  var amount = text(square, "18 500 F", 120, COLORS.primary, [540, 610], true);
  animate(tr(amount, "ADBE Scale"), [[D.slow, [80, 80]], [D.slow + D.slow, [100, 100]]], ENTER);

  // ------------------------------------------------ 02_Lottie : MC_Succes (512×512, 60 i/s)
  var ok = comp("MC_Succes", 512, 512, D.celebrate, 60, fLottie);
  var okDisc = shapeLayer(ok, "disque");
  ellipse(okDisc.items, 300); fill(okDisc.items, COLORS.primary);
  tr(okDisc.layer, "ADBE Position").setValue([256, 256]);
  animate(tr(okDisc.layer, "ADBE Scale"), [[0, [0, 0]], [D.slow * 0.8, [110, 110]], [D.slow, [100, 100]]], ENTER);
  var check = shapeLayer(ok, "coche");
  var path = check.items.addProperty("ADBE Vector Shape - Group");
  var sh = new Shape();
  sh.vertices = [[-62, 4], [-18, 48], [70, -46]];
  sh.closed = false;
  path.property("ADBE Vector Shape").setValue(sh);
  stroke(check.items, COLORS.white, 34);
  var trim = check.items.addProperty("ADBE Vector Filter - Trim");
  animate(trim.property("ADBE Vector Trim End"), [[D.slow - 0.07, 0], [D.slow * 2 - 0.07, 100]], ENTER);
  tr(check.layer, "ADBE Position").setValue([256, 256]);

  // ------------------------------------------------ 02_Lottie : MC_Badge (512×512, 60 i/s)
  var bd = comp("MC_Badge", 512, 512, D.celebrate, 60, fLottie);
  var star = shapeLayer(bd, "etoile");
  var st = star.items.addProperty("ADBE Vector Shape - Star");
  st.property("ADBE Vector Star Type").setValue(1);
  st.property("ADBE Vector Star Points").setValue(5);
  st.property("ADBE Vector Star Inner Radius").setValue(70);
  st.property("ADBE Vector Star Outer Radius").setValue(160);
  fill(star.items, COLORS.accent);
  tr(star.layer, "ADBE Position").setValue([256, 256]);
  animate(tr(star.layer, "ADBE Scale"), [[0, [0, 0]], [D.slow * 0.8, [112, 112]], [D.slow, [100, 100]]], ENTER);
  animate(tr(star.layer, "ADBE Rotate Z"), [[0, -90], [D.slow + 0.1, 0]], ENTER);

  app.endUndoGroup();
  alert("Mon Commerce : 6 compositions créées (01_Compositions, 02_Lottie, 03_Couleurs).\\nExport Lottie : Fenêtre > Extensions > Bodymovin.");
})();
`;
}

mkdirSync(resolve(ROOT, "after-effects/scripts"), { recursive: true });
mkdirSync(resolve(ROOT, "brand"), { recursive: true });
writeFileSync(resolve(ROOT, "after-effects/scripts/MonCommerce_Projet.jsx"), jsx());
writeFileSync(resolve(ROOT, "brand/MonCommerce.ase"), ase(PALETTE));
writeFileSync(
  resolve(ROOT, "brand/motion-tokens.json"),
  JSON.stringify(
    {
      $description: "Généré depuis design/tokens.json. Durées en millisecondes, courbes en cubic-bezier (x1, y1, x2, y2).",
      duration: motion.duration,
      easing: motion.easing,
      afterEffectsInfluence: Object.fromEntries(Object.entries(motion.easing).map(([k, v]) => [k, influence(v)])),
      colors: Object.fromEntries(PALETTE),
    },
    null,
    2,
  ) + "\n",
);
console.log("design/motion : MonCommerce_Projet.jsx, MonCommerce.ase, motion-tokens.json");
