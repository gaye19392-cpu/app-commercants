/**
 * Aperçu vidéo de l'animation du logo, sans After Effects : reprend les temps, courbes et
 * géométries de design/motion/after-effects/scripts/MonCommerce_Logo_Animation.jsx, dessine
 * chaque image dans Chromium (Playwright) et l'assemble avec ffmpeg.
 *
 *   node design/motion/logo-animation/render.js            (les trois formats)
 *   node design/motion/logo-animation/render.js 9x16       (un seul format)
 *
 * Écrit design/motion/after-effects/renders/MC_Logo_Anim_{16x9,9x16,1x1}.mp4 (H.264, 30 i/s).
 * Il faut la police Inter installée (https://rsms.me/inter/), Node, ffmpeg et Playwright.
 */
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const OUT = path.resolve(__dirname, "../after-effects/renders");
const FPS = 30;

// Mêmes valeurs que le script After Effects.
const T = {
  squareIn: 0, squarePeak: 0.35, squareEnd: 0.5,
  drawIn: 0.3, drawEnd: 0.9,
  fillIn: 0.75, fillEnd: 1.05, outlineOut: 0.95, outlineEnd: 1.15,
  barIn: 1.0, barEnd: 1.4,
  moveIn: 1.45, moveEnd: 2.05,
  nameIn: 1.65, nameEnd: 2.25,
  tagIn: 1.95, tagEnd: 2.45,
  duration: 4,
};
const LAYOUTS = {
  "16x9": { w: 1920, h: 1080, logo: 300, mode: "row", nameSize: 120, tagSize: 46, gap: 64 },
  "9x16": { w: 1080, h: 1920, logo: 380, mode: "column", nameSize: 112, tagSize: 50, gap: 120 },
  "1x1": { w: 1080, h: 1080, logo: 300, mode: "column", nameSize: 100, tagSize: 44, gap: 104 },
};

