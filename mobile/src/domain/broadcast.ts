/**
 * Messages groupés aux clients (promo, nouveauté, arrivage, fête).
 *
 * - Seuls les clients qui ont donné leur accord « promos » (distinct de l'accord pour les
 *   rappels de dette) et qui ont un numéro reçoivent un message.
 * - Le téléphone ouvre WhatsApp ou l'application SMS client par client : chaque client reçoit
 *   son message seul (jamais de groupe où les numéros se voient), le commerçant garde la main.
 * - Chaque message se termine par une ligne « STOP » : le client peut refuser à tout moment.
 */
export type Template = "promo" | "new" | "restock" | "holiday" | "free";
export type Channel = "whatsapp" | "sms";
export type Audience = "all" | "recent" | "away";
export type Recipient = { id: string; name: string; phone: string };

export const TEMPLATES: Template[] = ["promo", "new", "restock", "holiday", "free"];
/** Client « récent » : un achat dans les 30 derniers jours ; « à relancer » : rien depuis 60 jours. */
export const RECENT_DAYS = 30;
export const AWAY_DAYS = 60;
export const MAX_RECIPIENTS = 500;
export const MAX_MESSAGE = 700;
/** En dessous, on conseille d'attendre : trop de messages lassent les clients. */
export const MIN_DAYS_BETWEEN = 7;

export type CustomerForBroadcast = {
  id: string;
  name: string;
  phone: string | null;
  promoConsent: boolean;
  /** Dernier achat AAAA-MM-JJ (ou null si jamais). */
  lastVisit: string | null;
};

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

