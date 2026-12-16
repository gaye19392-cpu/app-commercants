import './site.css'
import { supabase, fcfa, esc, telHref, waHref, shade } from './lib.js'

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

const state = {
  settings: null,
  products: [],
  hero: [], // produits affichés dans le grand carrousel
  index: 0,
  size: 0, // index du format choisi dans le carrousel
  cart: loadCart(),
  busy: false,
}

/* ---------------- Données ---------------- */

async function load() {
  const [s, p, a] = await Promise.all([
    supabase.from('settings').select('*').eq('id', 1).single(),
    supabase.from('products').select('*').eq('active', true).order('position').order('created_at'),
    supabase.from('posters').select('*').order('position').order('created_at', { ascending: false }),
  ])
  if (s.error || p.error) throw s.error || p.error
  state.settings = s.data
  state.products = p.data.map((x) => ({ ...x, sizes: Array.isArray(x.sizes) ? x.sizes : [] }))
  state.hero = state.products.filter((x) => x.in_hero && x.sizes.length && x.image_url)
  if (!state.hero.length) state.hero = state.products.filter((x) => x.image_url).slice(0, 5)
  reconcileCart()
  renderSettings()
  renderPosters(a.data || [])
  renderGrid()
  renderGlass()
  renderCartCount()
  if (state.hero.length) showHero(0, 0, true)
}

/* ---------------- Infos de l'entreprise ---------------- */

const ICONS = {
  whatsapp:
    '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.4.8 3.2.6.5 0 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.8-.4Z"/></svg>',
  phone:
    '<svg viewBox="0 0 24 24"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z"/></svg>',
  instagram:
    '<svg viewBox="0 0 24 24"><path d="M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4ZM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 2c-2.7 0-3 0-4.1.1C4.3 2.2 2.3 4.2 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.2 3.6 2.2 5.6 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.6-.2 5.6-2.2 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.2-3.6-2.2-5.6-5.8-5.8C15 2 14.7 2 12 2Zm0 1.8c2.7 0 3 0 4 .1 2.7.1 4 1.4 4.1 4.1.1 1 .1 1.3.1 4s0 3-.1 4c-.1 2.7-1.4 4-4.1 4.1-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.7-.1-4-1.4-4.1-4.1-.1-1-.1-1.3-.1-4s0-3 .1-4C3.9 5.3 5.3 4 8 3.9c1-.1 1.3-.1 4-.1Z"/></svg>',
  facebook:
    '<svg viewBox="0 0 24 24"><path d="M13.5 22v-8h2.7l.4-3.2h-3.1v-2c0-.9.3-1.5 1.6-1.5h1.7V4.4c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v2.4H7.6V14h2.8v8h3.1Z"/></svg>',
  tiktok:
    '<svg viewBox="0 0 24 24"><path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-1.8-2.5V9.7a5.7 5.7 0 1 0 4.9 5.7V9.1a7.3 7.3 0 0 0 4.3 1.4V7.4a4.3 4.3 0 0 1-3.2-1.6Z"/></svg>',
}