/** Le dessin d'une image, exécuté dans la page. */
function pageScript() {
  const C = { green: "#1B7F4C", orange: "#E8870E", white: "#FFFFFF", ink: "#0F1613", grey: "#6B746F", paper: "#F3F5F4" };
  const M = [[313, 293], [445, 293], [518, 552], [592, 293], [723, 293], [723, 654], [638, 654],
    [640, 365], [553, 654], [483, 654], [396, 368], [398, 654], [313, 654]].map(([x, y]) => [x - 512, y - 512]);
  const BAR = { x1: 349 - 512, x2: 675 - 512, y: 719 - 512, width: 53 };
  // Influence After Effects (sortie, entrée) → courbe de Bézier à vitesse nulle aux extrémités.
  const CURVES = { standard: [0.2, 0, 0, 1], enter: [0.01, 0, 0, 1], soft: [0.6, 0, 0.4, 1] };

  function bezier([x1, y1, x2, y2], x) {
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 30; i++) {
      t = (lo + hi) / 2;
      const bx = 3 * (1 - t) ** 2 * t * x1 + 3 * (1 - t) * t ** 2 * x2 + t ** 3;
      if (bx < x) lo = t; else hi = t;
    }
    return 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3;
  }
  /** Valeur d'une propriété à clés [[temps, valeur], …] au temps t. */
  function key(keys, t, curve = "standard") {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
      if (t <= t1) {
        const p = bezier(CURVES[curve], (t - t0) / (t1 - t0));
        return Array.isArray(v0) ? v0.map((v, j) => v + (v1[j] - v) * p) : v0 + (v1 - v0) * p;
      }
    }
    return keys[keys.length - 1][1];
  }

  const PERIMETER = M.reduce((sum, p, i) => sum + Math.hypot(...M[(i + 1) % M.length].map((v, j) => v - p[j])), 0);

  function letters(ctx, text, size, weight, color, x, y, align, progress, offset) {
    ctx.font = `${weight} ${size}px Inter`;
    ctx.letterSpacing = weight >= 800 ? `${-0.02 * size}px` : "0px";
    ctx.fillStyle = color;
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = "left";
    const width = ctx.measureText(text).width;
    const left = align === "center" ? x - width / 2 : x;
    const chars = [...text];
    chars.forEach((ch, i) => {
      const a = Math.min(1, Math.max(0, progress * chars.length - i));
      if (a <= 0) return;
      const dx = ctx.measureText(chars.slice(0, i).join("")).width;
      ctx.globalAlpha = a;
      ctx.fillText(ch, left + dx + offset[0] * (1 - a), y + offset[1] * (1 - a));
    });
    ctx.globalAlpha = 1;
  }

  window.draw = (L, T, t) => {
    const cv = document.getElementById("c");
    const ctx = cv.getContext("2d");
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, L.w, L.h);

    // Mise en page finale (mêmes calculs que le script After Effects).
    ctx.font = `800 ${L.nameSize}px Inter`;
    ctx.letterSpacing = `${-0.02 * L.nameSize}px`;
    const nm = ctx.measureText("Mon Commerce");
    ctx.font = `500 ${L.tagSize}px Inter`;
    ctx.letterSpacing = "0px";
    const tg = ctx.measureText("Ventes · Dettes · Stock");
    const nameH = nm.actualBoundingBoxAscent + nm.actualBoundingBoxDescent;
    const tagH = tg.actualBoundingBoxAscent + tg.actualBoundingBoxDescent;
    const lineGap = L.tagSize * 0.7;
    const blockH = nameH + lineGap + tagH;
    const cx = L.w / 2, cy = L.h / 2;
    let end, nameXY, tagXY, align, nameOff, tagOff;
    if (L.mode === "row") {
      const total = L.logo + L.gap + Math.max(nm.width, tg.width);
      const left = cx - total / 2;
      end = [left + L.logo / 2, cy];
      const tx = left + L.logo + L.gap, top = cy - blockH / 2;
      nameXY = [tx, top + nm.actualBoundingBoxAscent];
      tagXY = [tx, top + nameH + lineGap + tg.actualBoundingBoxAscent];
      align = "left"; nameOff = [-30, 0]; tagOff = [-20, 0];
    } else {
      const top = cy - (L.logo + L.gap + blockH) / 2;
      end = [cx, top + L.logo / 2];
      const ty = top + L.logo + L.gap;
      nameXY = [cx, ty + nm.actualBoundingBoxAscent];
      tagXY = [cx, ty + nameH + lineGap + tg.actualBoundingBoxAscent];
      align = "center"; nameOff = [0, 40]; tagOff = [0, 24];
    }

    // Logo, dans le repère de 1024 unités.
    const pos = key([[T.moveIn, [cx, cy]], [T.moveEnd, end]], t);
    ctx.save();
    ctx.translate(pos[0], pos[1]);
    ctx.scale(L.logo / 1024, L.logo / 1024);

    const sc = key([[T.squareIn, 0], [T.squarePeak, 1.08], [T.squareEnd, 1]], t, "enter");
    const rot = key([[T.squareIn, -18], [T.squareEnd, 0]], t, "enter");
    if (sc > 0) {
      ctx.save();
      ctx.rotate((rot * Math.PI) / 180);
      ctx.scale(sc, sc);
      ctx.fillStyle = C.green;
      ctx.beginPath();
      ctx.roundRect(-512, -512, 1024, 1024, 236);
      ctx.fill();
      ctx.restore();
    }

    const mPath = new Path2D();
    M.forEach(([x, y], i) => (i ? mPath.lineTo(x, y) : mPath.moveTo(x, y)));
    mPath.closePath();
    const fillA = key([[T.fillIn, 0], [T.fillEnd, 1]], t);
    if (fillA > 0) {
      ctx.globalAlpha = fillA;
      ctx.fillStyle = C.white;
      ctx.fill(mPath);
    }
    const drawn = key([[T.drawIn, 0], [T.drawEnd, 1]], t, "soft");
    const lineA = key([[T.outlineOut, 1], [T.outlineEnd, 0]], t);
    if (drawn > 0 && lineA > 0) {
      ctx.globalAlpha = lineA;
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 14;
      ctx.lineJoin = "miter";
      ctx.setLineDash([PERIMETER * drawn, PERIMETER]);
      ctx.stroke(mPath);
      ctx.setLineDash([]);
    }
    ctx.globalAlpha = 1;

    if (t >= T.barIn) {
      const half = key([[T.barIn, 0], [T.barEnd, 0.5]], t);
      const mid = (BAR.x1 + BAR.x2) / 2, len = BAR.x2 - BAR.x1;
      ctx.strokeStyle = C.orange;
      ctx.lineWidth = BAR.width;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(mid - len * half, BAR.y);
      ctx.lineTo(mid + len * half, BAR.y);
      ctx.stroke();
    }
    ctx.restore();

    letters(ctx, "Mon Commerce", L.nameSize, 800, C.ink, nameXY[0], nameXY[1], align,
      key([[T.nameIn, 0], [T.nameEnd, 1]], t, "soft"), nameOff);
    letters(ctx, "Ventes · Dettes · Stock", L.tagSize, 500, C.grey, tagXY[0], tagXY[1], align,
      key([[T.tagIn, 0], [T.tagEnd, 1]], t, "soft"), tagOff);
    return cv.toDataURL("image/png");
  };
}

(async () => {
  const wanted = process.argv[2] ? [process.argv[2]] : Object.keys(LAYOUTS);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const name of wanted) {
    const L = LAYOUTS[name];
    if (!L) throw new Error(`Format inconnu : ${name} (16x9, 9x16 ou 1x1)`);
    const page = await browser.newPage({ viewport: { width: L.w, height: L.h } });
    await page.setContent(`<!doctype html><html><body style="margin:0">
      <canvas id="c" width="${L.w}" height="${L.h}"></canvas>
      <span style="font:800 20px Inter">a</span><span style="font:500 20px Inter">a</span></body></html>`);
    await page.evaluate(pageScript);
    await page.evaluate(() => document.fonts.ready);
    const ok = await page.evaluate(() => document.fonts.check("800 20px Inter"));
    if (!ok) console.warn("Attention : la police Inter n'est pas installée, le nom utilisera une autre police.");

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `logo-${name}-`));
    const frames = Math.round(T.duration * FPS);
    for (let f = 0; f < frames; f++) {
      const url = await page.evaluate(([L, T, t]) => window.draw(L, T, t), [L, T, f / FPS]);
      fs.writeFileSync(path.join(dir, `${String(f).padStart(4, "0")}.png`), Buffer.from(url.split(",")[1], "base64"));
    }
    const out = path.join(OUT, `MC_Logo_Anim_${name}.mp4`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "%04d.png"),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16", "-movflags", "+faststart", out]);
    fs.rmSync(dir, { recursive: true, force: true });
    await page.close();
    console.log(path.relative(process.cwd(), out));
  }
  await browser.close();
})();
