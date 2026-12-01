/**
 * Capture les étapes de l'application (version web en mode démonstration, servie sur
 * http://localhost:8099 avec les en-têtes COOP/COEP) et la position des boutons touchés.
 *
 *   node video-agent/promo/capture-app.cjs <dossier> [fr|wo]
 *
 * Écrit <dossier>/[wo-]vente-0.png … et [wo-]boxes.json (px CSS d'un écran 360x640).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const out = process.argv[2];
const lang = process.argv[3] ?? 'fr';
const pre = lang === 'wo' ? 'wo-' : '';
const L = lang === 'wo'
  ? { language: 'Wolof', next: 'Wéy', demo: /misaal/, thanks: 'Jërëjëf', newSale: 'Njaay bu bees', wave: 'Wave', om: 'Orange Money', credit: 'Bor', esp: 'Xaalis ci loxo', debts: 'Bor', stock: 'Stock', more: 'Yeneen' }
  : { language: 'Français', next: 'Continuer', demo: /démonstration/i, thanks: 'Merci', newSale: 'Nouvelle vente', wave: 'Wave', om: 'Orange Money', credit: 'Crédit', esp: 'Espèces', debts: 'Dettes', stock: 'Stock', more: 'Plus' };
const boxes = {};
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, locale: 'fr-FR' });
  p.on('pageerror', e => console.log('ERR', e.message));
  const shot = async (name, wait = 900) => { await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${pre}${name}.png` }); console.log('shot', name); };
  const box = async (name, loc) => { const bb = await loc.boundingBox(); boxes[name] = bb && { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2, w: bb.width, h: bb.height }; };
  await p.goto('http://localhost:8099/', { waitUntil: 'networkidle' });
  await p.getByText(L.language, { exact: true }).click();
  await p.getByText(L.next, { exact: true }).last().click();
  await p.getByText(L.demo).first().click();
  await p.waitForTimeout(2500);
  const merci = p.getByText(L.thanks, { exact: true });
  if (await merci.count()) await merci.click();
  await shot('accueil');
  await box('home_new_sale', p.getByText(L.newSale, { exact: true }).first());

  // Vente : chiffre par chiffre, puis moyens de paiement, puis enregistrer.
  await p.getByText(L.newSale, { exact: true }).first().click();
  await shot('vente-0');
  for (const k of ['2', '5', '0']) await box(`key_${k}`, p.getByTestId(`numpad-${k}`));
  await box('amount', p.getByTestId('sale-amount'));
  let n = 1;
  for (const k of ['2', '5', '0', '0']) {
    await box(`tap${n}`, p.getByTestId(`numpad-${k}`));
    await p.getByTestId(`numpad-${k}`).click(); await shot(`vente-${n++}`, 400);
  }
  for (const [name, label] of [['wave', L.wave], ['om', L.om], ['credit', L.credit], ['esp', L.esp]]) {
    const loc = p.getByText(label, { exact: true }).last();
    await box(`pay_${name}`, loc);
    if (name !== 'credit') { await loc.click(); await shot(`vente-${name}`, 400); }
  }
  await box('save', p.getByTestId('sale-save'));
  await p.getByTestId('sale-save').click();
  await shot('vente-ok', 700);
  await p.goBack(); await p.waitForTimeout(800);

  // Dettes, puis la fiche d'Awa et le bouton WhatsApp.
  const tabs = async (label) => p.getByText(label, { exact: true }).last().click();
  await tabs(L.debts);
  await shot('dettes');
  await box('debt_awa', p.getByText('Awa Ndiaye', { exact: true }).filter({ visible: true }).first());
  await p.getByText('Awa Ndiaye', { exact: true }).last().click();
  await shot('client');
  await box('client_whatsapp', p.getByTestId('customer-whatsapp'));
  await box('client_remaining', p.getByTestId('customer-remaining'));
  await p.goBack(); await p.waitForTimeout(600);

  await tabs(L.stock);
  await shot('stock');
  await box('stock_soap', p.getByText('Savon de Marseille').first());

  // Marketplace : version haute pour la faire défiler.
  await tabs(L.more);
  await p.getByText('Marketplace', { exact: true }).last().click();
  await shot('marketplace');
  await p.setViewportSize({ width: 360, height: 1400 });
  await shot('marketplace-haut', 1500);
  await p.setViewportSize({ width: 360, height: 640 });
  fs.writeFileSync(`${out}/${pre}boxes.json`, JSON.stringify(boxes, null, 1));
  await b.close();
})();
