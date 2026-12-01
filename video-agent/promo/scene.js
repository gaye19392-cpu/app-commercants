/* Vidéo promo Mon Commerce : chaque image est une fonction du temps t (secondes).
 * Injecté dans la page par render.mjs avec WORDS (mots + temps), IMG (étapes de l'application),
 * BOXES (position des boutons touchés), LANG (textes et repères, voir langs.mjs) et END (durée). */
/* global WORDS, IMG, BOXES, LANG, END */
const GREEN = "#1B7F4C";
const CREAM = "#FBF8F3";
const ORANGE = "#E8870E";
const INK = "#1F2421";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const outCubic = (x) => 1 - Math.pow(1 - x, 3);
const inOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outBack = (x) => {
  const c = 1.70158;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};
const ease = (t, a, d = 0.45) => outCubic(prog(t, a, a + d));
const pop = (t, a, d = 0.5) => outBack(prog(t, a, a + d));
/** Apparition puis disparition : 0 → 1 entre a et a+d, 1 → 0 entre b et b+d. */
const life = (t, a, b, d = 0.35) => ease(t, a, d) * (1 - ease(t, b, d));

// Numéro de phrase de chaque mot (une phrase par ligne du script).
let lineNo = 0;
for (const w of WORDS) {
  w.line = lineNo;
  if (w.eol) lineNo++;
}
const norm = (x) => x.toLowerCase().replace(/[^\p{L}'-]/gu, "");
/** Temps d'un repère de langs.mjs : début d'une phrase, ou d'un mot de cette phrase. */
const cue = (name) => {
  const c = LANG.cues[name];
  const inLine = WORDS.filter((w) => w.line === c.line);
  const w = c.word ? inLine.filter((x) => norm(x.w) === norm(c.word))[(c.n ?? 1) - 1] : inLine[0];
  if (!w) throw new Error(`repère introuvable : ${name}`);
  return w.s + (c.off ?? 0);
};

const $ = (id) => document.getElementById(id);
const style = (id, css) => Object.assign($(id).style, css);

// ---------------------------------------------------------------- Scènes et titres
const T = Object.fromEntries(["logo", "vente", "benef", "dettes", "stock", "market", "offline", "last", "end"].map((k) => [k, cue(k)]));
const TX = LANG.text;
const TITLES = [
  [T.vente, T.benef], [T.benef, T.dettes], [T.dettes, T.stock], [T.stock, T.market],
  [T.market, T.offline], [T.offline, T.last], [T.last, T.end],
].map((s, i) => [...s, TX.titles[i]]);

// ---------------------------------------------------------------- Téléphone « vivant »
// Coordonnées dans l'application : px CSS d'un écran 360x640 (BOXES vient de la capture).
const B = Object.assign({}, BOXES, {
  // Corrigés à la main : la capture voit aussi les onglets cachés derrière l'onglet affiché.
  debts_total: { x: 180, y: 135 },
  debt_awa: { x: 180, y: 347 },
  stock_alert: { x: 180, y: 124, w: 328, h: 72 },
  home_card: { x: 180, y: 130 },
});
const BORDER = 16;
const PW = 568; // largeur de l'écran du téléphone dans la vidéo
const K = PW / 360; // px de la vidéo par px de l'application
const PH = 640 * K;
const CX = 540;
// Centre de l'image entre le titre (en haut) et les sous-titres (en bas) : sans zoom, le
// téléphone commence à 314 px du haut.
const CY = 835;

// Étapes de l'écran : « tap » change aussitôt (après un appui), « push » glisse comme une
// navigation dans l'application, « flip » retourne le téléphone.
const digits = [0.35, 0.65, 0.95, 1.25].map((o) => T.vente + 0.2 + o);
const tapEsp = cue("chip0");
const tapWave = cue("chip1");
const tapOm = cue("chip2");
const pointCredit = cue("chip3");
const tapSave = Math.min(pointCredit + 0.45, T.benef - 0.55);
const tapAwa = cue("awaTap") - 0.15;
const tapWa = cue("wa") - 0.05;
const flip = cue("lang2");
const SEQ = [
  [T.vente - 0.3, "vente-0", "tap"],
  ...digits.map((d, i) => [d + 0.05, `vente-${i + 1}`, "tap"]),
  [tapWave + 0.05, "vente-wave", "tap"],
  [tapOm + 0.05, "vente-om", "tap"],
  [tapSave + 0.08, "vente-ok", "tap"],
  [T.benef, "accueil", "push"],
  [T.dettes, "dettes", "push"],
  [tapAwa + 0.12, "client", "push"],
  [T.stock, "stock", "push"],
  [T.market, "marketplace-haut", "push"],
  [T.offline, "accueil", "push"],
  [flip, "last", "flip"],
];
const TAPS = [
  ...digits.map((d, i) => ({ t: d, ...B[`tap${i + 1}`] })),
  { t: tapEsp, ...B.pay_esp },
  { t: tapWave, ...B.pay_wave },
  { t: tapOm, ...B.pay_om },
  { t: pointCredit, ...B.pay_credit, hover: true },
  { t: tapSave, ...B.save },
  { t: tapAwa, ...B.debt_awa },
  { t: tapWa, ...B.client_whatsapp },
];
// Le doigt entre et sort de l'image entre deux groupes de gestes.
const GROUPS = [TAPS.slice(0, 9), TAPS.slice(9, 10), TAPS.slice(10, 11)];
// Défilement de la marketplace (image haute : 1400 px CSS au lieu de 640).
const SCROLL = { a: T.market + 0.7, b: T.offline - 0.35, max: (1400 - 640) * K };

// Caméra : à partir de t, zoom s centré sur le point (x, y) de l'écran, atteint en d secondes.
const cam = (t, s, x, y, d = 0.55) => ({ t, s, x, y, d });
const CAM = [
  cam(0, 1, 180, 320),
  cam(digits[0] - 0.4, 1.2, 180, 420, 0.6),
  cam(digits[3] + 0.2, 1.75, 180, 215, 0.45),
  cam(tapEsp - 0.35, 1.6, 180, 284, 0.45),
  cam(pointCredit + 0.05, 1.2, 180, 470, 0.4),
  cam(T.benef - 0.05, 1, 180, 320, 0.4),
  cam(cue("counter") - 0.15, 1.75, 180, 135, 0.6),
  cam(T.dettes - 0.05, 1.65, 180, 140, 0.5),
  cam(cue("debtsOut") - 0.1, 1.1, 180, 330, 0.5),
  cam(tapAwa + 0.25, 1.45, 180, 350, 0.55),
  cam(T.stock - 0.05, 1, 180, 320, 0.4),
  cam(cue("alert") - 0.2, 1.75, 180, 124, 0.5),
  cam(T.market - 0.05, 1, 180, 320, 0.4),
  cam(T.offline - 0.05, 1.08, 180, 300, 0.5),
  cam(T.end - 0.3, 1, 180, 320, 0.4),
];
function camera(t) {
  let v = { s: 1, x: 180, y: 320 };
  for (const k of CAM) {
    if (t < k.t) break;
    const e = inOutCubic(prog(t, k.t, k.t + k.d));
    v = { s: v.s + (k.s - v.s) * e, x: v.x + (k.x - v.x) * e, y: v.y + (k.y - v.y) * e };
  }
  return v;
}
/** Position dans la vidéo d'un point de l'écran de l'application. */
const toPage = (c, x, y) => ({ X: CX + (x - c.x) * K * c.s, Y: CY + (y - c.y) * K * c.s });

function build() {
  document.body.innerHTML = `
  <div id="bg"></div>
  <div id="blob1" class="blob"></div><div id="blob2" class="blob"></div>
  <div id="hook"></div>
  <div id="logo"><img src="${IMG.icon}"><div>Mon Commerce</div></div>
  <div id="phone"><div id="screen">${SEQ.map(([, img], i) => `<img id="seq${i}" src="${IMG[img]}"${img === "marketplace-haut" ? ' class="tall"' : ""}>`).join("")}</div></div>
  <div id="ring"></div>
  <div id="plus">+ 2 500 F</div>
  <div id="wa"><div class="wah">WhatsApp</div>${TX.wa}</div>
  <div id="pin"><svg viewBox="0 0 24 24" width="46" height="46"><path fill="#fff" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>${TX.pin}</div>
  <div id="offline"><svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.2-1.6M1.5 9a15 15 0 0 1 4.7-3M22.5 9A15 15 0 0 0 11 5.1"/><circle cx="12" cy="20" r="1" fill="#fff"/></svg>${TX.offline}</div>
  <div id="langs"><span>${TX.langs[0]}</span><span>${TX.langs[1]}</span></div>
  <div id="ripple"></div><div id="finger"></div>
  <div id="title"></div>
  <div id="end">
    <img src="${IMG.icon}">
    <h1>Mon Commerce</h1>
    <p>${TX.endSub}</p>
    <div id="play"><svg viewBox="0 0 24 24" width="54" height="54"><path d="M4 2.5v19l10.5-9.5z" fill="#34A853"/><path d="M4 2.5l10.5 10L18 9 5.3 1.9z" fill="#4285F4" opacity=".9"/><path d="M4 21.5l10.5-9 3.5 3.5-12.7 7.1z" fill="#EA4335" opacity=".9"/><path d="M18 9l3.4 2c.8.5.8 1.5 0 2L18 15l-3.5-2.5z" fill="#FBBC04"/></svg><span><small>${TX.playSmall}</small>Google Play</span></div>
  </div>
  <div id="cap"></div>`;
}

/** Le doigt : position, appui et onde, d'après la liste des gestes. */
function finger(t, c) {
  for (const g of GROUPS) {
    const a = g[0].t - 0.45;
    const b = g.at(-1).t + 0.45;
    if (t < a || t > b) continue;
    let i = g.findIndex((x) => x.t > t - 0.0001);
    if (i < 0) i = g.length;
    const next = g[Math.min(i, g.length - 1)];
    const prev = i === 0 ? { x: next.x + 90, y: next.y + 160 } : g[i - 1];
    // Le doigt reste un instant sur la touche, puis rejoint la suivante juste avant l'appui.
    const leaveAt = i > 0 ? Math.max(g[i - 1].t + 0.08, next.t - 0.3) : next.t - 0.35;
    const k = i >= g.length ? 1 : inOutCubic(prog(t, leaveAt, next.t - 0.04));
    const from = i >= g.length ? g.at(-1) : prev;
    const to = i >= g.length ? { x: from.x + 90, y: from.y + 160 } : next;
    const kk = i >= g.length ? inOutCubic(prog(t, g.at(-1).t + 0.1, b)) : k;
    const x = from.x + (to.x - from.x) * kk;
    const y = from.y + (to.y - from.y) * kk;
    const p = toPage(c, x, y);
    const vis = Math.min(prog(t, a, a + 0.2), 1 - prog(t, b - 0.2, b));
    // Appui : le doigt s'enfonce un instant.
    const last = g.filter((x) => x.t <= t && !x.hover).at(-1);
    const press = last ? 1 - 0.18 * Math.sin(Math.PI * prog(t, last.t - 0.06, last.t + 0.12)) : 1;
    style("finger", { opacity: vis, transform: `translate(${p.X - 44}px, ${p.Y - 44}px) scale(${press})` });
    if (last && t - last.t < 0.45) {
      const r = prog(t, last.t, last.t + 0.45);
      const q = toPage(c, last.x, last.y);
      style("ripple", { opacity: 0.55 * (1 - r), transform: `translate(${q.X - 70}px, ${q.Y - 70}px) scale(${0.3 + 1.1 * outCubic(r)})` });
    } else style("ripple", { opacity: 0 });
    return;
  }
  // Glissement vers le haut pendant le défilement de la marketplace.
  if (t > SCROLL.a - 0.3 && t < SCROLL.b + 0.3) {
    const k = inOutCubic(prog(t, SCROLL.a, SCROLL.b));
    const p = toPage(c, 250, 560 - 330 * k);
    const vis = Math.min(prog(t, SCROLL.a - 0.3, SCROLL.a), 1 - prog(t, SCROLL.b, SCROLL.b + 0.3));
    style("finger", { opacity: vis, transform: `translate(${p.X - 44}px, ${p.Y - 44}px) scale(0.92)` });
    style("ripple", { opacity: 0 });
    return;
  }
  style("finger", { opacity: 0 });
  style("ripple", { opacity: 0 });
}

let built = false;
function render(t) {
  if (!built) {
    build();
    built = true;
  }
  const inHook = t < T.logo;
  const inEnd = t >= T.end;
  const green = Math.max(1 - ease(t, T.vente - 0.3, 0.5), ease(t, T.end, 0.5));
  style("bg", { background: `color-mix(in srgb, ${GREEN} ${green * 100}%, ${CREAM})` });
  // Formes douces en fond, qui flottent lentement.
  style("blob1", { transform: `translate(${Math.sin(t * 0.5) * 40}px, ${Math.cos(t * 0.4) * 30}px)`, opacity: 0.12 + 0.1 * green, background: green > 0.5 ? "#fff" : GREEN });
  style("blob2", { transform: `translate(${Math.cos(t * 0.35) * 50}px, ${Math.sin(t * 0.45) * 40}px)`, opacity: 0.18, background: ORANGE });

  // 1. Accroche : les mots arrivent un par un, très gros.
  const hookWords = WORDS.filter((w) => w.s < T.logo);
  // Découpage en lignes : nombre de mots par ligne (langs.mjs), sinon 16 caractères au plus.
  const lines = [];
  if (LANG.hookLines) {
    let i = 0;
    for (const n of LANG.hookLines) lines.push(hookWords.slice(i, (i += n)));
  } else
    for (const w of hookWords) {
      const last = lines.at(-1);
      if (last && [...last, w].map((x) => x.w).join(" ").length <= 16) last.push(w);
      else lines.push([w]);
    }
  $("hook").innerHTML = lines
    .map((line) => `<div>${line.map((w) => {
      const k = pop(t, w.s - 0.05, 0.35);
      const big = LANG.emph.includes(norm(w.w));
      return `<span style="opacity:${clamp(k * 1.4)};transform:translateY(${(1 - k) * 40}px) scale(${0.7 + 0.3 * k});${big ? `color:${ORANGE}` : ""}">${big ? w.w.toUpperCase() : w.w}</span>`;
    }).join(" ")}</div>`)
    .join("");
  if (LANG.hookSize) $("hook").style.fontSize = `${LANG.hookSize}px`;
  style("hook", { opacity: inHook ? 1 - ease(t, T.logo - 0.3, 0.3) : 0, transform: `scale(${1 + 0.04 * prog(t, 0, T.logo)})` });

  // 2. Logo : il s'efface franchement avant l'arrivée du téléphone.
  const lg = life(t, T.logo, T.vente - 0.45, 0.3);
  style("logo", { opacity: lg, transform: `translate(-50%, -50%) scale(${(0.6 + 0.4 * pop(t, T.logo, 0.55)) * (1 + 0.15 * ease(t, T.vente - 0.45, 0.3))})` });

  // 3. Téléphone : entrée, caméra, retournement, sortie.
  const c = camera(t);
  const enter = pop(t, T.vente - 0.3, 0.7);
  const leave = ease(t, T.end - 0.35, 0.4);
  const fk = prog(t, flip - 0.25, flip + 0.25);
  const angle = fk > 0 && fk < 1 ? (fk < 0.5 ? fk * 180 : (fk - 1) * 180) : 0;
  const tl = toPage(c, 0, 0);
  const X = tl.X - BORDER * c.s;
  const Y = tl.Y - BORDER * c.s + (1 - enter) * 900 + leave * 200;
  style("phone", {
    opacity: clamp(enter * 2) * (1 - leave),
    transform: `translate(${X}px, ${Y}px) perspective(2400px) rotateY(${angle}deg) scale(${c.s * (1 - 0.15 * leave)})`,
  });
  // Écran : l'étape en cours, et la précédente pendant une navigation.
  let cur = 0;
  SEQ.forEach(([ts], i) => (t >= ts ? (cur = i) : null));
  const [ts, , kind] = SEQ[cur];
  const nav = kind === "push" ? inOutCubic(prog(t, ts, ts + 0.35)) : 1;
  SEQ.forEach(([, img], i) => {
    const el = $(`seq${i}`);
    let tx = 0;
    let op = 0;
    if (i === cur) {
      op = 1;
      tx = (1 - nav) * 100;
    } else if (i === cur - 1 && nav < 1) {
      op = 1;
      tx = -nav * 30;
    }
    const scroll = img === "marketplace-haut" ? -SCROLL.max * inOutCubic(prog(t, SCROLL.a, SCROLL.b)) : 0;
    el.style.opacity = op;
    el.style.zIndex = i === cur ? 2 : 1;
    el.style.transform = `translate(${tx}%, ${scroll}px)`;
    el.style.filter = i === cur - 1 && nav < 1 ? `brightness(${1 - 0.25 * nav})` : "none";
  });

  finger(t, c);

  // Bénéfice : « + 2 500 F » monte au-dessus de la carte.
  const pl = pop(t, cue("counter") + 0.35, 0.5) * (1 - ease(t, T.dettes - 0.3, 0.3));
  const pp = toPage(c, 270, 90);
  style("plus", { opacity: clamp(pl * 1.5), transform: `translate(${pp.X - 150}px, ${pp.Y - 110 - 50 * ease(t, cue("counter") + 0.35, 1.2)}px) scale(${0.6 + 0.4 * pl})` });
  // Stock : cadre orange qui pulse autour de l'alerte.
  const rg = ease(t, cue("alert") + 0.15, 0.3) * (1 - ease(t, T.market - 0.3, 0.3));
  const rp = toPage(c, B.stock_alert.x - B.stock_alert.w / 2 - 6, B.stock_alert.y - B.stock_alert.h / 2 - 6);
  style("ring", {
    opacity: rg * (0.65 + 0.35 * Math.sin(t * 9)),
    width: `${(B.stock_alert.w + 12) * K * c.s}px`,
    height: `${(B.stock_alert.h + 12) * K * c.s}px`,
    transform: `translate(${rp.X}px, ${rp.Y}px)`,
  });
  // Rappel WhatsApp, juste après l'appui sur le bouton.
  const wa = pop(t, tapWa + 0.25, 0.55) * (1 - ease(t, T.stock - 0.2, 0.3));
  style("wa", { opacity: clamp(wa * 1.5), transform: `translate(${(1 - wa) * 300}px, ${(1 - wa) * 60}px) scale(${0.7 + 0.3 * wa})` });
  const pn = pop(t, cue("pin") - 0.1, 0.45) * (1 - ease(t, T.offline - 0.2, 0.3));
  style("pin", { opacity: clamp(pn * 1.5), transform: `translateY(${(1 - pn) * 60}px)` });
  const of = pop(t, cue("off") - 0.1, 0.45) * (1 - ease(t, T.last, 0.3));
  style("offline", { opacity: clamp(of * 1.5), transform: `scale(${0.5 + 0.5 * of})` });
  const lw = pop(t, cue("lang1") - 0.05, 0.45) * (1 - ease(t, T.end - 0.1, 0.3));
  style("langs", { opacity: clamp(lw * 1.5), transform: `translateX(-50%) scale(${0.6 + 0.4 * lw})` });
  $("langs").children[1].style.opacity = clamp(pop(t, cue("lang2"), 0.4) * 1.5);

  // Titre de la scène, en pastille au-dessus du téléphone.
  let title = "";
  let titleK = 0;
  for (const [a, b, label] of TITLES)
    if (t >= a && t < b) {
      title = label;
      titleK = pop(t, a, 0.5);
    }
  $("title").textContent = title;
  style("title", { opacity: clamp(titleK * 1.5) * (inEnd ? 0 : 1), transform: `translate(-50%, ${(1 - titleK) * -30}px)` });

  // 4. Fin.
  const ek = pop(t, T.end + 0.1, 0.6);
  style("end", { opacity: clamp(ek * 1.4) * (1 - ease(t, END - 0.35, 0.35)) });
  $("end").querySelector("img").style.transform = `scale(${0.5 + 0.5 * pop(t, T.end + 0.1, 0.7)}) rotate(${(1 - ek) * -20}deg)`;
  $("end").querySelector("h1").style.transform = `translateY(${(1 - ease(t, cue("endTitle") - 0.1, 0.5)) * 40}px)`;
  $("end").querySelector("p").style.opacity = ease(t, cue("endSub") - 0.05, 0.4);
  $("end").querySelector("p").style.transform = `translateY(${(1 - ease(t, cue("endSub") - 0.05, 0.4)) * 30}px)`;
  const pk = pop(t, cue("play") - 0.1, 0.55);
  style("play", { opacity: clamp(pk * 1.5), transform: `scale(${(0.5 + 0.5 * pk) * (1 + 0.03 * Math.sin(Math.max(0, t - cue("playEnd")) * 8))})` });

  // Sous-titres mot à mot (pas pendant l'accroche, qui est déjà écrite en grand).
  const groups = [];
  let g = [];
  for (const w of WORDS) {
    if (w.s < T.logo) continue;
    g.push(w);
    if (g.length >= 4 || w.eol || /[.,?:]$/.test(w.w)) {
      groups.push(g);
      g = [];
    }
  }
  if (g.length) groups.push(g);
  const capGroup = groups.find((gr, i) => t >= gr[0].s - 0.1 && t < (groups[i + 1]?.[0].s ?? END) - 0.1);
  const onGreen = green > 0.5;
  $("cap").innerHTML = capGroup && !inHook
    ? `<div>${capGroup.map((w) => {
        const active = t >= w.s - 0.05 && t < w.e + 0.08;
        const said = t >= w.s - 0.05;
        return `<span class="${active ? "on" : ""}" style="opacity:${said ? 1 : 0.35}">${w.w}</span>`;
      }).join(" ")}</div>`
    : "";
  $("cap").className = onGreen ? "green" : "";
}
window.render = render;
window.cue = cue;