/** Clients qui peuvent recevoir un message, selon le groupe choisi (triés par nom). */
export function audienceOf(list: CustomerForBroadcast[], audience: Audience, today: string): Recipient[] {
  return list
    .filter((c) => c.promoConsent && c.phone && c.phone.replace(/\D/g, "").length >= 9)
    .filter((c) => {
      if (audience === "recent") return c.lastVisit != null && daysBetween(c.lastVisit, today) <= RECENT_DAYS;
      if (audience === "away") return c.lastVisit == null || daysBetween(c.lastVisit, today) >= AWAY_DAYS;
      return true;
    })
    .map((c) => ({ id: c.id, name: c.name.trim(), phone: c.phone! }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Clients avec un numéro mais sans accord : à demander à leur prochaine visite. */
export const withoutConsent = (list: CustomerForBroadcast[]) => list.filter((c) => !c.promoConsent && c.phone).length;

/** Nom pour « Bonjour … » : le nom tel qu'enregistré, raccourci s'il est très long. */
export const greetingName = (name: string) => {
  const n = name.trim().replace(/\s+/g, " ");
  return n.length <= 30 ? n : n.split(" ")[0];
};

/** Message final d'un client : salutation, texte, ligne STOP. */
export function personalMessage(body: string, opts: { greeting: string | null; stop: string }): string {
  return [opts.greeting, body.trim(), opts.stop].filter(Boolean).join("\n\n");
}

export type MessageError = "message_required" | "message_too_long" | "no_recipient" | "too_many";

export function messageError(body: string, recipients: number): MessageError | null {
  if (!body.trim()) return "message_required";
  if (body.length > MAX_MESSAGE) return "message_too_long";
  if (recipients === 0) return "no_recipient";
  if (recipients > MAX_RECIPIENTS) return "too_many";
  return null;
}

// Alphabet GSM 7 bits : au-delà (emoji, certains accents), le SMS passe à 70 caractères.
const GSM = new Set(
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà",
);
const GSM_EXT = new Set("^{}\\[~]|€");

/** Nombre de SMS facturés pour ce texte (1 SMS = 160 caractères simples, ou 70 avec accents rares). */
export function smsParts(text: string): number {
  const chars = Array.from(text);
  const gsm = chars.every((c) => GSM.has(c) || GSM_EXT.has(c));
  const length = gsm ? chars.reduce((n, c) => n + (GSM_EXT.has(c) ? 2 : 1), 0) : chars.length;
  if (length === 0) return 0;
  const [single, multi] = gsm ? [160, 153] : [70, 67];
  return length <= single ? 1 : Math.ceil(length / multi);
}

// Caractères hors alphabet SMS courants en français, remplacés par leur équivalent simple.
const SMS_SWAP: Record<string, string> = {
  "\u00A0": " ", "\u202F": " ", "\u2009": " ", "’": "'", "‘": "'", "«": '"', "»": '"', "“": '"', "”": '"',
  "…": "...", "–": "-", "—": "-", "−": "-", "â": "a", "ê": "e", "ë": "e", "î": "i", "ï": "i", "ô": "o", "û": "u",
  "ç": "c", "À": "A", "Â": "A", "È": "E", "Ê": "E", "Î": "I", "Ô": "O", "Û": "U", "Œ": "OE", "œ": "oe",
};

/**
 * Texte d'un SMS : espaces des montants, apostrophes et accents rares remplacés, pour rester
 * dans l'alphabet simple (160 caractères par SMS au lieu de 70).
 */
export const smsText = (text: string) => Array.from(text.normalize("NFC"), (c) => SMS_SWAP[c] ?? c).join("");

/** Numéro pour wa.me : chiffres, indicatif du Sénégal ajouté aux numéros locaux. */
export const waNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 9 ? `221${digits}` : digits;
};

export const whatsappUrl = (phone: string, text: string) => `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`;

export const smsUrl = (phone: string, text: string, ios: boolean) =>
  `sms:${phone.replace(/[^\d+]/g, "")}${ios ? "&" : "?"}body=${encodeURIComponent(text)}`;

export const parseRecipients = (json: string): Recipient[] => {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((r): r is Recipient => !!r && typeof r.id === "string" && typeof r.phone === "string") : [];
  } catch {
    return [];
  }
};

export const parseSent = (json: string): string[] => {
  try {
    const v: unknown = JSON.parse(json);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};

/** Prochain client à servir (ordre de la liste), ou null si tout le monde l'a reçu. */
export const nextRecipient = (recipients: Recipient[], sent: string[]) => recipients.find((r) => !sent.includes(r.id)) ?? null;

/** Jours depuis le dernier message groupé, pour conseiller d'espacer. */
export function daysSinceLast(createdAt: string[], today: string): number | null {
  if (createdAt.length === 0) return null;
  const last = createdAt.reduce((a, b) => (a > b ? a : b));
  return Math.max(0, daysBetween(last, today));
}

/** Variables d'un modèle : produit choisi (prix promo s'il y en a une) et lien de la boutique. */
export type TemplateVars = {
  shop: string;
  product: string | null;
  price: string | null;
  oldPrice: string | null;
  until: string | null;
  url: string | null;
};

type T = (key: string, vars?: Record<string, string>) => string;

/** Texte de départ du modèle, que le commerçant peut ensuite modifier. */
export function templateBody(template: Template, v: TemplateVars, t: T): string {
  if (template === "free") return "";
  const base = (() => {
    if (template === "holiday") return t("broadcast.tpl_holiday", { shop: v.shop });
    if (!v.product) return t(`broadcast.tpl_${template}_any`, { shop: v.shop });
    if (template === "promo" && v.price && v.oldPrice) {
      const until = v.until ? t("broadcast.tpl_until", { date: v.until }) : "";
      return t("broadcast.tpl_promo", { shop: v.shop, product: v.product, price: v.price, old: v.oldPrice, until });
    }
    const price = v.price ? t("broadcast.tpl_price", { price: v.price }) : "";
    return t(`broadcast.tpl_${template === "promo" ? "new" : template}`, { shop: v.shop, product: v.product, price });
  })();
  return v.url ? `${base}\n${t("broadcast.tpl_link", { url: v.url })}` : base;
}

/** Jours pendant lesquels on compte les clients revenus acheter après un message. */
export const EFFECT_DAYS = 7;

export type CampaignEffect = {
  /** Clients à qui le message a été envoyé. */
  reached: number;
  /** Parmi eux, ceux revenus acheter dans les 7 jours. */
  came: number;
  salesCount: number;
  total: number;
  /** Part des clients revenus, en %. */
  rate: number;
  /** Les 7 jours sont passés : le chiffre ne bougera plus. */
  ended: boolean;
  /** Jours restants avant la fin du comptage (0 si fini). */
  daysLeft: number;
};

/**
 * Effet d'un message : achats enregistrés au nom des clients qui l'ont reçu, du jour du message
 * à 7 jours après (vente comptant avec le client choisi, ou vente à crédit).
 */
export function campaignEffect(
  campaign: { createdAt: string; sent: string[] },
  sales: { customerId: string | null; total: number; soldAt: string }[],
  now = new Date(),
): CampaignEffect {
  const start = Date.parse(campaign.createdAt);
  const end = start + EFFECT_DAYS * 86_400_000;
  const reached = new Set(campaign.sent);
  const came = new Set<string>();
  let salesCount = 0;
  let total = 0;
  for (const s of sales) {
    if (!s.customerId || !reached.has(s.customerId)) continue;
    const at = Date.parse(s.soldAt);
    if (at < start || at >= end) continue;
    came.add(s.customerId);
    salesCount += 1;
    total += s.total;
  }
  const left = end - now.getTime();
  return {
    reached: reached.size,
    came: came.size,
    salesCount,
    total,
    rate: reached.size ? Math.round((came.size / reached.size) * 100) : 0,
    ended: left <= 0,
    daysLeft: left > 0 ? Math.ceil(left / 86_400_000) : 0,
  };
}
