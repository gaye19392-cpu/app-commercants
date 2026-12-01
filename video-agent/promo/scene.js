/* Vidéo promo Mon Commerce, version 3 : chaque image est une fonction du temps t (secondes).
 * Injecté par render.mjs : WORDS (mots + temps), IMG (étapes de l'application), BOXES (position des
 * boutons), LANG (textes et repères, voir langs.mjs), END (durée).
 *
 * Langage visuel : texte qui sort du flou, raccords en flou de vitesse, cartes « verre » qui sortent
 * du téléphone avec flou de profondeur, interface qui réagit (interrupteurs, compteurs), alternance
 * vert nuit / crème, caméra qui avance doucement en permanence. */
/* global WORDS, IMG, BOXES, LANG, END */
const GREEN = "#1B7F4C";
const ORANGE = "#E8870E";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const outCubic = (x) => 1 - Math.pow(1 - x, 3);
const inCubic = (x) => x * x * x;
const inOutCubic = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const outBack = (x) => {
  const c = 1.5;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};
const ease = (t, a, d = 0.45) => outCubic(prog(t, a, a + d));
const pop = (t, a, d = 0.5) => outBack(prog(t, a, a + d));
const lerp = (a, b, k) => a + (b - a) * k;
const fmt = (n) => Math.round(n).toLocaleString("fr-FR").replace(/ | /g, " ");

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
/** Mot qui sort du flou : opacité, flou et glissement selon k (0 → 1). */
const blurIn = (k, dx = -40) => `opacity:${clamp(k * 1.3)};filter:blur(${(1 - k) * 18}px);transform:translateX(${(1 - k) * dx}px)`;

// ---------------------------------------------------------------- Scènes
const T = Object.fromEntries(["logo", "vente", "benef", "dettes", "stock", "market", "offline", "last", "end"].map((k) => [k, cue(k)]));
const TX = LANG.text;
// dark : vert nuit ; sinon crème. phone : le téléphone est à l'image. title : pastille du haut.
const SCENES = [
  { id: "hook", a: 0, b: T.logo, dark: true },
  { id: "logo", a: T.logo, b: T.vente, dark: true },
  { id: "vente", a: T.vente, b: T.benef, phone: true, title: TX.titles[0] },
  { id: "benef", a: T.benef, b: T.dettes, dark: true, phone: true, title: TX.titles[1] },
  { id: "dettes", a: T.dettes, b: T.stock, phone: true, title: TX.titles[2] },
  { id: "stock", a: T.stock, b: T.market, dark: true, phone: true, title: TX.titles[3] },
  { id: "market", a: T.market, b: T.offline, phone: true, title: TX.titles[4] },
  { id: "toggles", a: T.offline, b: T.last, dark: true, title: TX.titles[5] },
  { id: "last", a: T.last, b: T.end, phone: true, title: TX.titles[6] },
  { id: "end", a: T.end, b: END + 1, dark: true },
];
const sceneAt = (t) => SCENES.find((s) => t >= s.a && t < s.b) ?? SCENES.at(-1);
// Raccords en flou de vitesse : l'image file vers la gauche, la suivante arrive de la droite.
const WHIP_IN = 0.2;
const WHIP_OUT = 0.26;
function whip(t) {
  for (const s of SCENES.slice(1)) {
    if (t >= s.a - WHIP_IN && t < s.a) return { k: inCubic(prog(t, s.a - WHIP_IN, s.a)), dir: -1 };
    if (t >= s.a && t < s.a + WHIP_OUT) return { k: 1 - outCubic(prog(t, s.a, s.a + WHIP_OUT)), dir: 1 };
  }
  return { k: 0, dir: 0 };
}

// ---------------------------------------------------------------- Téléphone « vivant »
// Coordonnées dans l'application : px CSS d'un écran 360x640 (BOXES vient de la capture).
const B = Object.assign({}, BOXES, {
  // Corrigés à la main : la capture voit aussi les onglets cachés derrière l'onglet affiché.
  debts_total: { x: 180, y: 138, w: 328, h: 128 },
  debt_awa: { x: 180, y: 347 },
  stock_alert: { x: 180, y: 124, w: 328, h: 72 },
  home_card: { x: 180, y: 118, w: 328, h: 104 },
});
const PW = 568; // largeur de l'écran du téléphone dans la vidéo
const K = PW / 360; // px de la vidéo par px de l'application
const CX = 540;
const CY = 835;

