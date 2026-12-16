import './admin.css'
import { supabase, fcfa, esc, telHref, waHref, shade } from './lib.js'

const app = document.getElementById('app')
const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]

const STATUS = {
  nouvelle: { label: 'Nouvelle', cls: 'st-new' },
  confirmee: { label: 'Confirmée', cls: 'st-ok' },
  en_livraison: { label: 'En livraison', cls: 'st-way' },
  livree: { label: 'Livrée', cls: 'st-done' },
  annulee: { label: 'Annulée', cls: 'st-off' },
}
const COLORS = ['#b07a45', '#e0780f', '#4c9a57', '#4a2616', '#2b1a12', '#c0392b', '#8e44ad', '#2471a3', '#d4a017', '#1f8a70']

const state = { tab: 'commandes', settings: null, user: null, orders: [], filter: 'actives', channel: null }

/* ---------------- Outils ---------------- */

let toastTimer
function toast(msg, bad = false) {
  const t = $('[data-toast]')
  t.textContent = msg
  t.classList.toggle('bad', bad)
  t.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000)
}

function fail(error, what = 'Opération impossible') {
  console.error(error)
  toast(`${what} : ${error?.message || error}`, true)
}

const fmtDate = (d) =>
  new Date(d).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Réduit la photo dans le téléphone avant l'envoi (garde la transparence)
async function shrink(file, max = 1400) {
  const bmp = await createImageBitmap(file)
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * r)
  c.height = Math.round(bmp.height * r)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  const keepAlpha = file.type === 'image/png' || file.type === 'image/webp'
  let blob = await new Promise((res) => c.toBlob(res, 'image/webp', 0.86))
  if (!blob || blob.type !== 'image/webp') blob = await new Promise((res) => c.toBlob(res, keepAlpha ? 'image/png' : 'image/jpeg', 0.88))
  return blob
}

