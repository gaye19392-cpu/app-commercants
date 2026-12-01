/* Vidéo promo Mon Commerce : chaque image est une fonction du temps t (secondes).
 * Injecté dans la page par render.mjs avec WORDS (mots + temps), IMG (captures), LANG (textes et
 * repères de la langue, voir langs.mjs) et END (durée). */
/* global WORDS, IMG, LANG, END */
const GREEN = "#1B7F4C";
const CREAM = "#FBF8F3";
const ORANGE = "#E8870E";
const INK = "#1F2421";

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const prog = (t, a, b) => clamp((t - a) / (b - a));
const outCubic = (x) => 1 - Math.pow(1 - x, 3);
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

// Scènes : [début, fin, capture du téléphone, titre]
const T = Object.fromEntries(["logo", "vente", "benef", "dettes", "stock", "market", "offline", "last", "end"].map((k) => [k, cue(k)]));
const TX = LANG.text;
const SCREENS = [
  [T.vente, T.benef, "vente"],
  [T.benef, T.dettes, "accueil"],
  [T.dettes, T.stock, "dettes"],
  [T.stock, T.market, "stock"],
  [T.market, T.offline, "marketplace"],
  [T.offline, T.last, "accueil"],
  [T.last, T.end, "last"],
].map((s, i) => [...s, TX.titles[i]]);