function socialUrl(kind, v) {
  if (!v) return ''
  if (/^https?:\/\//.test(v)) return v
  const h = v.replace(/^@/, '')
  return { instagram: `https://instagram.com/${h}`, facebook: `https://facebook.com/${h}`, tiktok: `https://tiktok.com/@${h}` }[kind]
}

function renderSettings() {
  const s = state.settings
  $$('[data-shop-name]').forEach((el) => (el.textContent = s.name))
  if (s.logo_url) $$('[data-logo]').forEach((el) => (el.src = s.logo_url))
  $('[data-slogan]').textContent = s.slogan
  $('[data-footer-slogan]').textContent = s.slogan
  $('[data-year]').textContent = new Date().getFullYear()
  $('[data-closed]').hidden = s.shop_open

  const links = []
  if (s.whatsapp) links.push(`<a href="${waHref(s.whatsapp)}" target="_blank" rel="noopener" aria-label="WhatsApp">${ICONS.whatsapp}</a>`)
  if (s.phone1) links.push(`<a href="${telHref(s.phone1)}" aria-label="Appeler">${ICONS.phone}</a>`)
  for (const k of ['instagram', 'facebook', 'tiktok']) {
    const u = socialUrl(k, s[k])
    if (u) links.push(`<a href="${esc(u)}" target="_blank" rel="noopener" aria-label="${k}">${ICONS[k]}</a>`)
  }
  $('[data-socials]').innerHTML = links.join('')

  $('[data-about-title]').textContent = s.about_title || `À propos de ${s.name}`
  $('[data-about]').textContent = s.about
  const f = $('[data-founder]')
  f.hidden = !s.founder_name
  $('[data-story-visual]').hidden = !!s.founder_name
  if (s.founder_name) {
    $('[data-founder-photo]').innerHTML = s.founder_photo_url
      ? `<img src="${esc(s.founder_photo_url)}" alt="${esc(s.founder_name)}" loading="lazy">`
      : esc(s.founder_name.trim().charAt(0).toUpperCase())
    $('[data-founder-message]').textContent = s.founder_message
    $('[data-founder-name]').textContent = s.founder_name
    $('[data-founder-role]').textContent = s.founder_role
  }

  const phones = [s.phone1, s.phone2].filter(Boolean)
  const mapSrc = s.map_url && /^https:\/\/(www\.)?google\.[a-z.]+\/maps/.test(s.map_url)
    ? s.map_url
    : `https://maps.google.com/maps?q=${encodeURIComponent(s.address)}&z=15&output=embed`
  $('[data-contact]').innerHTML = `
    <div class="contact-cards">
      <div class="info"><h3>Adresse</h3><p>${esc(s.address)}</p>
        <p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.address)}" target="_blank" rel="noopener">Ouvrir dans Google Maps →</a></p></div>
      ${phones.length ? `<div class="info"><h3>Téléphone</h3><p>${phones.map((p) => `<a href="${telHref(p)}">${esc(p)}</a>`).join(' · ')}</p></div>` : ''}
      ${s.hours ? `<div class="info"><h3>Horaires</h3><p style="white-space:pre-line">${esc(s.hours)}</p></div>` : ''}
      ${s.delivery_note ? `<div class="info"><h3>Livraison</h3><p>${esc(s.delivery_note)}</p></div>` : ''}
      ${s.whatsapp ? `<a class="btn btn-wa" href="${waHref(s.whatsapp, `Bonjour ${s.name} !`)}" target="_blank" rel="noopener">${ICONS.whatsapp.replace('<svg', '<svg width="20" height="20" fill="currentColor"')} Écrire sur WhatsApp</a>` : ''}
    </div>
    <iframe class="map" title="Carte : ${esc(s.address)}" src="${esc(mapSrc)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`
  $('[data-glass-lead]').textContent = `Passez nous voir à ${s.address.split(',')[0]} pour une pause fraîche ou un café chaud.`
}

/* ---------------- Carrousel principal ---------------- */

let autoplay = null

function showHero(i, dir = 1, first = false) {
  const n = state.hero.length
  i = ((i % n) + n) % n
  const p = state.hero[i]
  const next = state.hero[(i + 1) % n]
  state.index = i
  state.size = 0
  const hero = $('.hero')
  hero.style.setProperty('--bg', shade(p.color, -0.08))
  document.querySelector('meta[name="theme-color"]').content = shade(p.color, -0.08)

  const fill = () => {
    $('[data-p-name]').textContent = p.name
    $('[data-p-tagline]').textContent = p.tagline
    $('[data-p-desc]').textContent = p.description
    $('[data-hero-word]').textContent = p.name.split(' ').pop()
    $('[data-counter]').textContent = `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`
    $('[data-next-img]').src = next.image_url
    $('[data-next-name]').textContent = next.name
    $('[data-next-thumb]').hidden = n < 2
    renderSizes()
  }

  const bottle = $('[data-bottle]')
  if (first || reduced) {
    bottle.src = p.image_url
    bottle.alt = `${p.name} en bouteille`
    fill()
    return
  }
  $$('[data-swap]').forEach((el) =>
    el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(14px)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' }),
  )
  $('[data-hero-word]').animate([{ opacity: 1 }, { opacity: 0, transform: `translateX(${-60 * dir}px)` }], { duration: 300, fill: 'forwards' })
  const out = bottle.animate(
    [{ transform: 'none', opacity: 1 }, { transform: `translateX(${-140 * dir}px) rotate(${-14 * dir}deg) scale(.8)`, opacity: 0 }],
    { duration: 380, easing: 'cubic-bezier(.55,0,.75,.3)', fill: 'forwards' },
  )
  const img = new Image()
  img.src = p.image_url
  Promise.all([out.finished, img.decode().catch(() => {})]).then(() => {
    if (state.index !== i) return
    bottle.src = p.image_url
    bottle.alt = `${p.name} en bouteille`
    fill()
    bottle.animate(
      [{ transform: `translateX(${160 * dir}px) rotate(${16 * dir}deg) scale(.75)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: 820, easing: 'cubic-bezier(.22,1.2,.36,1)', fill: 'forwards' },
    )
    $$('[data-swap]').forEach((el, k) =>
      el.animate([{ opacity: 0, transform: 'translateY(-16px)' }, { opacity: 1, transform: 'none' }], {
        duration: 560, delay: 120 + k * 90, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards',
      }),
    )
    $('[data-hero-word]').animate([{ opacity: 0, transform: `translateX(${80 * dir}px)` }, { opacity: 1, transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
  })
}

function renderSizes() {
  const p = state.hero[state.index]
  const sz = p.sizes[state.size]
  $('[data-p-price]').textContent = sz ? fcfa(sz.price) : 'Au verre'
  $('[data-p-old]').textContent = sz?.old_price ? fcfa(sz.old_price) : ''
  $('[data-sizes]').innerHTML = p.sizes
    .map((s, k) => `<button type="button" class="size" role="radio" aria-checked="${k === state.size}" data-size="${k}">${esc(s.label)}</button>`)
    .join('')
  const canBuy = sz && p.in_stock && state.settings.shop_open
  $('[data-add-hero]').disabled = !canBuy
  $('[data-order-hero]').disabled = !canBuy
  $('[data-add-hero]').textContent = p.in_stock ? 'Ajouter au panier' : 'Bientôt de retour'
}

function stopAutoplay() {
  clearInterval(autoplay)
  autoplay = null
}
function go(dir) {
  stopAutoplay()
  showHero(state.index + dir, dir)
}

$('[data-prev]').addEventListener('click', () => go(-1))
$('[data-next]').addEventListener('click', () => go(1))
$('[data-next-thumb]').addEventListener('click', () => go(1))
$('[data-sizes]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-size]')
  if (!b) return
  stopAutoplay()
  state.size = Number(b.dataset.size)
  renderSizes()
  $('[data-p-price]').animate([{ transform: 'scale(.85)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 400, easing: 'cubic-bezier(.22,1.4,.36,1)' })
})
$('[data-add-hero]').addEventListener('click', () => {
  stopAutoplay()
  const p = state.hero[state.index]
  addToCart(p, p.sizes[state.size].label)
})
$('[data-order-hero]').addEventListener('click', () => {
  stopAutoplay()
  const p = state.hero[state.index]
  addToCart(p, p.sizes[state.size].label, { silent: true })
  openCart('checkout')
})

// Glisser du doigt sur la bouteille
let touchX = null
$('[data-stage]').addEventListener('touchstart', (e) => (touchX = e.touches[0].clientX), { passive: true })
$('[data-stage]').addEventListener('touchend', (e) => {
  if (touchX == null) return
  const dx = e.changedTouches[0].clientX - touchX
  touchX = null
  if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
})

function startAutoplay() {
  if (reduced || state.hero.length < 2) return
  autoplay = setInterval(() => {
    if (document.hidden || $('[data-drawer]').classList.contains('open')) return
    const r = $('.hero').getBoundingClientRect()
    if (r.bottom < 100) return
    showHero(state.index + 1, 1)
  }, 6500)
}

/* ---------------- Affiches ---------------- */

function renderPosters(list) {
  $('[data-posters-section]').hidden = !list.length
  $('[data-posters]').innerHTML = list
    .map(
      (a) => `<button type="button" class="poster reveal" data-poster="${esc(a.image_url)}" data-caption="${esc([a.title, a.caption].filter(Boolean).join(' · '))}">
        <img src="${esc(a.image_url)}" alt="${esc(a.title || 'Affiche Seydina Wass')}" loading="lazy">
        ${a.title || a.caption ? `<div>${a.title ? `<strong>${esc(a.title)}</strong>` : ''}${a.caption ? `<span>${esc(a.caption)}</span>` : ''}</div>` : ''}
      </button>`,
    )
    .join('')
  observeReveal()
}

$('[data-posters]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-poster]')
  if (!b) return
  $('[data-lightbox-img]').src = b.dataset.poster
  $('[data-lightbox-img]').alt = b.dataset.caption
  $('[data-lightbox-caption]').textContent = b.dataset.caption
  $('[data-lightbox]').showModal()
})
$('[data-lightbox]').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) e.currentTarget.close()
})

/* ---------------- Grille et menu au verre ---------------- */

function renderGrid() {
  const list = state.products.filter((p) => p.sizes.length)
  const open = state.settings.shop_open
  $('[data-grid]').innerHTML = list
    .map((p) => {
      const promo = p.sizes.some((s) => s.old_price && s.old_price > s.price)
      return `<article class="card reveal" style="--c:${esc(shade(p.color, -0.05))}">
        <div class="card-visual">
          ${promo ? '<span class="badge">Promo</span>' : ''}
          ${p.image_url ? `<img src="${esc(p.image_url)}" alt="${esc(p.name)}" loading="lazy">` : ''}
        </div>
        <div class="card-body">
          <p class="tag">${esc(p.tagline)}</p>
          <h3>${esc(p.name)}</h3>
          <p class="text">${esc(p.description)}</p>
          ${
            p.in_stock
              ? `<div class="card-sizes">${p.sizes
                  .map(
                    (s) => `<div class="card-size"><span>${esc(s.label)} · <b>${fcfa(s.price)}</b>${s.old_price ? `<s>${fcfa(s.old_price)}</s>` : ''}</span>
                    <button type="button" class="btn btn-dark add" data-add="${p.id}" data-size-label="${esc(s.label)}" ${open ? '' : 'disabled'} aria-label="Ajouter ${esc(p.name)} ${esc(s.label)} au panier">Ajouter</button></div>`,
                  )
                  .join('')}</div>`
              : '<p class="unavailable">Momentanément indisponible</p>'
          }
        </div>
      </article>`
    })
    .join('')
  observeReveal()
}

$('[data-grid]').addEventListener('click', (e) => {
  const b = e.target.closest('[data-add]')
  if (!b) return
  const p = state.products.find((x) => x.id === b.dataset.add)
  addToCart(p, b.dataset.sizeLabel)
})

function renderGlass() {
  const list = state.products.filter((p) => p.glass_prices?.length)
  $('#menu-verre').hidden = !list.length
  $('[data-glass]').innerHTML = list
    .map(
      (p) => `<div class="glass reveal">
        ${p.image_url ? `<img src="${esc(p.image_url)}" alt="" loading="lazy">` : '<span></span>'}
        <div><h3>${esc(p.name)}</h3><div class="chips">${p.glass_prices.map((v) => `<span class="chip">${fcfa(v)}</span>`).join('')}</div></div>
      </div>`,
    )
    .join('')
  observeReveal()
}

/* ---------------- Panier ---------------- */

function loadCart() {
  try {
    const c = JSON.parse(localStorage.getItem('sw-cart') || '[]')
    return Array.isArray(c) ? c : []
  } catch {
    return []
  }
}
function saveCart() {
  localStorage.setItem('sw-cart', JSON.stringify(state.cart))
  renderCartCount()
}
function reconcileCart() {
  state.cart = state.cart.flatMap((l) => {
    const p = state.products.find((x) => x.id === l.product_id)
    const s = p?.sizes.find((x) => x.label === l.size)
    if (!p || !s || !p.in_stock) return []
    return [{ ...l, name: p.name, price: s.price, image: p.image_url, color: p.color }]
  })
  saveCart()
}
const cartTotal = () => state.cart.reduce((t, l) => t + l.price * l.qty, 0)
const cartQty = () => state.cart.reduce((t, l) => t + l.qty, 0)

function renderCartCount() {
  const n = cartQty()
  const el = $('[data-cart-count]')
  el.hidden = !n
  el.textContent = n
}

function addToCart(p, sizeLabel, { silent = false } = {}) {
  if (!state.settings.shop_open) return toast('Les commandes en ligne sont fermées pour le moment')
  const s = p.sizes.find((x) => x.label === sizeLabel)
  const line = state.cart.find((l) => l.product_id === p.id && l.size === sizeLabel)
  if (line) line.qty = Math.min(50, line.qty + 1)
  else state.cart.push({ product_id: p.id, size: sizeLabel, qty: 1, name: p.name, price: s.price, image: p.image_url, color: p.color })
  saveCart()
  const btn = $('.cart-btn')
  btn.classList.remove('bump')
  void btn.offsetWidth
  btn.classList.add('bump')
  if (!silent) toast(`${p.name} ${sizeLabel} ajouté au panier`)
}

let toastTimer
function toast(msg) {
  const t = $('[data-toast]')
  t.textContent = msg
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600)
}

let view = 'cart'
let lastFocus = null
function openCart(v = 'cart') {
  view = state.cart.length ? v : 'cart'
  lastFocus = document.activeElement
  renderDrawer()
  const d = $('[data-drawer]')
  d.inert = false
  d.setAttribute('aria-hidden', 'false')
  d.classList.add('open')
  $('[data-overlay]').hidden = false
  document.body.style.overflow = 'hidden'
  setTimeout(() => $('[data-close-cart]').focus(), 50)
}
function closeCart() {
  const d = $('[data-drawer]')
  d.classList.remove('open')
  d.inert = true
  d.setAttribute('aria-hidden', 'true')
  $('[data-overlay]').hidden = true
  document.body.style.overflow = ''
  lastFocus?.focus?.()
}
$('[data-open-cart]').addEventListener('click', () => openCart())
$('[data-close-cart]').addEventListener('click', closeCart)
$('[data-overlay]').addEventListener('click', closeCart)
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('[data-drawer]').classList.contains('open')) closeCart()
})

/* ---------------- Paiement ---------------- */

const PAY_IMG = { especes: '/img/pay/especes.webp', wave: '/img/pay/wave.webp', orange_money: '/img/pay/orange-money.webp' }
const PAY_ICON = Object.fromEntries(Object.entries(PAY_IMG).map(([k, src]) => [k, `<img src="${src}" alt="" width="44" height="44">`]))
const PAY_LABEL = { especes: 'Espèces', wave: 'Wave', orange_money: 'Orange Money' }

// Moyens proposés : espèces toujours, Wave / Orange Money si le gérant a renseigné un numéro
function payMethods() {
  const s = state.settings
  const list = [['especes', 'Espèces', 'À la livraison']]
  if (s.wave_number) list.push(['wave', 'Wave', 'Paiement par téléphone'])
  if (s.om_number) list.push(['orange_money', 'Orange Money', 'Paiement par téléphone'])
  return list
}

function payBox(method, number, total) {
  const s = state.settings
  if (method === 'especes') return ''
  const num = method === 'wave' ? s.wave_number : s.om_number
  const steps = method === 'wave'
    ? `Ouvrez l’application <b>Wave</b>, touchez <b>Envoyer</b>, puis saisissez le numéro ci-dessous et le montant.`
    : `Ouvrez <b>Max it</b> ou composez le <b>#144#</b>, choisissez <b>Transfert d’argent</b>, puis saisissez le numéro ci-dessous et le montant.`
  return `<div class="pay-box pay-${method}">
    <h4><i aria-hidden="true">${PAY_ICON[method]}</i> Payer avec ${PAY_LABEL[method]}</h4>
    <div class="pay-amount"><small>Montant</small><b>${fcfa(total)}</b></div>
    <div class="pay-number">
      <div><small>Numéro ${PAY_LABEL[method]}</small><b>${esc(num)}</b>${s.pay_name ? `<small>au nom de ${esc(s.pay_name)}</small>` : ''}</div>
      <button type="button" class="btn btn-soft sm" data-copy="${esc(num.replace(/\s/g, ''))}">Copier</button>
    </div>
    ${method === 'wave' && s.wave_link ? `<a class="btn btn-wave btn-block" href="${esc(s.wave_link)}" target="_blank" rel="noopener">Payer avec Wave</a>` : `<p class="note-small">${steps}</p>`}
    <p class="note-small">Indiquez la référence <b>n° ${number}</b> dans le motif du paiement si l’application le propose.</p>
  </div>`
}

function renderDrawer(extra = {}) {
  const body = $('[data-drawer-body]')
  const title = $('[data-drawer-title]')
  if (view === 'done') {
    const { number, total, waText, payment } = extra
    const mobile = payment !== 'especes'
    title.textContent = 'Merci !'
    body.scrollTop = 0
    body.innerHTML = `<div class="done">
      <div class="check" aria-hidden="true">✓</div>
      <h3>Commande n° ${number} reçue</h3>
      <p>Total : <b>${fcfa(total)}</b>. ${esc(state.settings.name)} vous appelle très vite pour confirmer.</p>
      ${payBox(payment, number, total)}
      <p class="note-small">${mobile ? 'Après le paiement, envoyez la commande et la capture sur WhatsApp :' : 'Pour aller plus vite, envoyez aussi votre commande sur WhatsApp :'}</p>
      ${state.settings.whatsapp ? `<a class="btn btn-wa btn-block" href="${waHref(state.settings.whatsapp, waText)}" target="_blank" rel="noopener">${mobile ? 'J’ai payé : envoyer sur WhatsApp' : 'Envoyer sur WhatsApp'}</a>` : ''}
      <button type="button" class="btn btn-dark btn-block" data-close-done>Continuer mes achats</button>
    </div>`
    $('[data-close-done]', body).addEventListener('click', closeCart)
    $('[data-copy]', body)?.addEventListener('click', async (e) => {
      try {
        await navigator.clipboard.writeText(e.currentTarget.dataset.copy)
        toast('Numéro copié')
      } catch {
        toast(e.currentTarget.dataset.copy)
      }
    })
    return
  }
  if (!state.cart.length) {
    title.textContent = 'Mon panier'
    body.innerHTML = `<p class="empty">Votre panier est vide.<br>Choisissez une boisson pour commencer.</p>
      <button type="button" class="btn btn-dark" data-close-empty>Voir les boissons</button>`
    $('[data-close-empty]', body).addEventListener('click', () => {
      closeCart()
      $('#boissons').scrollIntoView()
    })
    return
  }
  const lines = state.cart
    .map(
      (l, k) => `<div class="line">
        <div class="line-img" style="--c:${esc(l.color)}">${l.image ? `<img src="${esc(l.image)}" alt="">` : ''}</div>
        <div><strong>${esc(l.name)}</strong><small>${esc(l.size)} · ${fcfa(l.price)}</small></div>
        <div class="qty">
          <button type="button" data-dec="${k}" aria-label="Retirer un ${esc(l.name)}">−</button>
          <span aria-label="Quantité">${l.qty}</span>
          <button type="button" data-inc="${k}" aria-label="Ajouter un ${esc(l.name)}">+</button>
        </div>
      </div>`,
    )
    .join('')
  const total = `<div class="total"><span>Total</span><b>${fcfa(cartTotal())}</b></div>`

  if (view === 'cart') {
    title.textContent = 'Mon panier'
    body.innerHTML = `${lines}${total}
      <p class="note-small">${esc(state.settings.delivery_note)}</p>
      <button type="button" class="btn btn-dark btn-block" data-checkout>Commander</button>`
    $('[data-checkout]', body).addEventListener('click', () => {
      view = 'checkout'
      renderDrawer()
    })
  } else {
    title.textContent = 'Ma commande'
    const saved = JSON.parse(localStorage.getItem('sw-client') || '{}')
    body.innerHTML = `${lines}${total}
      <form class="form" data-form novalidate>
        <label class="field"><span>Votre nom</span><input name="name" autocomplete="name" required maxlength="80" value="${esc(saved.name)}"></label>
        <label class="field"><span>Votre téléphone</span><input name="phone" type="tel" inputmode="tel" autocomplete="tel" required placeholder="77 000 00 00" value="${esc(saved.phone)}"></label>
        <div class="field"><span>Livraison ou retrait ?</span>
          <div class="segmented">
            <label><input type="radio" name="mode" value="livraison" ${saved.mode !== 'retrait' ? 'checked' : ''}> Livraison</label>
            <label><input type="radio" name="mode" value="retrait" ${saved.mode === 'retrait' ? 'checked' : ''}> Retrait sur place</label>
          </div>
        </div>
        <label class="field" data-address-field><span>Adresse de livraison (quartier, repère)</span><textarea name="address" rows="2" maxlength="300">${esc(saved.address)}</textarea></label>
        <div class="field"><span>Paiement</span>
          <div class="pay-options">
            ${payMethods().map(([k, label, sub], i) => `<label class="pay-opt pay-${k}">
              <input type="radio" name="payment" value="${k}" ${(saved.payment && payMethods().some(([m]) => m === saved.payment) ? saved.payment === k : i === 0) ? 'checked' : ''}>
              <i aria-hidden="true">${PAY_ICON[k]}</i><span><b>${label}</b><small data-pay-sub="${k}">${sub}</small></span>
            </label>`).join('')}
          </div>
        </div>
        <label class="field"><span>Note (facultatif)</span><textarea name="note" rows="2" maxlength="500" placeholder="Ex. : pour une cérémonie samedi"></textarea></label>
        <p class="error" data-error hidden></p>
        <button class="btn btn-dark btn-block" type="submit">Valider ma commande · ${fcfa(cartTotal())}</button>
        <button type="button" class="link-btn" data-back>← Modifier le panier</button>
      </form>`
    const form = $('[data-form]', body)
    const syncMode = () => {
      const pickup = form.mode.value === 'retrait'
      $('[data-address-field]', form).hidden = pickup
      $('[data-pay-sub="especes"]', form).textContent = pickup ? 'Au retrait' : 'À la livraison'
    }
    form.addEventListener('change', syncMode)
    syncMode()
    $('[data-back]', body).addEventListener('click', () => {
      view = 'cart'
      renderDrawer()
    })
    form.addEventListener('submit', submitOrder)
  }
}

$('[data-drawer-body]').addEventListener('click', (e) => {
  const inc = e.target.closest('[data-inc]')
  const dec = e.target.closest('[data-dec]')
  if (!inc && !dec) return
  const k = Number((inc || dec).dataset[inc ? 'inc' : 'dec'])
  state.cart[k].qty += inc ? 1 : -1
  if (state.cart[k].qty > 50) state.cart[k].qty = 50
  if (state.cart[k].qty < 1) state.cart.splice(k, 1)
  saveCart()
  // garde le formulaire rempli si on est à l'étape commande
  const form = $('[data-form]')
  const keep = form && Object.fromEntries(new FormData(form))
  renderDrawer()
  if (keep && $('[data-form]')) for (const [n, v] of Object.entries(keep)) {
    const f = $('[data-form]').elements[n]
    if (f && f.type !== 'radio') f.value = v
  }
})

async function submitOrder(e) {
  e.preventDefault()
  if (state.busy) return
  const form = e.currentTarget
  const err = $('[data-error]', form)
  const d = Object.fromEntries(new FormData(form))
  const problems = []
  if (d.name.trim().length < 2) problems.push('votre nom')
  if (d.phone.replace(/\D/g, '').length < 9) problems.push('un numéro de téléphone valide')
  if (d.mode === 'livraison' && d.address.trim().length < 3) problems.push("l'adresse de livraison")
  if (problems.length) {
    err.textContent = `Indiquez ${problems.join(', ')}.`
    err.hidden = false
    return
  }
  err.hidden = true
  localStorage.setItem('sw-client', JSON.stringify({ name: d.name, phone: d.phone, mode: d.mode, address: d.address, payment: d.payment }))
  const btn = $('button[type=submit]', form)
  state.busy = true
  btn.disabled = true
  btn.textContent = 'Envoi en cours…'
  const items = state.cart.map((l) => ({ product_id: l.product_id, size: l.size, qty: l.qty }))
  const { data, error } = await supabase.rpc('place_order', {
    p_name: d.name, p_phone: d.phone, p_mode: d.mode, p_address: d.mode === 'livraison' ? d.address : '', p_note: d.note, p_items: items, p_payment: d.payment || 'especes',
  })
  state.busy = false
  if (error) {
    btn.disabled = false
    btn.textContent = `Valider ma commande · ${fcfa(cartTotal())}`
    err.textContent = `La commande n'a pas pu être envoyée : ${error.message}. Réessayez ou appelez-nous.`
    err.hidden = false
    return
  }
  const { order_number: number, order_total: total } = data[0]
  const waText = [
    `Bonjour ${state.settings.name}, voici ma commande n° ${number} :`,
    ...state.cart.map((l) => `• ${l.qty} × ${l.name} ${l.size} = ${fcfa(l.price * l.qty)}`),
    `Total : ${fcfa(total)}`,
    `Paiement : ${PAY_LABEL[d.payment] || 'Espèces'}${d.payment && d.payment !== 'especes' ? ' (je joins la capture du paiement)' : ''}`,
    d.mode === 'livraison' ? `Livraison : ${d.address}` : 'Je passe récupérer la commande.',
    `Nom : ${d.name} · Tél : ${d.phone}`,
    d.note ? `Note : ${d.note}` : '',
  ].filter(Boolean).join('\n')
  state.cart = []
  saveCart()
  view = 'done'
  renderDrawer({ number, total, waText, payment: d.payment || 'especes' })
}

/* ---------------- Apparition au défilement ---------------- */

const io = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => entries.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add('in')
        io.unobserve(en.target)
      }
    }), { rootMargin: '0px 0px -8% 0px' })
  : null
function observeReveal() {
  $$('.reveal:not(.in)').forEach((el, k) => {
    el.style.transitionDelay = `${(k % 4) * 80}ms`
    io ? io.observe(el) : el.classList.add('in')
  })
}

/* ---------------- Démarrage ---------------- */

load()
  .then(startAutoplay)
  .catch((e) => {
    console.error(e)
    $('[data-p-name]').textContent = 'Seydina Wass'
    $('[data-p-desc]').textContent = 'Le site n’arrive pas à charger les boissons. Vérifiez votre connexion et rechargez la page.'
    $('[data-grid]').innerHTML = '<p class="unavailable">Impossible de charger les boissons pour le moment. Rechargez la page.</p>'
  })
