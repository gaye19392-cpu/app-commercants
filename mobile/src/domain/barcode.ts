/**
 * Codes-barres : un même produit doit être retrouvé quel que soit le téléphone qui le scanne.
 * iPhone lit souvent un UPC-A (12 chiffres) comme un EAN-13 avec un 0 devant : on enregistre
 * toujours la forme EAN-13. Une douchette Bluetooth tape le code comme un clavier : la recherche
 * accepte aussi un code tapé.
 */

export const BARCODE_MAX = 32;

/** Types lus par la caméra : codes des emballages (EAN, UPC), étiquettes (Code 128/39, ITF) et QR. */
export const BARCODE_TYPES = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "code93", "itf14", "codabar", "qr"] as const;

/** Forme enregistrée d'un code lu ou tapé ; null s'il est vide ou trop long. */
export function normalizeBarcode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(/[^\x21-\x7e]/g, "");
  if (!code || code.length > BARCODE_MAX) return null;
  return /^\d{12}$/.test(code) ? `0${code}` : code;
}

/** Clé de contrôle EAN-13 / EAN-8 : un code tapé à la main avec une faute est signalé. */
export function eanChecksumOk(code: string): boolean {
  if (!/^(\d{8}|\d{13})$/.test(code)) return true; // autres formats : pas de clé à vérifier
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/** Ajoute un scan au panier : chaque lecture ajoute une unité. */
export function addScan(cart: Record<string, number>, productId: string, qty = 1): Record<string, number> {
  return { ...cart, [productId]: (cart[productId] ?? 0) + qty };
}

/**
 * La caméra lit le même code plusieurs fois par seconde : on ignore une lecture identique
 * pendant `gapMs`.
 */
export function makeScanFilter(gapMs = 1500) {
  let last = { code: "", at: -Infinity };
  return (code: string, now: number): boolean => {
    if (code === last.code && now - last.at < gapMs) return false;
    last = { code, at: now };
    return true;
  };
}