async function upload(file, folder) {
  const blob = await shrink(file)
  const ext = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[blob.type] || 'jpg'
  const path = `${folder}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('media').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' })
  if (error) throw error
  return supabase.storage.from('media').getPublicUrl(path).data.publicUrl
}

async function removeStored(url) {
  const marker = '/storage/v1/object/public/media/'
  if (!url || !url.includes(marker)) return
  await supabase.storage.from('media').remove([url.split(marker)[1]])
}

function photoInput(name, current, { label = 'Photo', bg = '#efe4d2', round = false } = {}) {
  return `<div class="field photo-field">
    <span>${label}</span>
    <label class="photo ${round ? 'round-photo' : ''}" style="--bg:${esc(bg)}">
      ${current ? `<img src="${esc(current)}" alt="" data-preview>` : `<em data-preview-empty>Touchez pour choisir une photo</em><img alt="" data-preview hidden>`}
      <input type="file" name="${name}" accept="image/*" data-photo>
    </label>
  </div>`
}
function bindPhotoPreview(root) {
  $$('[data-photo]', root).forEach((inp) =>
    inp.addEventListener('change', () => {
      const f = inp.files[0]
      if (!f) return
      const box = inp.closest('.photo')
      const img = $('[data-preview]', box)
      img.src = URL.createObjectURL(f)
      img.hidden = false
      $('[data-preview-empty]', box)?.remove()
    }),
  )
}

function sheet(html, onReady) {
  const d = document.createElement('dialog')
  d.className = 'sheet'
  d.innerHTML = html
  document.body.append(d)
  d.addEventListener('close', () => d.remove())
  $$('[data-close]', d).forEach((b) => b.addEventListener('click', () => d.close()))
  d.showModal()
  onReady?.(d)
  return d
}

/* ---------------- Connexion ---------------- */

function authView(mode = 'login', msg = '') {
  stopRealtime()
  const titles = { login: 'Connexion', signup: 'Créer mon compte', forgot: 'Mot de passe oublié', reset: 'Nouveau mot de passe' }
  app.innerHTML = `<main class="auth">
    <div class="auth-card">
      <img src="/img/logo.webp" alt="Seydina Wass" class="auth-logo">
      <h1>Espace gérant</h1>
      <h2>${titles[mode]}</h2>
      ${msg ? `<p class="info-msg">${msg}</p>` : ''}
      <form class="form" data-auth novalidate>
        ${mode !== 'reset' ? '<label class="field"><span>Adresse e-mail</span><input name="email" type="email" autocomplete="email" required></label>' : ''}
        ${mode !== 'forgot' ? `<label class="field"><span>Mot de passe</span><input name="password" type="password" minlength="8" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}" required></label>` : ''}
        ${mode === 'signup' || mode === 'reset' ? '<label class="field"><span>Répétez le mot de passe</span><input name="password2" type="password" autocomplete="new-password" required></label>' : ''}
        ${mode !== 'forgot' ? '<label class="show-pw"><input type="checkbox" data-show-pw> Afficher le mot de passe</label>' : ''}
        <p class="error" data-error hidden></p>
        <button class="btn btn-dark btn-block" type="submit">${{ login: 'Se connecter', signup: 'Créer mon compte', forgot: 'Recevoir le lien', reset: 'Enregistrer' }[mode]}</button>
      </form>
      <div class="auth-links">
        ${mode === 'login' ? '<button class="link" data-mode="signup">Première connexion ? Créer mon compte</button><button class="link" data-mode="forgot">Mot de passe oublié ?</button>' : ''}
        ${mode !== 'login' && mode !== 'reset' ? '<button class="link" data-mode="login">← Retour à la connexion</button>' : ''}
      </div>
      <a class="link" href="/">Voir le site</a>
    </div>
  </main>`
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => authView(b.dataset.mode)))
  const form = $('[data-auth]')
  $('[data-show-pw]', form)?.addEventListener('change', (e) => {
    $$('input[name^=password]', form).forEach((i) => (i.type = e.target.checked ? 'text' : 'password'))
  })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const d = Object.fromEntries(new FormData(form))
    const err = $('[data-error]', form)
    const show = (m) => {
      err.textContent = m
      err.hidden = false
    }
    if (d.password !== undefined && d.password.length < 8) return show('Le mot de passe doit avoir au moins 8 caractères.')
    if (d.password2 !== undefined && d.password !== d.password2) return show('Les deux mots de passe sont différents.')
    const btn = $('button[type=submit]', form)
    btn.disabled = true
    let r
    if (mode === 'login') r = await supabase.auth.signInWithPassword({ email: d.email.trim(), password: d.password })
    if (mode === 'signup') r = await supabase.auth.signUp({ email: d.email.trim(), password: d.password, options: { emailRedirectTo: `${location.origin}/admin/` } })
    if (mode === 'forgot') r = await supabase.auth.resetPasswordForEmail(d.email.trim(), { redirectTo: `${location.origin}/admin/` })
    if (mode === 'reset') r = await supabase.auth.updateUser({ password: d.password })
    btn.disabled = false
    if (r.error) {
      const m = r.error.message
      return show(
        /invalid login/i.test(m) ? 'E-mail ou mot de passe incorrect.'
          : /not confirmed/i.test(m) ? "Votre adresse n'est pas encore confirmée : ouvrez l'e-mail reçu et touchez le lien."
            : m,
      )
    }
    if (mode === 'signup' && !r.data.session) return authView('login', 'Compte créé. Ouvrez l’e-mail de confirmation que vous venez de recevoir, touchez le lien, puis connectez-vous ici.')
    if (mode === 'forgot') return authView('login', 'Si cette adresse a un compte, un e-mail avec un lien vient d’être envoyé.')
    if (mode === 'reset') toast('Mot de passe enregistré')
    start()
  })
}

async function start() {
  const { data } = await supabase.auth.getSession()
  if (!data.session) return authView()
  state.user = data.session.user
  const { data: ok, error } = await supabase.rpc('claim_admin')
  if (error) return authView('login', `Erreur : ${esc(error.message)}`)
  if (!ok) {
    await supabase.auth.signOut()
    return authView('login', `Le compte <b>${esc(state.user.email)}</b> n’a pas accès à l’espace gérant. Demandez au gérant d’ajouter cette adresse dans « Entreprise → Accès ».`)
  }
  const s = await supabase.from('settings').select('*').eq('id', 1).single()
  if (s.error) return fail(s.error, 'Chargement impossible')
  state.settings = s.data
  shell()
}

supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') setTimeout(() => authView('reset'), 0)
  if (event === 'SIGNED_OUT') authView()
})

/* ---------------- Coque de l'application ---------------- */

const TABS = [
  ['commandes', 'Commandes', '<path d="M6 7h12l-1.2 11.1a2 2 0 0 1-2 1.9H9.2a2 2 0 0 1-2-1.9L6 7Z"/><path d="M9 7V6a3 3 0 0 1 6 0v1"/>'],
  ['produits', 'Produits', '<path d="M9 3h6v3l2 3v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l2-3V3Z"/><path d="M7 12h10"/>'],
  ['affiches', 'Affiches', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="m4 16 5-5 4 4 3-3 4 4"/>'],
  ['entreprise', 'Entreprise', '<path d="M3 21h18M5 21V8l7-5 7 5v13"/><path d="M10 21v-6h4v6"/>'],
]

function shell() {
  app.innerHTML = `<div class="shell">
    <header class="top">
      <img src="${esc(state.settings.logo_url || '/img/logo.webp')}" alt="" class="top-logo">
      <div><strong>${esc(state.settings.name)}</strong><small>Espace gérant</small></div>
      <a class="btn btn-soft sm" href="/" target="_blank" rel="noopener">Voir le site</a>
      <button class="icon-btn" data-logout aria-label="Se déconnecter" title="Se déconnecter">
        <svg viewBox="0 0 24 24"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/></svg>
      </button>
    </header>
    <nav class="tabs" aria-label="Sections">
      ${TABS.map(([k, l, ic]) => `<button data-tab="${k}" aria-current="${state.tab === k ? 'page' : 'false'}"><svg viewBox="0 0 24 24">${ic}</svg><span>${l}</span><i class="dot" data-dot-${k} hidden></i></button>`).join('')}
    </nav>
    <main class="view" data-view></main>
  </div>`
  $('[data-logout]').addEventListener('click', () => supabase.auth.signOut())
  $$('[data-tab]').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)))
  startRealtime()
  go(state.tab)
}

function go(tab) {
  state.tab = tab
  $$('[data-tab]').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'))
  const v = $('[data-view]')
  v.innerHTML = '<p class="loading">Chargement…</p>'
  window.scrollTo({ top: 0 })
  ;({ commandes: ordersView, produits: productsView, affiches: postersView, entreprise: settingsView })[tab](v)
}

/* ---------------- Commandes ---------------- */

function startRealtime() {
  stopRealtime()
  state.channel = supabase
    .channel('orders')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (p) => {
      beep()
      toast(`Nouvelle commande n° ${p.new.number} · ${fcfa(p.new.total)}`)
      if (state.tab === 'commandes') ordersView($('[data-view]'))
      else $('[data-dot-commandes]').hidden = false
    })
    .subscribe()
}
function stopRealtime() {
  if (state.channel) supabase.removeChannel(state.channel)
  state.channel = null
}
function beep() {
  try {
    const a = new AudioContext()
    ;[0, 0.18].forEach((t, i) => {
      const o = a.createOscillator()
      const g = a.createGain()
      o.frequency.value = i ? 1046 : 784
      g.gain.setValueAtTime(0.0001, a.currentTime + t)
      g.gain.exponentialRampToValueAtTime(0.25, a.currentTime + t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + t + 0.16)
      o.connect(g).connect(a.destination)
      o.start(a.currentTime + t)
      o.stop(a.currentTime + t + 0.18)
    })
  } catch {}
}

const FILTERS = {
  actives: ['À traiter', (o) => ['nouvelle', 'confirmee', 'en_livraison'].includes(o.status)],
  nouvelle: ['Nouvelles', (o) => o.status === 'nouvelle'],
  livree: ['Livrées', (o) => o.status === 'livree'],
  annulee: ['Annulées', (o) => o.status === 'annulee'],
  toutes: ['Toutes', () => true],
}

async function ordersView(v) {
  $('[data-dot-commandes]').hidden = true
  const { data, error } = await supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(300)
  if (error) return fail(error, 'Chargement des commandes impossible')
  state.orders = data
  const today = new Date().toDateString()
  const todays = data.filter((o) => new Date(o.created_at).toDateString() === today && o.status !== 'annulee')
  const month = new Date().getMonth()
  const monthly = data.filter((o) => new Date(o.created_at).getMonth() === month && new Date(o.created_at).getFullYear() === new Date().getFullYear() && o.status === 'livree')
  const pending = data.filter((o) => o.status === 'nouvelle').length
  const list = data.filter(FILTERS[state.filter][1])

  v.innerHTML = `
    <div class="stats">
      <div class="stat"><small>Aujourd’hui</small><b>${todays.length}</b><span>commande${todays.length > 1 ? 's' : ''}</span></div>
      <div class="stat"><small>Ventes du jour</small><b>${fcfa(todays.reduce((t, o) => t + o.total, 0))}</b><span>hors annulées</span></div>
      <div class="stat ${pending ? 'hot' : ''}"><small>À confirmer</small><b>${pending}</b><span>nouvelle${pending > 1 ? 's' : ''}</span></div>
      <div class="stat"><small>Livré ce mois</small><b>${fcfa(monthly.reduce((t, o) => t + o.total, 0))}</b><span>${monthly.length} commande${monthly.length > 1 ? 's' : ''}</span></div>
    </div>
    <div class="filters" role="tablist">
      ${Object.entries(FILTERS).map(([k, [l, f]]) => `<button class="pill" data-filter="${k}" aria-pressed="${state.filter === k}">${l} <em>${data.filter(f).length}</em></button>`).join('')}
      <button class="pill" data-refresh aria-label="Actualiser">↻</button>
    </div>
    <div class="orders">
      ${list.length ? list.map(orderCard).join('') : '<p class="empty">Aucune commande ici pour le moment.<br>Les commandes passées sur le site arrivent ici automatiquement.</p>'}
    </div>`
  $$('[data-filter]', v).forEach((b) => b.addEventListener('click', () => {
    state.filter = b.dataset.filter
    ordersView(v)
  }))
  $('[data-refresh]', v).addEventListener('click', () => ordersView(v))
  v.addEventListener('click', onOrderAction)
}

const PAY_LABEL = { especes: 'Espèces', wave: 'Wave', orange_money: 'Orange Money' }

function orderCard(o) {
  const st = STATUS[o.status]
  const actions = {
    nouvelle: [['confirmee', 'Confirmer', 'btn-dark']],
    confirmee: o.mode === 'livraison' ? [['en_livraison', 'Partie en livraison', 'btn-dark'], ['livree', 'Livrée', 'btn-soft']] : [['livree', 'Récupérée', 'btn-dark']],
    en_livraison: [['livree', 'Livrée', 'btn-dark']],
    livree: [],
    annulee: [['nouvelle', 'Rétablir', 'btn-soft']],
  }[o.status]
  const msg = `Bonjour ${o.customer_name}, ici ${state.settings.name}. Nous avons bien reçu votre commande n° ${o.number} (${fcfa(o.total)}).`
  return `<article class="order ${o.status === 'nouvelle' ? 'is-new' : ''}">
    <header><strong>N° ${o.number}</strong><span class="status ${st.cls}">${st.label}</span><time>${fmtDate(o.created_at)}</time></header>
    <div class="who"><b>${esc(o.customer_name)}</b> · <a href="${telHref(o.customer_phone)}">${esc(o.customer_phone)}</a></div>
    <p class="where">${o.mode === 'livraison' ? `🛵 Livraison : ${esc(o.address)}` : '🏪 Retrait à la boutique'}</p>
    ${o.note ? `<p class="note">📝 ${esc(o.note)}</p>` : ''}
    <ul class="items">${o.items.map((i) => `<li><span>${i.qty} × ${esc(i.name)} ${esc(i.size)}</span><b>${fcfa(i.subtotal)}</b></li>`).join('')}</ul>
    <div class="order-total"><span>Total</span><b>${fcfa(o.total)}</b></div>
    <div class="pay-line">
      <span class="pay-tag pay-${o.payment_method}"><img src="/img/pay/${{ wave: 'wave', orange_money: 'orange-money' }[o.payment_method] || 'especes'}.webp" alt="" width="20" height="20">${PAY_LABEL[o.payment_method] || 'Espèces'}</span>
      <span class="paid ${o.paid ? 'ok' : ''}">${o.paid ? '✓ Payée' : o.payment_method === 'especes' ? 'À encaisser' : 'Paiement à vérifier'}</span>
      ${o.status !== 'annulee' ? `<button class="link" data-paid="${o.paid ? '0' : '1'}" data-id="${o.id}">${o.paid ? 'Marquer non payée' : 'Marquer payée'}</button>` : ''}
    </div>
    <div class="actions">
      <a class="btn btn-soft sm" href="${telHref(o.customer_phone)}">Appeler</a>
      <a class="btn btn-wa sm" href="${waHref(o.customer_phone, msg)}" target="_blank" rel="noopener">WhatsApp</a>
      ${actions.map(([s, l, c]) => `<button class="btn ${c} sm" data-status="${s}" data-id="${o.id}">${l}</button>`).join('')}
      ${['nouvelle', 'confirmee', 'en_livraison'].includes(o.status) ? `<button class="link danger" data-status="annulee" data-id="${o.id}">Annuler</button>` : ''}
    </div>
  </article>`
}

async function onOrderAction(e) {
  const p = e.target.closest('[data-paid]')
  if (p) {
    p.disabled = true
    const paid = p.dataset.paid === '1'
    const { error } = await supabase.from('orders').update({ paid }).eq('id', p.dataset.id)
    if (error) return fail(error, 'Mise à jour impossible')
    toast(paid ? 'Paiement enregistré' : 'Paiement annulé')
    e.currentTarget.removeEventListener('click', onOrderAction)
    return ordersView(e.currentTarget)
  }
  const b = e.target.closest('[data-status]')
  if (!b) return
  if (b.dataset.status === 'annulee' && !confirm('Annuler cette commande ?')) return
  b.disabled = true
  const { error } = await supabase.from('orders').update({ status: b.dataset.status }).eq('id', b.dataset.id)
  if (error) return fail(error, 'Mise à jour impossible')
  toast(`Commande : ${STATUS[b.dataset.status].label.toLowerCase()}`)
  e.currentTarget.removeEventListener('click', onOrderAction)
  ordersView(e.currentTarget)
}

/* ---------------- Produits ---------------- */

async function productsView(v) {
  const { data, error } = await supabase.from('products').select('*').order('position').order('created_at')
  if (error) return fail(error, 'Chargement des produits impossible')
  v.innerHTML = `
    <div class="view-head"><h1>Produits</h1><button class="btn btn-dark" data-new>+ Ajouter</button></div>
    <p class="hint">Astuce : pour un bel effet sur le site, photographiez la bouteille seule sur un fond uni (mur blanc). Une image PNG sans fond donne le meilleur résultat.</p>
    <div class="plist">
      ${data.map((p) => `<article class="prod ${p.active ? '' : 'off'}">
        <div class="prod-img" style="--bg:${esc(p.color)}">${p.image_url ? `<img src="${esc(p.image_url)}" alt="">` : ''}</div>
        <div class="prod-info">
          <strong>${esc(p.name)}</strong>
          <small>${(p.sizes || []).map((s) => `${esc(s.label)} : ${fcfa(s.price)}`).join(' · ') || 'Au verre seulement'}</small>
          <div class="toggles">
            <label class="switch"><input type="checkbox" data-toggle="in_stock" data-id="${p.id}" ${p.in_stock ? 'checked' : ''}><i></i> En stock</label>
            <label class="switch"><input type="checkbox" data-toggle="active" data-id="${p.id}" ${p.active ? 'checked' : ''}><i></i> Visible</label>
          </div>
        </div>
        <button class="btn btn-soft sm" data-edit="${p.id}">Modifier</button>
      </article>`).join('')}
    </div>`
  $('[data-new]', v).addEventListener('click', () => productForm(null, data.length + 1))
  $$('[data-edit]', v).forEach((b) => b.addEventListener('click', () => productForm(data.find((p) => p.id === b.dataset.edit))))
  $$('[data-toggle]', v).forEach((c) => c.addEventListener('change', async () => {
    const { error } = await supabase.from('products').update({ [c.dataset.toggle]: c.checked }).eq('id', c.dataset.id)
    if (error) {
      c.checked = !c.checked
      return fail(error)
    }
    c.closest('.prod').classList.toggle('off', !$('[data-toggle=active]', c.closest('.prod')).checked)
    toast('Enregistré')
  }))
}

function sizeRow(s = {}) {
  return `<div class="size-row">
    <input name="s_label" placeholder="Format (ex. 1 L)" value="${esc(s.label ?? '')}" aria-label="Format">
    <input name="s_price" type="number" inputmode="numeric" min="0" step="50" placeholder="Prix" value="${s.price ?? ''}" aria-label="Prix en francs">
    <input name="s_old" type="number" inputmode="numeric" min="0" step="50" placeholder="Ancien prix" value="${s.old_price ?? ''}" aria-label="Ancien prix (promo)">
    <button type="button" class="icon-btn" data-del-size aria-label="Supprimer ce format">✕</button>
  </div>`
}

function productForm(p, position = 0) {
  const isNew = !p
  p ||= { name: '', tagline: '', description: '', color: COLORS[0], sizes: [{ label: '1 L', price: '' }, { label: '1,5 L', price: '' }], glass_prices: [], in_hero: true, in_stock: true, active: true, position }
  sheet(`<form class="form sheet-body" novalidate>
      <div class="sheet-head"><h2>${isNew ? 'Nouveau produit' : esc(p.name)}</h2><button type="button" class="icon-btn" data-close aria-label="Fermer">✕</button></div>
      ${photoInput('photo', p.image_url, { label: 'Photo du produit', bg: p.color })}
      <label class="field"><span>Nom</span><input name="name" required maxlength="80" value="${esc(p.name)}"></label>
      <label class="field"><span>Accroche (3 mots)</span><input name="tagline" maxlength="80" placeholder="Fraîcheur · Énergie · Bien-être" value="${esc(p.tagline)}"></label>
      <label class="field"><span>Description</span><textarea name="description" rows="3" maxlength="400">${esc(p.description)}</textarea></label>
      <div class="field"><span>Couleur du fond sur le site</span>
        <div class="swatches">${COLORS.map((c) => `<button type="button" class="swatch" style="--c:${c}" data-swatch="${c}" aria-label="Couleur ${c}"></button>`).join('')}
          <input type="color" name="color" value="${esc(p.color)}" aria-label="Autre couleur"></div>
      </div>
      <div class="field"><span>Formats et prix (en F CFA)</span>
        <div data-sizes>${(p.sizes || []).map(sizeRow).join('')}</div>
        <button type="button" class="link" data-add-size>+ Ajouter un format</button>
        <small class="muted">Mettez un « ancien prix » pour afficher une promo barrée.</small>
      </div>
      <label class="field"><span>Prix au verre (séparés par des virgules)</span><input name="glass" inputmode="numeric" placeholder="100, 150, 200" value="${esc((p.glass_prices || []).join(', '))}"></label>
      <div class="checks">
        <label class="switch"><input type="checkbox" name="in_stock" ${p.in_stock ? 'checked' : ''}><i></i> En stock</label>
        <label class="switch"><input type="checkbox" name="active" ${p.active ? 'checked' : ''}><i></i> Visible sur le site</label>
        <label class="switch"><input type="checkbox" name="in_hero" ${p.in_hero ? 'checked' : ''}><i></i> Dans le grand carrousel</label>
      </div>
      <label class="field"><span>Ordre d’affichage</span><input name="position" type="number" inputmode="numeric" value="${p.position ?? 0}"></label>
      <p class="error" data-error hidden></p>
      <div class="sheet-foot">
        ${isNew ? '' : '<button type="button" class="link danger" data-delete>Supprimer</button>'}
        <button class="btn btn-dark" type="submit">Enregistrer</button>
      </div>
    </form>`, (d) => {
    const form = $('form', d)
    bindPhotoPreview(d)
    const setColor = (c) => {
      form.color.value = c
      $('.photo', d).style.setProperty('--bg', c)
      $$('[data-swatch]', d).forEach((s) => s.setAttribute('aria-pressed', s.dataset.swatch === c))
    }
    setColor(p.color)
    $$('[data-swatch]', d).forEach((s) => s.addEventListener('click', () => setColor(s.dataset.swatch)))
    form.color.addEventListener('input', () => setColor(form.color.value))
    $('[data-add-size]', d).addEventListener('click', () => $('[data-sizes]', d).insertAdjacentHTML('beforeend', sizeRow()))
    $('[data-sizes]', d).addEventListener('click', (e) => e.target.closest('[data-del-size]')?.closest('.size-row').remove())
    $('[data-delete]', d)?.addEventListener('click', async () => {
      if (!confirm(`Supprimer « ${p.name} » ? Les anciennes commandes restent visibles.`)) return
      const { error } = await supabase.from('products').delete().eq('id', p.id)
      if (error) return fail(error, 'Suppression impossible')
      await removeStored(p.image_url)
      d.close()
      toast('Produit supprimé')
      go('produits')
    })
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const err = $('[data-error]', form)
      const labels = $$('[name=s_label]', form).map((i) => i.value.trim())
      const prices = $$('[name=s_price]', form).map((i) => i.value)
      const olds = $$('[name=s_old]', form).map((i) => i.value)
      const sizes = labels.map((label, k) => ({ label, price: Number(prices[k]), old_price: olds[k] ? Number(olds[k]) : null })).filter((s) => s.label)
      const problems = []
      if (!form.name.value.trim()) problems.push('Indiquez le nom du produit.')
      if (sizes.some((s) => !(s.price > 0))) problems.push('Chaque format doit avoir un prix.')
      if (new Set(sizes.map((s) => s.label)).size !== sizes.length) problems.push('Deux formats ont le même nom.')
      const glass = form.glass.value.split(/[,;\s]+/).filter(Boolean).map(Number)
      if (glass.some((n) => !Number.isInteger(n) || n <= 0)) problems.push('Les prix au verre doivent être des nombres.')
      if (problems.length) {
        err.textContent = problems.join(' ')
        err.hidden = false
        return
      }
      const btn = $('button[type=submit]', form)
      btn.disabled = true
      btn.textContent = 'Enregistrement…'
      try {
        const row = {
          name: form.name.value.trim(), tagline: form.tagline.value.trim(), description: form.description.value.trim(),
          color: form.color.value, sizes, glass_prices: glass, in_stock: form.in_stock.checked, active: form.active.checked,
          in_hero: form.in_hero.checked, position: Number(form.position.value) || 0,
        }
        const file = form.photo.files[0]
        if (file) row.image_url = await upload(file, 'products')
        const q = isNew ? supabase.from('products').insert(row) : supabase.from('products').update(row).eq('id', p.id)
        const { error } = await q
        if (error) throw error
        if (file && !isNew) await removeStored(p.image_url)
        d.close()
        toast('Produit enregistré')
        go('produits')
      } catch (er) {
        btn.disabled = false
        btn.textContent = 'Enregistrer'
        err.textContent = `Enregistrement impossible : ${er.message}`
        err.hidden = false
      }
    })
  })
}

/* ---------------- Affiches ---------------- */

async function postersView(v) {
  const { data, error } = await supabase.from('posters').select('*').order('position').order('created_at', { ascending: false })
  if (error) return fail(error, 'Chargement des affiches impossible')
  const today = new Date().toISOString().slice(0, 10)
  const live = (a) => a.active && (!a.starts_on || a.starts_on <= today) && (!a.ends_on || a.ends_on >= today)
  v.innerHTML = `
    <div class="view-head"><h1>Affiches</h1><button class="btn btn-dark" data-new>+ Publier</button></div>
    <p class="hint">Publiez vos affiches publicitaires depuis votre téléphone : elles apparaissent tout de suite sur le site, dans « Nos promos et nouveautés ». Ajoutez une date de fin pour qu’une promo disparaisse toute seule.</p>
    <div class="posters-grid">
      ${data.length ? data.map((a) => `<article class="aff ${live(a) ? '' : 'off'}">
        <img src="${esc(a.image_url)}" alt="" loading="lazy">
        <div><strong>${esc(a.title || 'Sans titre')}</strong>
          <small>${live(a) ? '● En ligne' : a.active ? 'Programmée ou terminée' : 'Masquée'}${a.ends_on ? ` · jusqu’au ${new Date(a.ends_on).toLocaleDateString('fr-FR')}` : ''}</small>
          <button class="btn btn-soft sm" data-edit="${a.id}">Modifier</button></div>
      </article>`).join('') : '<p class="empty">Aucune affiche. Touchez « Publier » pour ajouter la première.</p>'}
    </div>`
  $('[data-new]', v).addEventListener('click', () => posterForm(null))
  $$('[data-edit]', v).forEach((b) => b.addEventListener('click', () => posterForm(data.find((a) => a.id === b.dataset.edit))))
}

function posterForm(a) {
  const isNew = !a
  a ||= { title: '', caption: '', image_url: '', starts_on: '', ends_on: '', active: true, position: 0 }
  sheet(`<form class="form sheet-body" novalidate>
      <div class="sheet-head"><h2>${isNew ? 'Nouvelle affiche' : 'Modifier l’affiche'}</h2><button type="button" class="icon-btn" data-close aria-label="Fermer">✕</button></div>
      ${photoInput('photo', a.image_url, { label: 'Image de l’affiche' })}
      <label class="field"><span>Titre</span><input name="title" maxlength="80" placeholder="Ex. : Promo Tabaski" value="${esc(a.title)}"></label>
      <label class="field"><span>Texte court</span><textarea name="caption" rows="2" maxlength="200" placeholder="Ex. : -20 % sur le Wass Bouy 1,5 L">${esc(a.caption)}</textarea></label>
      <div class="two">
        <label class="field"><span>Début (facultatif)</span><input name="starts_on" type="date" value="${esc(a.starts_on || '')}"></label>
        <label class="field"><span>Fin (facultatif)</span><input name="ends_on" type="date" value="${esc(a.ends_on || '')}"></label>
      </div>
      <div class="checks"><label class="switch"><input type="checkbox" name="active" ${a.active ? 'checked' : ''}><i></i> Afficher sur le site</label></div>
      <label class="field"><span>Ordre d’affichage</span><input name="position" type="number" inputmode="numeric" value="${a.position ?? 0}"></label>
      <p class="error" data-error hidden></p>
      <div class="sheet-foot">
        ${isNew ? '' : '<button type="button" class="link danger" data-delete>Supprimer</button>'}
        <button class="btn btn-dark" type="submit">${isNew ? 'Publier' : 'Enregistrer'}</button>
      </div>
    </form>`, (d) => {
    const form = $('form', d)
    bindPhotoPreview(d)
    $('[data-delete]', d)?.addEventListener('click', async () => {
      if (!confirm('Supprimer cette affiche ?')) return
      const { error } = await supabase.from('posters').delete().eq('id', a.id)
      if (error) return fail(error, 'Suppression impossible')
      await removeStored(a.image_url)
      d.close()
      toast('Affiche supprimée')
      go('affiches')
    })
    form.addEventListener('submit', async (e) => {
      e.preventDefault()
      const err = $('[data-error]', form)
      const file = form.photo.files[0]
      if (!file && !a.image_url) {
        err.textContent = 'Choisissez une image.'
        err.hidden = false
        return
      }
      if (form.starts_on.value && form.ends_on.value && form.ends_on.value < form.starts_on.value) {
        err.textContent = 'La date de fin est avant la date de début.'
        err.hidden = false
        return
      }
      const btn = $('button[type=submit]', form)
      btn.disabled = true
      btn.textContent = 'Envoi…'
      try {
        const row = {
          title: form.title.value.trim(), caption: form.caption.value.trim(), active: form.active.checked,
          starts_on: form.starts_on.value || null, ends_on: form.ends_on.value || null, position: Number(form.position.value) || 0,
        }
        if (file) row.image_url = await upload(file, 'posters')
        const { error } = isNew ? await supabase.from('posters').insert(row) : await supabase.from('posters').update(row).eq('id', a.id)
        if (error) throw error
        if (file && !isNew) await removeStored(a.image_url)
        d.close()
        toast(isNew ? 'Affiche publiée' : 'Affiche enregistrée')
        go('affiches')
      } catch (er) {
        btn.disabled = false
        btn.textContent = 'Réessayer'
        err.textContent = `Envoi impossible : ${er.message}`
        err.hidden = false
      }
    })
  })
}

/* ---------------- Entreprise ---------------- */

async function settingsView(v) {
  const [{ data: s, error }, emails] = await Promise.all([
    supabase.from('settings').select('*').eq('id', 1).single(),
    supabase.from('admin_emails').select('email').order('email'),
  ])
  if (error) return fail(error, 'Chargement impossible')
  state.settings = s
  const f = (name, label, opts = {}) => {
    const val = esc(s[name] ?? '')
    const input = opts.area
      ? `<textarea name="${name}" rows="${opts.rows || 3}" maxlength="${opts.max || 1500}" placeholder="${esc(opts.ph || '')}">${val}</textarea>`
      : `<input name="${name}" type="${opts.type || 'text'}" ${opts.type === 'tel' ? 'inputmode="tel"' : ''} maxlength="${opts.max || 200}" placeholder="${esc(opts.ph || '')}" value="${val}">`
    return `<label class="field"><span>${label}</span>${input}${opts.help ? `<small class="muted">${opts.help}</small>` : ''}</label>`
  }
  v.innerHTML = `
    <div class="view-head"><h1>Entreprise</h1></div>
    <form class="form card" data-settings novalidate>
      <label class="switch big"><input type="checkbox" name="shop_open" ${s.shop_open ? 'checked' : ''}><i></i> Accepter les commandes en ligne</label>
      <h2>Identité</h2>
      ${photoInput('logo', s.logo_url, { label: 'Logo' })}
      ${f('name', 'Nom de l’entreprise', { max: 80 })}
      ${f('slogan', 'Slogan', { max: 120 })}
      <h2>Notre histoire</h2>
      ${f('about_title', 'Titre', { max: 120 })}
      ${f('about', 'Présentation de l’entreprise', { area: true, rows: 5 })}
      <h2>Le fondateur</h2>
      <p class="hint">Cette partie s’affiche sur le site dès que le nom est rempli.</p>
      ${photoInput('founder_photo', s.founder_photo_url, { label: 'Photo du fondateur', round: true })}
      ${f('founder_name', 'Nom', { max: 80, ph: 'Prénom Nom' })}
      ${f('founder_role', 'Fonction', { max: 80, ph: 'Fondateur' })}
      ${f('founder_message', 'Son mot aux clients', { area: true, rows: 4, max: 800, ph: 'Pourquoi j’ai créé Seydina Wass…' })}
      <h2>Contact</h2>
      ${f('phone1', 'Téléphone 1', { type: 'tel', max: 30 })}
      ${f('phone2', 'Téléphone 2', { type: 'tel', max: 30 })}
      ${f('whatsapp', 'Numéro WhatsApp qui reçoit les commandes', { type: 'tel', max: 30, help: 'Avec l’indicatif : 221 77 000 00 00' })}
      ${f('address', 'Adresse', { max: 160 })}
      ${f('hours', 'Horaires', { area: true, rows: 2, max: 300, ph: 'Tous les jours, 8 h – 22 h' })}
      ${f('delivery_note', 'Infos livraison', { area: true, rows: 2, max: 300 })}
      ${f('map_url', 'Lien de carte Google Maps (facultatif)', { max: 600, help: 'Laissez vide : la carte utilise l’adresse.' })}
      <h2>Paiement Wave et Orange Money</h2>
      <p class="hint">Remplissez un numéro pour proposer ce moyen de paiement aux clients. Laissez vide pour le masquer. Le paiement en espèces reste toujours proposé.</p>
      ${f('wave_number', 'Numéro Wave qui reçoit les paiements', { type: 'tel', max: 30, ph: '77 000 00 00' })}
      ${f('wave_link', 'Lien de paiement Wave Business (facultatif)', { max: 300, ph: 'https://pay.wave.com/…', help: 'Si vous avez un compte Wave Business, collez ici votre lien de paiement : le client aura un bouton « Payer avec Wave ».' })}
      ${f('om_number', 'Numéro Orange Money qui reçoit les paiements', { type: 'tel', max: 30, ph: '77 000 00 00' })}
      ${f('pay_name', 'Nom du titulaire affiché aux clients', { max: 80, ph: 'Prénom Nom', help: 'Le client vérifie ce nom avant d’envoyer l’argent.' })}
      <h2>Réseaux sociaux</h2>
      ${f('instagram', 'Instagram', { ph: '@seydinawass' })}
      ${f('facebook', 'Facebook', { ph: 'Lien ou nom de la page' })}
      ${f('tiktok', 'TikTok', { ph: '@seydinawass' })}
      <p class="error" data-error hidden></p>
      <div class="sticky-save"><button class="btn btn-dark btn-block" type="submit">Enregistrer</button></div>
    </form>

    <section class="card">
      <h2>Accès à l’espace gérant</h2>
      <p class="hint">Ces adresses e-mail peuvent créer un compte et gérer la boutique.</p>
      <ul class="emails">${(emails.data || []).map((e) => `<li><span>${esc(e.email)}</span>${e.email === state.user.email.toLowerCase() ? '<em>vous</em>' : `<button class="link danger" data-del-email="${esc(e.email)}">Retirer</button>`}</li>`).join('')}</ul>
      <form class="inline" data-add-email novalidate>
        <input name="email" type="email" placeholder="adresse@exemple.com" aria-label="Adresse e-mail à autoriser" required>
        <button class="btn btn-soft">Autoriser</button>
      </form>
      <h2>Mon mot de passe</h2>
      <form class="inline" data-pwd novalidate>
        <input name="password" type="password" minlength="8" autocomplete="new-password" placeholder="Nouveau mot de passe (8 caractères min.)" aria-label="Nouveau mot de passe">
        <button class="btn btn-soft">Changer</button>
      </form>
    </section>`
  bindPhotoPreview(v)

  const form = $('[data-settings]', v)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const err = $('[data-error]', form)
    const btn = $('button[type=submit]', form)
    if (!form.name.value.trim()) {
      err.textContent = 'Indiquez le nom de l’entreprise.'
      err.hidden = false
      return
    }
    btn.disabled = true
    btn.textContent = 'Enregistrement…'
    try {
      const row = {}
      for (const k of ['name', 'slogan', 'about_title', 'about', 'founder_name', 'founder_role', 'founder_message', 'phone1', 'phone2', 'whatsapp', 'address', 'hours', 'delivery_note', 'map_url', 'instagram', 'facebook', 'tiktok', 'wave_number', 'wave_link', 'om_number', 'pay_name'])
        row[k] = form[k].value.trim()
      row.whatsapp = row.whatsapp.replace(/[^\d+]/g, '')
      if (row.wave_link && !/^https:\/\//.test(row.wave_link)) throw new Error('le lien Wave doit commencer par https://')
      row.shop_open = form.shop_open.checked
      const old = { logo_url: s.logo_url, founder_photo_url: s.founder_photo_url }
      if (form.logo.files[0]) row.logo_url = await upload(form.logo.files[0], 'brand')
      if (form.founder_photo.files[0]) row.founder_photo_url = await upload(form.founder_photo.files[0], 'brand')
      const { error } = await supabase.from('settings').update(row).eq('id', 1)
      if (error) throw error
      if (row.logo_url) await removeStored(old.logo_url)
      if (row.founder_photo_url) await removeStored(old.founder_photo_url)
      toast('Informations enregistrées')
      state.settings = { ...s, ...row }
      settingsView(v)
    } catch (er) {
      err.textContent = `Enregistrement impossible : ${er.message}`
      err.hidden = false
    } finally {
      btn.disabled = false
      btn.textContent = 'Enregistrer'
    }
  })

  $('[data-add-email]', v).addEventListener('submit', async (e) => {
    e.preventDefault()
    const email = e.currentTarget.email.value.trim().toLowerCase()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Adresse e-mail invalide', true)
    const { error } = await supabase.from('admin_emails').insert({ email })
    if (error) return fail(error)
    toast(`${email} peut maintenant créer son compte`)
    settingsView(v)
  })
  $$('[data-del-email]', v).forEach((b) => b.addEventListener('click', async () => {
    if (!confirm(`Retirer l’accès de ${b.dataset.delEmail} ?`)) return
    const { error } = await supabase.rpc('revoke_admin', { p_email: b.dataset.delEmail })
    if (error) return fail(error)
    toast('Accès retiré')
    settingsView(v)
  }))
  $('[data-pwd]', v).addEventListener('submit', async (e) => {
    e.preventDefault()
    const p = e.currentTarget.password.value
    if (p.length < 8) return toast('8 caractères minimum', true)
    const { error } = await supabase.auth.updateUser({ password: p })
    if (error) return fail(error)
    e.currentTarget.reset()
    toast('Mot de passe changé')
  })
}

start()