const digits = [0.35, 0.65, 0.95, 1.25].map((o) => T.vente + 0.2 + o);
const tapEsp = cue("chip0");
const tapWave = cue("chip1");
const tapOm = cue("chip2");
const pointCredit = cue("chip3");
const tapSave = Math.min(pointCredit + 0.45, T.benef - 0.55);
const tapAwa = cue("awaTap") - 0.15;
const tapWa = cue("wa") - 0.05;
const flip = cue("lang2");
// Étapes de l'écran : « tap » change aussitôt, « push » glisse comme une navigation, « flip »
// retourne le téléphone. Aux changements de scène, le flou de vitesse cache le changement.
const SEQ = [
  [T.vente, "vente-0", "tap"],
  ...digits.map((d, i) => [d + 0.05, `vente-${i + 1}`, "tap"]),
  [tapWave + 0.05, "vente-wave", "tap"],
  [tapOm + 0.05, "vente-om", "tap"],
  [tapSave + 0.08, "vente-ok", "tap"],
  [T.benef, "accueil", "tap"],
  [T.dettes, "dettes", "tap"],
  [tapAwa + 0.12, "client", "push"],
  [T.stock, "stock", "tap"],
  [T.market, "marketplace-haut", "tap"],
  [T.last, "accueil", "tap"],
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
const GROUPS = [TAPS.slice(0, 9), TAPS.slice(9, 10), TAPS.slice(10, 11)];
const SCROLL = { a: T.market + 0.7, b: T.offline - 0.4, max: (1400 - 640) * K };

// Caméra : à partir de t, zoom s centré sur le point (x, y) de l'écran, atteint en d secondes
// (d très court aux changements de scène, cachés par le flou de vitesse).
const cam = (t, s, x, y, d = 0.55) => ({ t, s, x, y, d });
const CAM = [
  cam(0, 1.12, 180, 400, 0.01),
  cam(tapEsp - 0.1, 1.6, 180, 284, 0.35),
  cam(pointCredit + 0.05, 1.2, 180, 470, 0.4),
  cam(T.benef, 1, 180, 330, 0.01),
  cam(T.dettes, 1.05, 180, 330, 0.01),
  cam(tapAwa + 0.25, 1.45, 180, 350, 0.55),
  cam(T.stock, 1, 180, 330, 0.01),
  cam(T.market, 1, 180, 320, 0.01),
  cam(T.last, 1, 180, 320, 0.01),
];
function camera(t) {
  let v = { s: 1, x: 180, y: 320 };
  for (const k of CAM) {
    if (t < k.t) break;
    const e = inOutCubic(prog(t, k.t, k.t + k.d));
    v = { s: lerp(v.s, k.s, e), x: lerp(v.x, k.x, e), y: lerp(v.y, k.y, e) };
  }
  return v;
}
const toPage = (c, x, y) => ({ X: CX + (x - c.x) * K * c.s, Y: CY + (y - c.y) * K * c.s });

// Cartes « verre » qui sortent du téléphone : from = zone de l'écran, a/b = apparition/retour.
const CARDS = [
  // Courte : entre le dernier chiffre tapé et le choix du moyen de paiement.
  { id: "cAmount", a: digits[3] + 0.06, b: Math.max(digits[3] + 0.5, tapEsp - 0.2), from: B.amount, label: TX.amount, value: () => "2 500 F" },
  {
    id: "cProfit", a: cue("counter") - 0.1, b: T.dettes - 0.3, from: B.home_card, label: TX.counter, dark: true,
    value: (t) => `${fmt(18500 * outCubic(prog(t, cue("counter"), cue("counterEnd"))))} F`,
  },
  {
    id: "cDebts", a: T.dettes + 0.25, b: cue("debtsOut") - 0.1, from: B.debts_total, label: TX.debts,
    value: (t) => `${fmt(65000 * outCubic(prog(t, T.dettes + 0.35, cue("debtsOut") - 0.4)))} F`,
  },
  {
    id: "cStock", a: cue("alert") - 0.15, b: T.market - 0.3, from: B.stock_alert, label: "", dark: true, warn: true,
    value: (t) => TX.stock.replace("{n}", String(Math.round(3 * outCubic(prog(t, cue("alert"), cue("alert") + 0.6))))),
  },
];

// ---------------------------------------------------------------- Construction de la page
const LOGO = (id) => `<div id="${id}" class="logo"><div class="mark"><div class="m">M</div><div class="bar"></div></div><div class="word"></div></div>`;
function build() {
  document.body.innerHTML = `
  <svg width="0" height="0" style="position:absolute"><filter id="mb" x="-30%" y="0" width="160%" height="100%"><feGaussianBlur id="mbg" stdDeviation="0 0"/></filter></svg>
  <div id="world">
    <div id="bg"><div id="glow1" class="glow"></div><div id="glow2" class="glow"></div>
      <svg id="swirl" viewBox="0 0 1080 1920">${[0, 1, 2, 3, 4, 5].map((i) => `<ellipse cx="${300 + i * 90}" cy="${700 + i * 60}" rx="${900 - i * 70}" ry="${520 - i * 40}" />`).join("")}</svg>
    </div>
    <div id="hookA" class="hook"></div><div id="hookB" class="hook"></div>
    <div id="tags">${TX.tags.map((x, i) => `<span id="tag${i}">${x}<i></i></span>`).join("")}</div>
    ${LOGO("logo")}
    <div id="phone"><div id="screen">${SEQ.map(([, img], i) => `<img id="seq${i}" src="${IMG[img]}"${img === "marketplace-haut" ? ' class="tall"' : ""}>`).join("")}</div></div>
    ${CARDS.map((c) => `<div id="${c.id}" class="glass card${c.dark ? " dark" : ""}${c.warn ? " warn" : ""}">${c.warn ? '<span class="ico">⚠</span>' : ""}<div>${c.label ? `<small>${c.label}</small>` : ""}<b></b></div></div>`).join("")}
    <div id="plus">+ 2 500 F</div>
    <div id="wa" class="glass"><div class="wah">WhatsApp</div><div>${TX.wa}</div></div>
    <div id="pin"><svg viewBox="0 0 24 24" width="46" height="46"><path fill="#fff" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>${TX.pin}</div>
    <div id="toggles" class="glass dark">${TX.toggles.map((x, i) => `<div class="row"><span class="n">${i + 1}</span><span class="lbl">${x}</span><span class="sw" id="sw${i}"><i></i></span></div>`).join("")}</div>
    <div id="langs"><span>${TX.langs[0]}</span><span>${TX.langs[1]}</span></div>
    <div id="ripple"></div><div id="finger"></div>
    <div id="title"></div>
    <div id="end">${LOGO("endLogo")}<p id="endSub"></p><div id="endLine"></div>
      <div id="play" class="glass dark"><svg viewBox="0 0 24 24" width="54" height="54"><path d="M4 2.5v19l10.5-9.5z" fill="#34A853"/><path d="M4 2.5l10.5 10L18 9 5.3 1.9z" fill="#4285F4" opacity=".9"/><path d="M4 21.5l10.5-9 3.5 3.5-12.7 7.1z" fill="#EA4335" opacity=".9"/><path d="M18 9l3.4 2c.8.5.8 1.5 0 2L18 15l-3.5-2.5z" fill="#FBBC04"/></svg><span><small>${TX.playSmall}</small>Google Play</span></div>
    </div>
  </div>
  <div id="streaks"></div>
  <div id="cap"></div>`;
}

/** Logo qui se construit à partir de t0 : carré flou → net, M qui monte, trait orange qui file,
 *  puis « Mon Commerce » lettre par lettre (à partir de tw). */
function logo(id, t, t0, tw, size) {
  const el = $(id);
  const k = ease(t, t0, 0.5);
  const mark = el.querySelector(".mark");
  mark.style.cssText = `width:${size}px;height:${size}px;border-radius:${size * 0.24}px;opacity:${clamp(k * 1.5)};filter:blur(${(1 - k) * 24}px);transform:scale(${0.6 + 0.4 * pop(t, t0, 0.6)})`;
  const m = ease(t, t0 + 0.2, 0.4);
  mark.querySelector(".m").style.cssText = `font-size:${size * 0.62}px;clip-path:inset(${(1 - m) * 100}% 0 0 0);transform:translateY(${(1 - m) * 20}px)`;
  mark.querySelector(".bar").style.cssText = `width:${size * 0.55 * ease(t, t0 + 0.45, 0.4)}px;height:${size * 0.075}px;bottom:${size * 0.16}px`;
  el.querySelector(".word").innerHTML = [..."Mon Commerce"]
    .map((ch, i) => `<span style="${blurIn(ease(t, tw + i * 0.035, 0.35), -20)}">${ch === " " ? "&nbsp;" : ch}</span>`)
    .join("");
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
    const done = i >= g.length;
    const from = done ? g.at(-1) : i === 0 ? { x: next.x + 90, y: next.y + 160 } : g[i - 1];
    const to = done ? { x: from.x + 90, y: from.y + 160 } : next;
    const leaveAt = done ? g.at(-1).t + 0.1 : i > 0 ? Math.max(g[i - 1].t + 0.08, next.t - 0.3) : next.t - 0.35;
    const k = inOutCubic(prog(t, leaveAt, done ? b : next.t - 0.04));
    const p = toPage(c, lerp(from.x, to.x, k), lerp(from.y, to.y, k));
    const vis = Math.min(prog(t, a, a + 0.2), 1 - prog(t, b - 0.2, b));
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
  const sc = sceneAt(t);
  const dark = sc.dark;
  document.body.className = dark ? "dark" : "light";

  // Caméra globale : elle avance doucement pendant toute la scène, et file pendant les raccords.
  const w = whip(t);
  const drift = 1 + 0.035 * prog(t, sc.a, sc.b);
  style("world", { transform: `translateX(${w.dir * w.k * 900}px) scale(${drift})`, filter: w.k > 0.01 ? "url(#mb)" : "none" });
  $("mbg").setAttribute("stdDeviation", `${(w.k * 90).toFixed(1)} 0`);
  style("streaks", { opacity: w.k * 0.9, transform: `translateX(${w.dir * (1 - w.k) * 300}px)` });

  // Fond : lueurs qui dérivent, et lignes courbes en vert nuit.
  style("glow1", { transform: `translate(${Math.sin(t * 0.4) * 80}px, ${Math.cos(t * 0.3) * 60}px)` });
  style("glow2", { transform: `translate(${Math.cos(t * 0.35) * 90}px, ${Math.sin(t * 0.45) * 70}px)` });
  style("swirl", { opacity: dark ? 1 : 0, transform: `rotate(${t * 1.5}deg) scale(1.1)` });

  // 1. Accroche : deux phrases qui sortent du flou, et des étiquettes barrées une par une.
  const hook = WORDS.filter((x) => x.s < T.logo);
  const split = LANG.hookSplit;
  const phaseB = hook[split].s - 0.15;
  const words = (list) =>
    list.map((x) => {
      const big = LANG.emph.includes(norm(x.w));
      return `<span style="${blurIn(ease(t, x.s - 0.08, 0.4))};${big ? `color:${ORANGE}` : ""}">${big ? x.w.toUpperCase() : x.w}</span>`;
    }).join(" ");
  const hA = 1 - ease(t, phaseB - 0.1, 0.25);
  $("hookA").innerHTML = words(hook.slice(0, split));
  style("hookA", { opacity: sc.id === "hook" ? hA : 0, filter: `blur(${(1 - hA) * 20}px)` });
  $("hookB").innerHTML = words(hook.slice(split));
  style("hookB", { opacity: sc.id === "hook" ? 1 : 0 });
  TX.tags.forEach((_, i) => {
    const k = ease(t, 0.25 + i * 0.25, 0.4);
    const strikeAt = hook[split + 2 + i]?.s ?? phaseB + 0.4 + i * 0.3;
    const st = ease(t, strikeAt, 0.3);
    style(`tag${i}`, { opacity: k * (1 - 0.55 * st), filter: `blur(${(1 - k) * 12}px)`, transform: `translateY(${(1 - k) * 20}px)` });
    $(`tag${i}`).querySelector("i").style.width = `${st * 100}%`;
  });
  style("tags", { opacity: sc.id === "hook" ? 1 - ease(t, T.logo - 0.6, 0.3) : 0 });

  // 2. Logo qui se construit.
  style("logo", { opacity: sc.id === "logo" ? 1 : 0 });
  logo("logo", t, T.logo + 0.02, T.logo + 0.35, 250);

  // 3. Téléphone.
  const c = camera(t);
  const fk = prog(t, flip - 0.25, flip + 0.25);
  const angle = fk > 0 && fk < 1 ? (fk < 0.5 ? fk * 180 : (fk - 1) * 180) : 0;
  const center = toPage(c, 180, 320);
  // Flou de profondeur : le téléphone passe derrière quand une carte en sort.
  const cardVis = Math.max(0, ...CARDS.map((cd) => ease(t, cd.a, 0.4) * (1 - ease(t, cd.b, 0.35))));
  style("phone", {
    opacity: sc.phone ? 1 : 0,
    transform: `translate(${center.X}px, ${center.Y}px) perspective(2400px) rotateY(${angle}deg) scale(${c.s}) translate(-50%, -50%)`,
    filter: cardVis > 0.01 ? `blur(${cardVis * 7}px) brightness(${1 - 0.12 * cardVis})` : "none",
  });
  let cur = 0;
  SEQ.forEach(([ts], i) => (t >= ts ? (cur = i) : null));
  const [ts, , kind] = SEQ[cur];
  const nav = kind === "push" ? inOutCubic(prog(t, ts, ts + 0.35)) : 1;
  SEQ.forEach(([, img], i) => {
    const el = $(`seq${i}`);
    const on = i === cur || (i === cur - 1 && nav < 1);
    const tx = i === cur ? (1 - nav) * 100 : -nav * 30;
    const scroll = img === "marketplace-haut" ? -SCROLL.max * inOutCubic(prog(t, SCROLL.a, SCROLL.b)) : 0;
    el.style.opacity = on ? 1 : 0;
    el.style.zIndex = i === cur ? 2 : 1;
    el.style.transform = `translate(${on ? tx : 0}%, ${scroll}px)`;
  });
  if (sc.phone) finger(t, c);
  else {
    style("finger", { opacity: 0 });
    style("ripple", { opacity: 0 });
  }

  // Cartes « verre » : elles partent de leur zone dans l'écran et viennent flotter devant.
  for (const cd of CARDS) {
    const k = pop(t, cd.a, 0.65);
    const out = ease(t, cd.b, 0.35);
    const vis = sceneAt(cd.a).id === sc.id ? clamp(k * 1.6) * (1 - out) : 0;
    const start = toPage(c, cd.from.x, cd.from.y);
    const startScale = (cd.from.w * K * c.s) / 820;
    const x = lerp(start.X, 540, clamp(k));
    const y = lerp(start.Y, 640, clamp(k)) + Math.sin(t * 2.2) * 8;
    const s = lerp(startScale, 1, k) * (1 - 0.08 * out);
    style(cd.id, {
      opacity: vis,
      transform: `translate(${x}px, ${y}px) translate(-50%, -50%) perspective(1600px) rotateX(${(1 - clamp(k)) * 25 + 6}deg) rotateY(${Math.sin(t * 0.9) * 4}deg) scale(${s})`,
      filter: `blur(${out * 14}px)`,
    });
    if (vis > 0) $(cd.id).querySelector("b").textContent = cd.value(t);
  }
  const pl = pop(t, cue("counter") + 0.5, 0.5) * (1 - ease(t, T.dettes - 0.3, 0.3));
  style("plus", { opacity: sc.id === "benef" ? clamp(pl * 1.5) : 0, transform: `translate(700px, ${430 - 40 * ease(t, cue("counter") + 0.5, 1.2)}px) scale(${0.6 + 0.4 * pl})` });

  // Bulle WhatsApp, juste après l'appui sur le bouton.
  const wa = pop(t, tapWa + 0.25, 0.55) * (1 - ease(t, T.stock - 0.25, 0.3));
  style("wa", { opacity: sc.id === "dettes" ? clamp(wa * 1.5) : 0, transform: `translate(${(1 - wa) * 300 + 400}px, ${(1 - wa) * 60 + 820}px) scale(${0.7 + 0.3 * wa})`, filter: `blur(${(1 - clamp(wa)) * 12}px)` });
  const pn = pop(t, cue("pin") - 0.1, 0.45) * (1 - ease(t, T.offline - 0.3, 0.3));
  style("pin", { opacity: sc.id === "market" ? clamp(pn * 1.5) : 0, transform: `translateY(${(1 - pn) * 60}px)`, filter: `blur(${(1 - clamp(pn)) * 12}px)` });

  // 4. Interrupteurs : tout s'allume, puis « Sans internet » au mot près.
  const tg = ease(t, T.offline + 0.05, 0.4);
  style("toggles", { opacity: sc.id === "toggles" ? tg : 0, filter: `blur(${(1 - tg) * 18}px)`, transform: `translate(-50%, -50%) perspective(1600px) rotateX(${(1 - tg) * 20 + 4}deg) scale(${0.9 + 0.1 * tg})` });
  TX.toggles.forEach((_, i) => {
    const at = i < 4 ? T.offline + 0.35 + i * 0.16 : cue("off");
    const on = ease(t, at, 0.22);
    const sw = $(`sw${i}`);
    sw.style.background = `color-mix(in srgb, ${GREEN} ${on * 100}%, rgba(255,255,255,.18))`;
    sw.querySelector("i").style.transform = `translateX(${on * 52}px)`;
    sw.parentElement.style.opacity = 0.55 + 0.45 * on;
  });
  const lw = pop(t, cue("lang1") - 0.05, 0.45);
  style("langs", { opacity: sc.id === "last" ? clamp(lw * 1.5) : 0, transform: `translateX(-50%) scale(${0.6 + 0.4 * lw})`, filter: `blur(${(1 - clamp(lw)) * 12}px)` });
  $("langs").children[1].style.opacity = clamp(pop(t, cue("lang2"), 0.4) * 1.5);

  // Titre de la scène : il sort du flou.
  const tk = sc.title ? ease(t, sc.a + 0.05, 0.45) : 0;
  $("title").textContent = sc.title ?? "";
  style("title", { opacity: tk, filter: `blur(${(1 - tk) * 16}px)`, transform: `translate(-50%, ${(1 - tk) * -20}px)` });

  // 5. Fin : logo qui se construit, phrase qui sort du flou et trait qui se dessine.
  style("end", { opacity: sc.id === "end" ? 1 - ease(t, END - 0.35, 0.35) : 0 });
  logo("endLogo", t, T.end + 0.05, cue("endTitle") - 0.1, 300);
  const subAt = cue("endSub") - 0.05;
  $("endSub").innerHTML = TX.endSub.split(" ").map((x, i) => `<span style="${blurIn(ease(t, subAt + i * 0.12, 0.4))}">${x}</span>`).join(" ");
  style("endLine", { width: `${520 * inOutCubic(prog(t, subAt + 0.3, subAt + 1.1))}px` });
  const pk = pop(t, cue("play") - 0.1, 0.55);
  style("play", { opacity: clamp(pk * 1.5), filter: `blur(${(1 - clamp(pk)) * 14}px)`, transform: `scale(${(0.6 + 0.4 * pk) * (1 + 0.025 * Math.sin(Math.max(0, t - cue("playEnd")) * 8))})` });

  // Sous-titres mot à mot (pas pendant l'accroche, déjà écrite en grand).
  const groups = [];
  let g = [];
  for (const x of WORDS) {
    if (x.s < T.logo) continue;
    g.push(x);
    if (g.length >= 4 || x.eol || /[.,?:]$/.test(x.w)) {
      groups.push(g);
      g = [];
    }
  }
  if (g.length) groups.push(g);
  const capGroup = groups.find((gr, i) => t >= gr[0].s - 0.1 && t < (groups[i + 1]?.[0].s ?? END) - 0.1);
  $("cap").innerHTML = capGroup && sc.id !== "hook"
    ? `<div>${capGroup.map((x) => {
        const active = t >= x.s - 0.05 && t < x.e + 0.08;
        const said = t >= x.s - 0.05;
        return `<span class="${active ? "on" : ""}" style="opacity:${said ? 1 : 0.35}">${x.w}</span>`;
      }).join(" ")}</div>`
    : "";
}

/** Sons : souffle à chaque raccord, petit « pop » sur chaque carte, interrupteur, bouton final. */
function sfx() {
  return [
    ...SCENES.slice(1).map((s) => ["zhhh", s.a - 0.22, -19]),
    ...CARDS.map((cd) => ["pop-back", cd.a, -20]),
    ...TX.toggles.map((_, i) => ["pop-back", i < 4 ? T.offline + 0.35 + i * 0.16 : cue("off"), i < 4 ? -27 : -20]),
    ["pop-back", tapWa + 0.25, -20],
    ["pop-back", cue("play") - 0.1, -17],
  ];
}
window.render = render;
window.cue = cue;
window.sfx = sfx;
