// Cardinal: copertine dei volumi da MangaDex.
import { DAY, cleanDesc, readJSON } from './core.js';
import { aniFresh, aniGet, aniKey, aniPut, gql } from './anilist.js';
import { afterPageChange } from './router.js';
import { detail, drawCovers, drawVolumes } from './detail.js';

/* ---------------- Copertine dei singoli volumi, da MangaDex ----------------
   Passano dalle funzioni di Vercel in /api (MangaDex non accetta chiamate dirette da altri siti):
   /api/mangadex trova la serie con lo stesso ID AniList e ne elenca le copertine per volume (italiana se c'è,
   poi giapponese, poi inglese), /api/mdcover passa la miniatura. Elenco salvato sul dispositivo per 7 giorni.
   Le regole di MangaDex chiedono di citarli (lo fa il pannello dei volumi) e niente pubblicità o servizi a pagamento. */
const MD_KEY = 'cardinal-mangadex';
const MD_TTL = 7 * DAY;
const mdStore = readJSON(MD_KEY) || {};
export const mdOf = id => mdStore[id]?.data || null;
// le copie salvate prima delle varianti vanno richieste di nuovo
export const mdFresh = id => !!mdStore[id] && Date.now() - mdStore[id].at < MD_TTL && (!mdStore[id].data || !!mdStore[id].data.variants);
export const mdURL = (d, f, big) => `/api/mdcover?m=${d.id}&f=${encodeURIComponent(f)}${big ? '&s=512' : ''}`;
export const mdCover = (id, n) => { const d = mdOf(id), f = d?.covers?.[n]; return f ? mdURL(d, f) : null; };
let mdWrite = null;
const mdInflight = new Map();
export function mdFetch(s) {
  const id = String(s.id);
  if (mdInflight.has(id)) return mdInflight.get(id);
  const q = new URLSearchParams({ al: id, t: s.titleRomaji || '', e: s.titleEnglish || '' });
  const p = fetch(`api/mangadex?${q}`).then(r => { if (!r.ok) throw new Error('MangaDex ' + r.status); return r.json(); }).then(d => {
    const data = d.id && Object.keys(d.covers || {}).length ? { id: d.id, covers: d.covers, locales: d.locales, variants: d.variants || {} } : null;
    mdStore[id] = { at: Date.now(), data };
    if (!mdWrite) mdWrite = setTimeout(() => afterPageChange().then(() => {
      mdWrite = null;
      try { localStorage.setItem(MD_KEY, JSON.stringify(mdStore)); } catch {}
    }), 400);
    return data;
  }).finally(() => mdInflight.delete(id));
  mdInflight.set(id, p);
  return p;
}
// nella scheda: se mancano le copertine dei volumi si chiedono, e arrivate si ridisegna solo il pannello dei volumi
export function mdLoad(id, s) {
  if (mdFresh(id) || !s || !(s.titleRomaji || s.titleEnglish)) return;
  const before = JSON.stringify(mdOf(id));
  mdFetch(s).then(d => afterPageChange().then(() => { if (detail?.id === id && JSON.stringify(d) !== before) { drawVolumes(); drawCovers(); } }), () => {});
}

const inflight = new Map();
// { data, cached } dalla cache se fresca, altrimenti dalla rete (una sola richiesta per volta per la stessa cosa);
// se la rete fallisce ma c'è una copia vecchia, si usa quella.
export function aniQuery(kind, key, query, vars) {
  const hit = aniGet(kind, key);
  if (aniFresh(hit)) return Promise.resolve({ data: hit.data, cached: true });
  const k = `${kind}:${aniKey(kind, key)}`;
  if (inflight.has(k)) return inflight.get(k);
  const p = gql(query, vars)
    .then(data => { aniPut(kind, key, data); return { data, cached: false }; },
          e => { if (hit) return { data: hit.data, cached: true, stale: true }; throw e; })
    .finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

export function fromMedia(m) {
  const s = {
    id: m.id,
    titleRomaji: m.title?.romaji || null,
    titleEnglish: m.title?.english || null,
    titleNative: m.title?.native || null,
    format: m.format, status: m.status,
    apiVolumes: m.volumes ?? null, chapters: m.chapters ?? null,
    year: m.startDate?.year ?? null,
    cover: m.coverImage?.extraLarge || m.coverImage?.large || null,
    thumb: m.coverImage?.large || null,
    color: m.coverImage?.color || null,
  };
  if ('isAdult' in m) s.ani18 = !!m.isAdult;
  if ('description' in m) {
    s.description = cleanDesc(m.description);
    s.genres = m.genres || [];
    s.score = m.averageScore ?? null;
    s.endYear = m.endDate?.year ?? null;
    s.url = m.siteUrl;
    const edges = m.staff?.edges || [];
    const authors = edges.filter(e => /story|art|original/i.test(e.role)).map(e => e.node.name.full);
    s.authors = [...new Set(authors.length ? authors : edges.slice(0, 2).map(e => e.node.name.full))];
    s.fetchedAt = Date.now();
  }
  return s;
}
