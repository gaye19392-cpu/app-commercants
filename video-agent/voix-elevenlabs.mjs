/**
 * Voix off d'une vidéo avec ElevenLabs, sur VOTRE ordinateur (la clé ne quitte pas le PC).
 *
 * 1. Créez le fichier video-agent/.env avec une ligne :  ELEVENLABS_API_KEY=votre_clé
 *    (ce fichier n'est jamais envoyé sur GitHub : .env est ignoré par git).
 * 2. Depuis le dossier app-commercants :
 *      node video-agent/voix-elevenlabs.mjs --list            liste les voix de votre compte
 *      node video-agent/voix-elevenlabs.mjs                   génère avec la voix par défaut
 *      node video-agent/voix-elevenlabs.mjs --voice <id>      génère avec une autre voix
 * 3. Résultat : video-agent/takes/promo-mon-commerce/voix.mp3 et voix-timings.json
 *    (le moment exact de chaque lettre, pour les sous-titres mot à mot).
 *
 * Texte : video-agent/scripts/promo-mon-commerce.md (entre les deux lignes « --- »).
 * Node 18 ou plus récent, aucune installation.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const API = process.env.ELEVENLABS_BASE_URL ?? "https://api.elevenlabs.io";
const SLUG = "promo-mon-commerce";
// Voix par défaut : « Sarah », voix standard disponible sur tous les comptes, y compris gratuits.
const DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL";

function apiKey() {
  if (process.env.ELEVENLABS_API_KEY) return process.env.ELEVENLABS_API_KEY.trim();
  for (const file of [join(HERE, ".env"), resolve(HERE, "../.env")]) {
    if (!existsSync(file)) continue;
    const line = readFileSync(file, "utf8").split(/\r?\n/).find((l) => /^\s*(ELEVENLABS_API_KEY|ELEVEN_KEY)\s*=/.test(l));
    if (line) return line.split("=").slice(1).join("=").trim().replace(/^["']|["']$/g, "");
  }
  console.error("Clé introuvable. Créez video-agent/.env avec la ligne : ELEVENLABS_API_KEY=votre_clé");
  process.exit(1);
}

function scriptText() {
  const md = readFileSync(join(HERE, "scripts", `${SLUG}.md`), "utf8");
  const parts = md.split(/^---\s*$/m);
  if (parts.length < 3) throw new Error("Texte introuvable entre les lignes --- du script.");
  return parts[1].trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join("\n");
}

async function call(path, init = {}) {
  const res = await fetch(`${API}${path}`, { ...init, headers: { "xi-api-key": apiKey(), ...(init.headers ?? {}) } });
  if (!res.ok) {
    const body = await res.text();
    const hint = { 401: "clé refusée : vérifiez-la dans video-agent/.env", 402: "crédits épuisés sur votre compte ElevenLabs", 429: "trop de demandes : réessayez dans une minute" }[res.status] ?? "";
    let reason = body.slice(0, 300);
    try {
      const d = JSON.parse(body).detail;
      reason = typeof d === "string" ? d : `${d?.status ?? d?.code ?? ""} : ${d?.message ?? ""}`;
    } catch {}
    const key = apiKey();
    // Jamais la clé elle-même : seulement son début et sa longueur, pour repérer une erreur de copie.
    console.error(`ElevenLabs a répondu ${res.status}. ${hint}`);
    console.error(`Raison : ${reason}`);
    console.error(`Clé lue : commence par « ${key.slice(0, 3)} », ${key.length} caractères${/\s/.test(key) ? ", contient un espace !" : ""}`);
    process.exit(1);
  }
  return res.json();
}

const args = process.argv.slice(2);
if (args.includes("--list")) {
  const { voices } = await call("/v1/voices");
  for (const v of voices) console.log(`${v.voice_id}  ${v.name}  (${[v.labels?.gender, v.labels?.accent, v.category].filter(Boolean).join(", ")})`);
  process.exit(0);
}
const voice = args.includes("--voice") ? args[args.indexOf("--voice") + 1] : DEFAULT_VOICE;
if (!voice) throw new Error("Après --voice, indiquez l'identifiant de la voix (voir --list).");
const text = scriptText();
console.log(`Voix ${voice}, ${text.length} caractères…`);

const data = await call(`/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    text,
    // Le modèle multilingue reconnaît le français tout seul (language_code n'est accepté
    // que par les modèles Turbo / Flash).
    model_id: "eleven_multilingual_v2",
    voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.2, use_speaker_boost: true, speed: 1.0 },
  }),
});

const out = join(HERE, "takes", SLUG);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "voix.mp3"), Buffer.from(data.audio_base64, "base64"));
writeFileSync(join(out, "voix-timings.json"), JSON.stringify({ voice, text, alignment: data.alignment ?? data.normalized_alignment }, null, 1));
const end = data.alignment?.character_end_times_seconds?.at(-1);
console.log(`OK : ${join(out, "voix.mp3")}${end ? ` (${end.toFixed(1)} s)` : ""}`);
console.log(`     ${join(out, "voix-timings.json")}`);
