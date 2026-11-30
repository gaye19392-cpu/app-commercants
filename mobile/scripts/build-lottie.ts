/**
 * Génère les animations Lottie de l'application (assets/animations/*.json) à partir de
 * design/tokens.json : mêmes couleurs, durées et courbes que le reste du design.
 * Usage : npm run lottie
 *
 * Ces fichiers sont des points de départ : un motion designer peut les remplacer par un
 * export LottieFiles Creator ou After Effects (Bodymovin) du même nom, sans toucher au code
 * (voir design/motion/README.md). Un fichier remplacé à la main n'est jamais écrasé : seuls
 * les fichiers marqués `meta.g = GENERATOR` sont régénérés. `npm run lottie -- --force`
 * réécrit tout.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { tokens } from "../src/theme/tokens";

const FPS = 60;
const SIZE = 512;
const frames = (ms: number) => Math.round((ms / 1000) * FPS);

/** Couleur « #RRGGBB » → [r, g, b, 1] (0 à 1), format Lottie. */
function rgba(hex: string): [number, number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, 1];
}

type Bezier = readonly [number, number, number, number];
/** Clé d'animation avec la courbe des tokens (o = sortie de la clé, i = entrée de la suivante). */
function key(t: number, s: number[], ease: Bezier = tokens.motion.easing.standard) {
  return { t, s, o: { x: [ease[0]], y: [ease[1]] }, i: { x: [ease[2]], y: [ease[3]] } };
}
const animated = (...keys: ReturnType<typeof key>[]) => ({ a: 1, k: [...keys.slice(0, -1), { t: keys.at(-1)!.t, s: keys.at(-1)!.s }] });
const value = (k: unknown) => ({ a: 0, k });

function transform(opts: { p?: unknown; s?: unknown; o?: unknown; r?: unknown } = {}) {
  return {
    o: opts.o ?? value(100),
    r: opts.r ?? value(0),
    p: opts.p ?? value([SIZE / 2, SIZE / 2, 0]),
    a: value([0, 0, 0]),
    s: opts.s ?? value([100, 100, 100]),
  };
}
const groupTransform = { ty: "tr", p: value([0, 0]), a: value([0, 0]), s: value([100, 100]), r: value(0), o: value(100) };

function layer(ind: number, nm: string, shapes: unknown[], ks: ReturnType<typeof transform>, ip: number, op: number) {
  return { ddd: 0, ind, ty: 4, nm, sr: 1, ks, ao: 0, shapes, ip, op, st: 0, bm: 0 };
}

const GENERATOR = "mon-commerce/build-lottie";

function lottie(nm: string, durationMs: number, layers: unknown[]) {
  return { v: "5.12.0", meta: { g: GENERATOR }, fr: FPS, ip: 0, op: frames(durationMs), w: SIZE, h: SIZE, nm, ddd: 0, assets: [], layers };
}

const { color, motion } = tokens;
const primary = rgba(color.light.primary);
const white = rgba(color.light.onPrimary);
const accent = rgba(color.light.accent);
const total = motion.duration.celebrate;
const end = frames(total);

/** Succès : disque vert qui rebondit, coche blanche qui se dessine, onde qui s'élargit. */
function success() {
  const pop = frames(motion.duration.slow);
  const draw = frames(motion.duration.slow);
  const disc = layer(
    3,
    "disque",
    [{ ty: "gr", nm: "disque", it: [{ ty: "el", p: value([0, 0]), s: value([300, 300]) }, { ty: "fl", c: value(primary), o: value(100) }, groupTransform] }],
    transform({ s: animated(key(0, [0, 0, 100], motion.easing.emphasized), key(pop, [100, 100, 100])) }),
    0,
    end,
  );
  const check = layer(
    1,
    "coche",
    [
      {
        ty: "gr",
        nm: "coche",
        it: [
          { ty: "sh", ks: value({ c: false, v: [[-62, 4], [-18, 48], [70, -46]], i: [[0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0]] }) },
          { ty: "st", c: value(white), o: value(100), w: value(34), lc: 2, lj: 2 },
          { ty: "tm", s: value(0), e: animated(key(pop - 4, [0], motion.easing.enter), key(pop - 4 + draw, [100])), o: value(0), m: 1 },
          groupTransform,
        ],
      },
    ],
    transform(),
    0,
    end,
  );
  const ring = layer(
    2,
    "onde",
    [{ ty: "gr", nm: "onde", it: [{ ty: "el", p: value([0, 0]), s: value([300, 300]) }, { ty: "st", c: value(primary), o: value(100), w: value(10) }, groupTransform] }],
    transform({
      s: animated(key(pop - 6, [100, 100, 100], motion.easing.enter), key(pop + draw + 10, [160, 160, 100])),
      o: animated(key(pop - 6, [60]), key(pop + draw + 10, [0])),
    }),
    pop - 6,
    end,
  );
  return lottie("succes", total, [check, ring, disc]);
}

/** Badge : étoile orange qui tourne et rebondit, quatre éclats qui partent en croix. */
function badge() {
  const pop = frames(motion.duration.slow);
  const star = layer(
    5,
    "etoile",
    [
      {
        ty: "gr",
        nm: "etoile",
        it: [
          { ty: "sr", sy: 1, d: 1, pt: value(5), p: value([0, 0]), r: value(0), ir: value(70), is: value(0), or: value(160), os: value(0) },
          { ty: "fl", c: value(accent), o: value(100) },
          groupTransform,
        ],
      },
    ],
    transform({
      s: animated(key(0, [0, 0, 100], motion.easing.emphasized), key(pop, [100, 100, 100])),
      r: animated(key(0, [-90], motion.easing.enter), key(pop + 6, [0])),
    }),
    0,
    end,
  );
  const sparks = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const).map(([dx, dy], i) =>
    layer(
      i + 1,
      `eclat ${i + 1}`,
      [{ ty: "gr", nm: "eclat", it: [{ ty: "el", p: value([0, 0]), s: value([28, 28]) }, { ty: "fl", c: value(i % 2 ? primary : accent), o: value(100) }, groupTransform] }],
      transform({
        p: animated(
          key(pop - 4, [SIZE / 2 + dx * 120, SIZE / 2 + dy * 120, 0], motion.easing.enter),
          key(pop + 24, [SIZE / 2 + dx * 220, SIZE / 2 + dy * 220, 0]),
        ),
        o: animated(key(pop + 8, [100]), key(pop + 28, [0])),
      }),
      pop - 4,
      end,
    ),
  );
  return lottie("badge", total, [...sparks, star]);
}

const out = resolve(import.meta.dirname, "../assets/animations");
const force = process.argv.includes("--force");

/** Vrai si le fichier a été remplacé par une animation faite à la main. */
function handmade(file: string): boolean {
  if (!existsSync(file)) return false;
  try {
    return (JSON.parse(readFileSync(file, "utf8")) as { meta?: { g?: string } }).meta?.g !== GENERATOR;
  } catch {
    return false;
  }
}

for (const [name, data] of Object.entries({ success: success(), badge: badge() })) {
  const file = resolve(out, `${name}.json`);
  if (!force && handmade(file)) {
    console.log(`assets/animations/${name}.json : animation faite à la main, conservée (--force pour la remplacer)`);
    continue;
  }
  writeFileSync(file, JSON.stringify(data));
  console.log(`assets/animations/${name}.json`);
}
