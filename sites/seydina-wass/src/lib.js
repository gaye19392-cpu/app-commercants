import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from './config.js'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

export const fcfa = (n) => `${Number(n || 0).toLocaleString('fr-FR').replace(/ | /g, ' ')} F`

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

export const telHref = (p) => `tel:${String(p || '').replace(/[^0-9+]/g, '')}`

export function waNumber(p) {
  let d = String(p || '').replace(/\D/g, '')
  if (d.length === 9) d = '221' + d
  return d
}

export const waHref = (phone, text) => `https://wa.me/${waNumber(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`

// Mélange une couleur hex avec du blanc (t>0) ou du noir (t<0)
export function shade(hex, t) {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(t >= 0 ? c + (255 - c) * t : c * (1 + t)),
  )
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`
}
