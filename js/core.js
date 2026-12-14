// Cardinal: costanti e utilità senza dipendenze (caricato per primo).

export const KEY = 'cardinal-v1';
export const API = 'https://graphql.anilist.co';
export const MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;
export const DEFAULTS = { accent: '#9D8CFF', glass: 0.5, blur: 16, depth: 0.6, scan: true, boot: true, titles: 'english', faceOut: true, spineArt: true, libSort: 'recent', libFlip: false, nsfwOk: false, nsfwMerge: false };
export const PRESETS = [
  { name: 'Cardinal', hex: '#9D8CFF' },
  { name: 'Sistema', hex: '#5CE1E6' },
  { name: 'Allarme', hex: '#FF5C7A' },
  { name: 'Fosforo', hex: '#7CFFA0' },
  { name: 'Ambra', hex: '#FFB547' },
  { name: 'Ghiaccio', hex: '#DDE3FF' },
];
export const STATUS = { FINISHED: 'Concluso', RELEASING: 'In corso', NOT_YET_RELEASED: 'Non ancora uscito', CANCELLED: 'Interrotto', HIATUS: 'In pausa' };
export const FORMAT = { MANGA: 'Manga', NOVEL: 'Light novel', ONE_SHOT: 'One shot' };
// Arrivo dal link della mail di conferma (?confermato=1, oppure #...type=signup / #error=...)
export const ARRIVAL = (() => {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#\/?/, ''));
  // ritorno da Google (?google=1 accesso, ?google=link collegamento dal profilo)
  if (q.has('google')) {
    const err = h.get('error_code') || h.get('error') || q.get('error_code') || q.get('error');
    return { kind: 'google', link: q.get('google') === 'link', error: err ? { code: err, text: h.get('error_description') || q.get('error_description') || '' } : null };
  }
  // link della mail "Password dimenticata?"
  if (q.has('nuova-password') || h.get('type') === 'recovery') {
    const err = h.get('error_code') || h.get('error') || q.get('error_code') || q.get('error');
    return { kind: 'recovery', error: err ? { code: err, text: h.get('error_description') || q.get('error_description') || '' } : null };
  }
  if (h.get('error') || h.get('error_code') || q.get('error_code')) return { kind: 'error', code: h.get('error_code') || q.get('error_code') || h.get('error'), text: h.get('error_description') || q.get('error_description') };
  if (q.has('confermato') || h.get('type') === 'signup') return { kind: 'confirmed' };
  return null;
})();
export const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
/** @type {(s: string, r?: ParentNode) => any} */
export const $ = (s, r = document) => r.querySelector(s);
/** @type {(s: string, r?: ParentNode) => any[]} */
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cssUrl = u => u ? `url("${String(u).replace(/["\\\n]/g, '')}")` : 'none';
export const hash = n => { let x = Number(n) || 0; x = ((x >>> 16) ^ x) * 0x45d9f3b; return ((x >>> 16) ^ x) >>> 0; };
export function cleanDesc(raw) {
  if (!raw) return '';
  const withBreaks = raw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n');
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}
export function luminance(hex) {
  const m = hex.replace('#', '').match(/.{2}/g); if (!m) return 1;
  const [r, g, b] = m.map(h => { const c = parseInt(h, 16) / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}
export const FIELDS = `id isAdult title { romaji english native } format status volumes chapters startDate { year } coverImage { large extraLarge color }`;
export const DAY = 864e5;