function build() {
  document.body.innerHTML = `
  <div id="bg"></div>
  <div id="blob1" class="blob"></div><div id="blob2" class="blob"></div>
  <div id="hook"></div>
  <div id="logo"><img src="${IMG.icon}"><div>Mon Commerce</div></div>
  <div id="title"></div>
  <div id="phone">${SCREENS.map((s, i) => `<img id="scr${i}" src="${IMG[s[2]]}">`).join("")}</div>
  <div id="chips">${TX.chips.map((c, i) => `<div id="chip${i}" class="chip">${c}</div>`).join("")}</div>
  <div id="counter"><small>${TX.counter}</small><b id="count">0 F</b></div>
  <div id="wa"><div class="wah">WhatsApp</div>${TX.wa}</div>
  <div id="alert">${TX.alert}</div>
  <div id="pin"><svg viewBox="0 0 24 24" width="46" height="46"><path fill="#fff" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>${TX.pin}</div>
  <div id="offline"><svg viewBox="0 0 24 24" width="56" height="56" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"><path d="M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5.2-2.8M19 12.9a10 10 0 0 0-2.2-1.6M1.5 9a15 15 0 0 1 4.7-3M22.5 9A15 15 0 0 0 11 5.1"/><circle cx="12" cy="20" r="1" fill="#fff"/></svg>${TX.offline}</div>
  <div id="langs"><span>${TX.langs[0]}</span><span>${TX.langs[1]}</span></div>
  <div id="end">
    <img src="${IMG.icon}">
    <h1>Mon Commerce</h1>
    <p>${TX.endSub}</p>
    <div id="play"><svg viewBox="0 0 24 24" width="54" height="54"><path d="M4 2.5v19l10.5-9.5z" fill="#34A853"/><path d="M4 2.5l10.5 10L18 9 5.3 1.9z" fill="#4285F4" opacity=".9"/><path d="M4 21.5l10.5-9 3.5 3.5-12.7 7.1z" fill="#EA4335" opacity=".9"/><path d="M18 9l3.4 2c.8.5.8 1.5 0 2L18 15l-3.5-2.5z" fill="#FBBC04"/></svg><span><small>${TX.playSmall}</small>Google Play</span></div>
  </div>
  <div id="cap"></div>`;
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

  // 2. Logo.
  const lg = life(t, T.logo, T.vente - 0.25, 0.4);
  style("logo", { opacity: lg, transform: `translate(-50%, -50%) scale(${0.6 + 0.4 * pop(t, T.logo, 0.55)})` });

  // 3. Téléphone et titres.
  const phoneIn = pop(t, T.vente, 0.7) * (1 - ease(t, T.end - 0.1, 0.4));
  style("phone", { opacity: clamp(phoneIn * 1.3), transform: `translate(-50%, ${(1 - phoneIn) * 500}px) rotate(${(1 - phoneIn) * -6}deg)` });
  let title = "";
  let titleK = 0;
  SCREENS.forEach(([a, b, , label], i) => {
    const k = ease(t, a, 0.4);
    const out = ease(t, b, 0.4);
    const visible = i === 0 ? 1 : k;
    style(`scr${i}`, { opacity: i === SCREENS.length - 1 ? visible : visible * (1 - out), transform: `translateY(${(1 - visible) * 120}px) scale(${1.04 - 0.04 * visible})` });
    if (t >= a && t < b) {
      title = label;
      titleK = pop(t, a, 0.5);
    }
  });
  $("title").textContent = title;
  style("title", { opacity: clamp(titleK * 1.5) * (inEnd ? 0 : 1), transform: `translate(-50%, ${(1 - titleK) * -30}px)` });

  // Moyens de paiement, au mot près.
  [0, 1, 2, 3].forEach((i) => {
    const k = pop(t, cue(`chip${i}`) - 0.05, 0.45) * (1 - ease(t, T.benef - 0.2, 0.3));
    style(`chip${i}`, { opacity: clamp(k * 1.5), transform: `scale(${0.4 + 0.6 * k})` });
  });
  // Compteur du bénéfice.
  const ck = pop(t, cue("counter") - 0.1, 0.5) * (1 - ease(t, T.dettes - 0.2, 0.3));
  style("counter", { opacity: clamp(ck * 1.5), transform: `translateX(-50%) scale(${0.6 + 0.4 * ck})` });
  $("count").textContent = `${Math.round(18500 * outCubic(prog(t, cue("counter"), cue("counterEnd")))).toLocaleString("fr-FR").replace(/ /g, " ")} F`;
  // Rappel WhatsApp.
  const wa = pop(t, cue("wa") - 0.1, 0.55) * (1 - ease(t, T.stock - 0.2, 0.3));
  style("wa", { opacity: clamp(wa * 1.5), transform: `translate(${(1 - wa) * 300}px, ${(1 - wa) * 60}px) scale(${0.7 + 0.3 * wa})` });
  // Alerte de stock qui pulse.
  const al = pop(t, cue("alert"), 0.45) * (1 - ease(t, T.market - 0.2, 0.3));
  style("alert", { opacity: clamp(al * 1.5), transform: `scale(${(0.5 + 0.5 * al) * (1 + 0.05 * Math.sin(t * 12))})` });
  const pn = pop(t, cue("pin") - 0.1, 0.45) * (1 - ease(t, T.offline - 0.2, 0.3));
  style("pin", { opacity: clamp(pn * 1.5), transform: `translateY(${(1 - pn) * 60}px)` });
  const of = pop(t, cue("off") - 0.1, 0.45) * (1 - ease(t, T.last, 0.3));
  style("offline", { opacity: clamp(of * 1.5), transform: `scale(${0.5 + 0.5 * of})` });
  const lw = pop(t, cue("lang1") - 0.05, 0.45) * (1 - ease(t, T.end - 0.1, 0.3));
  style("langs", { opacity: clamp(lw * 1.5), transform: `translateX(-50%) scale(${0.6 + 0.4 * lw})` });
  const lws = $("langs").children;
  lws[1].style.opacity = clamp(pop(t, cue("lang2"), 0.4) * 1.5);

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
  const cur = groups.find((gr, i) => t >= gr[0].s - 0.1 && t < (groups[i + 1]?.[0].s ?? END) - 0.1);
  const onGreen = green > 0.5;
  $("cap").innerHTML = cur && !inHook
    ? cur.map((w) => {
        const active = t >= w.s - 0.05 && t < w.e + 0.08;
        const said = t >= w.s - 0.05;
        return `<span class="${active ? "on" : ""}" style="opacity:${said ? 1 : 0.35}">${w.w}</span>`;
      }).join(" ")
    : "";
  style("cap", { color: onGreen ? "#fff" : INK });
}
window.render = render;
window.cue = cue;
