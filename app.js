// Cardinal: archivio personale dei manga, volume per volume.
// Dati delle serie da AniList (GraphQL pubblico, niente chiave). Tutto il resto in localStorage.

import { NEWS } from './news.js';

const KEY = 'cardinal-v1';
const API = 'https://graphql.anilist.co';
const MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS = { accent: '#9D8CFF', glass: 0.5, blur: 16, depth: 0.6, scan: true, boot: true, titles: 'english', faceOut: true, spineArt: true, libSort: 'recent', libFlip: false, nsfwOk: false, nsfwMerge: false };
const PRESETS = [
  { name: 'Cardinal', hex: '#9D8CFF' },
  { name: 'Sistema', hex: '#5CE1E6' },
  { name: 'Allarme', hex: '#FF5C7A' },
  { name: 'Fosforo', hex: '#7CFFA0' },
  { name: 'Ambra', hex: '#FFB547' },
  { name: 'Ghiaccio', hex: '#DDE3FF' },
];
const STATUS = { FINISHED: 'Concluso', RELEASING: 'In corso', NOT_YET_RELEASED: 'Non ancora uscito', CANCELLED: 'Interrotto', HIATUS: 'In pausa' };
const FORMAT = { MANGA: 'Manga', NOVEL: 'Light novel', ONE_SHOT: 'One shot' };

// Arrivo dal link della mail di conferma (?confermato=1, oppure #...type=signup / #error=...)
const ARRIVAL = (() => {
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

/* ---------------- Stato ---------------- */
// Ogni account ha la sua copia locale (chiave cardinal-v1:<id utente>): senza accesso non si vede nessun dato.
// cardinal-look conserva solo l'aspetto (colore, vetro…) per la pagina di accesso.
const LOOK_KEY = 'cardinal-look';
const LOOK_FIELDS = ['accent', 'glass', 'blur', 'depth', 'scan'];
let UID = null;
const keyFor = uid => `${KEY}:${uid}`;
const readJSON = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const normalize = d => (d && d.series ? { series: d.series, settings: { ...DEFAULTS, ...d.settings }, deleted: d.deleted || {}, settingsAt: d.settingsAt || 0, syncedAt: d.syncedAt || 0, tag: d.tag || null, lists: d.lists || {}, listsDeleted: d.listsDeleted || {}, shares: d.shares || {}, shareSig: d.shareSig || {} } : null);
const blankDB = () => ({ series: {}, settings: { ...DEFAULTS, ...(readJSON(LOOK_KEY) || {}) }, deleted: {}, settingsAt: 0, lists: {}, listsDeleted: {}, shares: {}, shareSig: {} });
let DB = blankDB();

function persist() {
  if (!UID) return;
  try {
    localStorage.setItem(keyFor(UID), JSON.stringify(DB));
    localStorage.setItem(LOOK_KEY, JSON.stringify(Object.fromEntries(LOOK_FIELDS.map(k => [k, DB.settings[k]]))));
  } catch { toast('Non riesco a salvare: lo spazio del browser è pieno. Esporta un backup da Sistema.'); }
}

// Cambio di account (accesso, uscita): carica la libreria di quell'account e azzera tutto il resto.
// La libreria salvata prima che esistessero gli account (chiave cardinal-v1) passa al primo account che entra.
function switchUser(uid) {
  if (uid === UID) return;
  UID = uid;
  if (uid) {
    try { localStorage.setItem('cardinal-known', '1'); } catch {}
    let d = normalize(readJSON(keyFor(uid)));
    if (!d) {
      d = normalize(readJSON(KEY)) || blankDB();
      try { localStorage.removeItem(KEY); localStorage.removeItem('cardinal-gate'); } catch {}
      DB = d; persist();
    }
    DB = d;
  } else DB = blankDB();
  detail = null;
  if (NSFW) { NSFW = false; document.documentElement.classList.remove('nsfw'); }
  Object.assign(searchState, { q: '', results: null, error: null, loading: false, genre: null });
  libUI.filter = '';
  shelvesEntered = false;
  profileEditing = false;
  applySettings(); updateTopStat();
}
const signedIn = () => !!UID;
function save() {
  const fresh = checkAchievements();
  persist(); Sync?.schedule(); drawNet();
  if (fresh.length) announce(fresh);
}
let Sync = null;

// ogni modifica a una serie o alle impostazioni lascia l'ora: in sincronizzazione vince la più recente
function touch(id) { if (DB.series[id]) DB.series[id].updatedAt = Date.now(); delete DB.deleted[id]; }
function bury(id) { DB.deleted[id] = Date.now(); delete DB.series[id]; }
function settingsTouched() { DB.settingsAt = Date.now(); }
// le liste con nome funzionano come le serie: ora dell'ultima modifica e lapidi per quelle eliminate
function touchList(id) { if (DB.lists[id]) DB.lists[id].updatedAt = Date.now(); delete DB.listsDeleted[id]; }
function buryList(id) { DB.listsDeleted[id] = Date.now(); delete DB.lists[id]; }

/* ---------------- Utilità ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssUrl = u => u ? `url("${String(u).replace(/["\\\n]/g, '')}")` : 'none';
const hash = n => { let x = Number(n) || 0; x = ((x >>> 16) ^ x) * 0x45d9f3b; return ((x >>> 16) ^ x) >>> 0; };

const titleOf = s => (DB.settings.titles === 'english' ? (s.titleEnglish || s.titleRomaji) : (s.titleRomaji || s.titleEnglish)) || s.titleNative || 'Senza titolo';
const altTitleOf = s => (DB.settings.titles === 'english' ? s.titleRomaji : s.titleEnglish);
// volumi della serie: quelli scritti da te, altrimenti quelli usciti in Italia (Wikipedia), altrimenti quelli di AniList
const baseVolumes = s => itOf(s.id)?.vols ?? s.apiVolumes ?? null;
const totalOf = s => s.totalOverride ?? baseVolumes(s);
const ownedOf = id => DB.series[id]?.owned || [];
const slotsOf = s => Math.max(totalOf(s) || 0, ...(s.owned?.length ? s.owned : [0]));
const volWord = n => (n === 1 ? 'volume' : 'volumi');

/* ---------------- Modalità +18 ----------------
   Una seconda libreria, per i manga per adulti, che non si vede: si apre tenendo premuto il logo (1,5 s).
   Le serie hanno adult: true (nei dati della serie, salvati online come il resto); ani18 = per adulti secondo AniList.
   La modalità vive solo in memoria: ogni apertura dell'app riparte in modalità normale.
   In modalità normale le serie +18 non compaiono da nessuna parte (libreria, numeri, profilo, obiettivi, liste, Cerca);
   in modalità +18 si vedono solo loro, o tutto insieme con "Unisci le librerie" (DB.settings.nsfwMerge).
   I link pubblici, il profilo e gli obiettivi contano sempre solo la libreria normale. */
let NSFW = false;
const NSFW_RED = '#ff0022';
const adultOf = s => !!(s?.adult || s?.ani18);
const shownNow = s => (NSFW ? adultOf(s) || !!DB.settings.nsfwMerge : !adultOf(s));
const libList = () => Object.values(DB.series).filter(shownNow);
const cleanList = () => Object.values(DB.series).filter(s => !adultOf(s));
// le richieste ad AniList: in modalità normale niente contenuti per adulti; in modalità +18 tendenze e generi solo per adulti
const aniAdult = (q, only) => (NSFW ? q.replace('isAdult: false', only ? 'isAdult: true' : '').replace(/,\s*,/g, ',') : q);
const aniKey18 = k => (NSFW ? `18:${k}` : k);

function cleanDesc(raw) {
  if (!raw) return '';
  const withBreaks = raw.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n');
  const doc = new DOMParser().parseFromString(withBreaks, 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

function luminance(hex) {
  const m = hex.replace('#', '').match(/.{2}/g); if (!m) return 1;
  const [r, g, b] = m.map(h => { const c = parseInt(h, 16) / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
  return .2126 * r + .7152 * g + .0722 * b;
}

/* ---------------- AniList ---------------- */
const FIELDS = `id isAdult title { romaji english native } format status volumes chapters startDate { year } coverImage { large extraLarge color }`;
const Q_SEARCH = `query ($q: String) { Page(page: 1, perPage: 30) { media(search: $q, type: MANGA, sort: SEARCH_MATCH, isAdult: false) { ${FIELDS} } } }`;
const Q_DETAIL = `query ($id: Int) { Media(id: $id, type: MANGA) { ${FIELDS} endDate { year } description(asHtml: false) genres averageScore siteUrl
  staff(perPage: 8, sort: RELEVANCE) { edges { role node { name { full } } } } } }`;

async function gql(query, variables) {
  let r;
  try {
    r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, variables }) });
  } catch {
    throw new Error(navigator.onLine ? 'AniList non risponde. Riprova tra poco.' : 'Sei offline: la ricerca ha bisogno della rete. La libreria funziona lo stesso.');
  }
  if (r.status === 429) {
    // AniList concede 30 richieste al minuto: dice lui quando si può riprovare
    const reset = Number(r.headers.get('X-RateLimit-Reset')) * 1000;
    const secs = reset > Date.now() ? Math.ceil((reset - Date.now()) / 1000) : 60;
    throw new Error(`AniList riceve troppe richieste: riprova tra ${secs} ${secs === 1 ? 'secondo' : 'secondi'}.`);
  }
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.errors) throw new Error(j?.errors?.[0]?.message ? `AniList: ${j.errors[0].message}` : `AniList ha risposto con errore ${r.status}.`);
  return j.data;
}

/* Cache delle risposte di AniList (dati pubblici, uguali per tutti gli account).
   Le schede valgono 3 giorni e le ricerche 1: entro quel tempo niente rete, così la navigazione è istantanea,
   si resta sotto il limite di 30 richieste al minuto e le serie già viste si aprono anche offline.
   Scaduti, i dati si mostrano lo stesso subito e si aggiornano in silenzio. */
const ANI_KEY = 'cardinal-anilist';
const DAY = 864e5;
const ANI_TTL = { detail: 3 * DAY, search: DAY };
const ANI_MAX = { detail: 150, search: 60 };
const aniStore = (() => { const d = readJSON(ANI_KEY); return { detail: d?.detail || {}, search: d?.search || {} }; })();
const aniKey = (kind, key) => (kind === 'search' ? String(key).trim().toLowerCase() : String(key));
const aniGet = (kind, key) => aniStore[kind][aniKey(kind, key)] || null;
const aniFresh = hit => hit && Date.now() - hit.at < ANI_TTL[hit.kind];
function aniPut(kind, key, data) {
  const box = aniStore[kind];
  box[aniKey(kind, key)] = { at: Date.now(), kind, data };
  const keys = Object.keys(box);
  if (keys.length > ANI_MAX[kind]) keys.sort((a, b) => box[a].at - box[b].at).slice(0, keys.length - ANI_MAX[kind]).forEach(k => delete box[k]);
  // scrivere tutta la cache costa: si fa a cambio pagina finito, mai a metà animazione
  if (!aniWrite) aniWrite = setTimeout(() => afterPageChange().then(aniFlush), 400);
}
let aniWrite = null;
function aniFlush() {
  if (!aniWrite) return;
  clearTimeout(aniWrite); aniWrite = null;
  for (let i = 0; i < 3; i++) {
    try { localStorage.setItem(ANI_KEY, JSON.stringify(aniStore)); return; }
    catch { // spazio pieno: via la metà più vecchia (la libreria ha la precedenza)
      for (const b of Object.values(aniStore)) Object.keys(b).sort((x, y) => b[x].at - b[y].at).slice(0, Math.ceil(Object.keys(b).length / 2)).forEach(k => delete b[k]);
    }
  }
}
addEventListener('pagehide', aniFlush);
/* ---------------- Edizione italiana, da Wikipedia in italiano ----------------
   AniList -> Wikidata (proprietà P8731, "ID AniList del manga") -> voce di it.wikipedia -> scheda "Fumetto e animazione".
   Se ne prendono i volumi usciti in Italia, il totale previsto, editore ed etichetta, lo stato in Italia.
   La serie resta quella di AniList (stesso ID): nessun doppione. Copia locale di 7 giorni, separata dalla libreria
   (non si sincronizza: ogni dispositivo se la ricava). Le serie meno note non hanno la voce: si resta ad AniList. */
const IT_KEY = 'cardinal-italia';
const IT_TTL = 7 * DAY;
const itStore = readJSON(IT_KEY) || {};
const itOf = id => itStore[id]?.data || null;
const itFresh = id => !!itStore[id] && Date.now() - itStore[id].at < IT_TTL;
let itWrite = null;
function itPut(id, data) {
  itStore[id] = { at: Date.now(), data };
  if (!itWrite) itWrite = setTimeout(() => afterPageChange().then(() => {
    itWrite = null;
    try { localStorage.setItem(IT_KEY, JSON.stringify(itStore)); } catch {}
  }), 400);
}
const wikiJSON = url => fetch(url + '&format=json&origin=*').then(r => { if (!r.ok) throw new Error('Wikipedia ' + r.status); return r.json(); });
// testo di una voce di Wikipedia senza note, link e formattazione
const wikiClean = v => (v || '')
  .replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '')
  .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/'{2,}/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function parseItInfobox(text) {
  for (const m of text.matchAll(/\{\{\s*fumetto e animazione/gi)) {
    let depth = 0, j = m.index;
    for (; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') { depth++; j++; }
      else if (text[j] === '}' && text[j + 1] === '}') { depth--; j++; if (!depth) break; }
    }
    const f = {};
    for (const line of text.slice(m.index, j).split('\n')) {
      const p = line.match(/^\s*\|\s*([^=|]+?)\s*=\s*(.*)$/);
      if (p) f[p[1].toLowerCase()] ??= p[2];
    }
    if (!/^(manga|manhwa|manhua)/i.test(wikiClean(f.tipo))) continue; // la scheda dell'anime non serve
    const num = k => { const n = parseInt(wikiClean(f[k]), 10); return Number.isFinite(n) && n > 0 ? n : null; };
    const end = wikiClean(f['data fine in italiano']).toLowerCase();
    const status = !end ? null : /corso/.test(end) ? 'in corso' : /pausa|sospes|interrot/.test(end) ? 'in pausa' : /\d{4}/.test(end) ? 'conclusa' : null;
    // edizione italiana conclusa: spesso la voce non ripete i volumi italiani, sono quelli della serie
    const vols = num('volumi in italiano') ?? (status === 'conclusa' ? num('volumi totali in italiano') ?? num('volumi totali') ?? num('volumi') : null);
    const label = wikiClean(f['etichetta italiana']) || null, house = wikiClean(f['editore italiano']) || null;
    if (!vols && !label && !house) return null; // non (ancora) pubblicato in Italia
    return { vols, total: num('volumi totali in italiano'), label, house, status };
  }
  return null;
}
const itInflight = new Map();
// i dati italiani della serie (o null se Wikipedia non li ha); un errore di rete non si salva: si riprova
function itFetch(id) {
  id = String(id);
  if (itInflight.has(id)) return itInflight.get(id);
  const p = (async () => {
    const q = (await wikiJSON(`https://www.wikidata.org/w/api.php?action=query&list=search&srlimit=1&srsearch=haswbstatement:P8731=${id}`)).query?.search?.[0]?.title;
    let data = null;
    if (q) {
      const page = (await wikiJSON(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks&sitefilter=itwiki&ids=${q}`)).entities?.[q]?.sitelinks?.itwiki?.title;
      if (page) {
        const text = (await wikiJSON(`https://it.wikipedia.org/w/api.php?action=parse&prop=wikitext&formatversion=2&redirects=1&section=0&page=${encodeURIComponent(page)}`)).parse?.wikitext || '';
        data = parseItInfobox(text);
        if (data) data.page = page;
      }
    }
    itPut(id, data);
    return data;
  })().finally(() => itInflight.delete(id));
  itInflight.set(id, p);
  return p;
}
// all'avvio, con calma, i dati italiani delle serie in libreria che non li hanno o li hanno vecchi
async function refreshItalian() {
  let changed = false;
  for (const id of Object.keys(DB.series).filter(k => !itFresh(k))) {
    if (!signedIn() || !DB.series[id]) continue;
    const before = JSON.stringify(itOf(id));
    try { if (JSON.stringify(await itFetch(id)) !== before) changed = true; } catch { break; } // offline: al prossimo avvio
    await new Promise(r => setTimeout(r, 250));
  }
  if (changed && page === 'lib' && $('#shelves', view)) afterPageChange().then(() => { if (page === 'lib') drawShelves(); });
}

/* ---------------- Copertine dei singoli volumi, da MangaDex ----------------
   Passano dalle funzioni di Vercel in /api (MangaDex non accetta chiamate dirette da altri siti):
   /api/mangadex trova la serie con lo stesso ID AniList e ne elenca le copertine per volume (italiana se c'è,
   poi giapponese, poi inglese), /api/mdcover passa la miniatura. Elenco salvato sul dispositivo per 7 giorni.
   Le regole di MangaDex chiedono di citarli (lo fa il pannello dei volumi) e niente pubblicità o servizi a pagamento. */
const MD_KEY = 'cardinal-mangadex';
const MD_TTL = 7 * DAY;
const mdStore = readJSON(MD_KEY) || {};
const mdOf = id => mdStore[id]?.data || null;
// le copie salvate prima delle varianti vanno richieste di nuovo
const mdFresh = id => !!mdStore[id] && Date.now() - mdStore[id].at < MD_TTL && (!mdStore[id].data || !!mdStore[id].data.variants);
const mdURL = (d, f, big) => `/api/mdcover?m=${d.id}&f=${encodeURIComponent(f)}${big ? '&s=512' : ''}`;
const mdCover = (id, n) => { const d = mdOf(id), f = d?.covers?.[n]; return f ? mdURL(d, f) : null; };
let mdWrite = null;
const mdInflight = new Map();
function mdFetch(s) {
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
function mdLoad(id, s) {
  if (mdFresh(id) || !s || !(s.titleRomaji || s.titleEnglish)) return;
  const before = JSON.stringify(mdOf(id));
  mdFetch(s).then(d => afterPageChange().then(() => { if (detail?.id === id && JSON.stringify(d) !== before) { drawVolumes(); drawCovers(); } }), () => {});
}

const inflight = new Map();
// { data, cached } dalla cache se fresca, altrimenti dalla rete (una sola richiesta per volta per la stessa cosa);
// se la rete fallisce ma c'è una copia vecchia, si usa quella.
function aniQuery(kind, key, query, vars) {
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

function fromMedia(m) {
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

/* ---------------- Libreria: operazioni ---------------- */
function ensureInLib(s) {
  if (!DB.series[s.id]) {
    DB.series[s.id] = { ...s, owned: [], totalOverride: null, addedAt: Date.now(), ...(NSFW || s.ani18 ? { adult: true } : {}) };
    touch(s.id);
    return true;
  }
  return false;
}
function mergeInfo(s) {
  const cur = DB.series[s.id]; if (!cur) return;
  for (const [k, v] of Object.entries(s)) if (v !== undefined) cur[k] = v;
}
function setVols(id, field, list) {
  DB.series[id][field] = [...new Set(list)].filter(n => n > 0).sort((a, b) => a - b);
  touch(id);
  save(); updateTopStat();
}
function setOwned(id, list) {
  DB.series[id].owned = [...new Set(list)].filter(n => n > 0).sort((a, b) => a - b);
  touch(id);
  save(); updateTopStat();
}

function parseRange(str) {
  const out = new Set();
  const clean = str.replace(/\s*[-–]\s*/g, '-').trim();
  if (!clean) return null;
  for (const part of clean.split(/[,;\s]+/)) {
    if (!part) continue;
    const m = part.match(/^(\d{1,4})(?:-(\d{1,4}))?$/);
    if (!m) return null;
    let a = +m[1], b = m[2] ? +m[2] : a;
    if (a > b) [a, b] = [b, a];
    if (b - a > 1000) return null;
    for (let i = Math.max(1, a); i <= b; i++) out.add(i);
  }
  return out.size ? out : null;
}

/* ---------------- Interfaccia comune ---------------- */
let view = $('#view'); // la pagina visibile (cambia quando la libreria resta da parte, vedi keepLibrary)
let toastTimer, achvUntil = 0;
function toast(msg, action) {
  // durante l'avviso di un obiettivo sbloccato, gli altri messaggi aspettano il loro turno
  if (Date.now() < achvUntil) { setTimeout(() => toast(msg, action), achvUntil - Date.now() + 150); return; }
  const t = $('#toast');
  t.className = 'toast glass';
  t.innerHTML = esc(msg) + (action ? ` <button type="button">${esc(action.label)}</button>` : '');
  if (action) t.querySelector('button').onclick = () => { action.run(); t.classList.remove('show'); };
  t.style.pointerEvents = action ? 'auto' : 'none';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 5000 : 2400);
}

function updateTopStat() {
  const list = libList();
  const vols = list.reduce((n, s) => n + (s.owned?.length || 0), 0);
  $('#top-stat').innerHTML = list.length
    ? `<b>${list.length}</b> serie<br><b>${vols}</b> ${volWord(vols)}`
    : 'archivio vuoto';
}

function applySettings() {
  const st = DB.settings, r = document.documentElement.style;
  const accent = NSFW ? NSFW_RED : st.accent;
  r.setProperty('--accent', accent);
  r.setProperty('--on-accent', luminance(accent) > .28 ? '#0A0B1A' : '#F4F3FF');
  r.setProperty('--glass-a', st.glass);
  r.setProperty('--blur', st.blur + 'px');
  r.setProperty('--depth', st.depth);
  document.body.classList.toggle('scan', !!st.scan);
}

const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  device: '<svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="13" height="10" rx="1.2"/><path d="M6 18h6M9 14v4"/><rect x="16.5" y="8" width="5" height="11" rx="1"/><path d="M18.5 17h1"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h7M4 6h.5M4 12h.5M4 18h.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M8 7.5l4-4 4 4"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  barcode: '<svg viewBox="0 0 24 24"><path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4"/><path d="M7.5 8v8M10.5 8v8M13 8v8M16.5 8v8"/></svg>',
  dir: '<svg viewBox="0 0 24 24"><path d="M8 4v16M4.5 7.5 8 4l3.5 3.5"/><path d="M14 7h6M14 12h4.5M14 17h3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6"/></svg>',
  offline: '<svg viewBox="0 0 24 24"><path d="M7 18h10.5a3.5 3.5 0 0 0 .6-6.95A6 6 0 0 0 7.2 9.1 4.5 4.5 0 0 0 7 18Z" stroke-dasharray="3 2.4"/><path d="m4 4 16 16"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  // logo Google a colori pieni (le linee guida di Google vogliono la "G" originale sul pulsante)
  google: '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
};

/* ---------------- La libreria resta da parte mentre guardi una scheda ----------------
   Aprendo una serie, la pagina della libreria non si butta: diventa invisibile (content-visibility: hidden,
   che conserva stile e impaginazione) e al ritorno ricompare così com'era. Ricostruire e reimpaginare
   centinaia di dorsi proprio mentre parte l'animazione la faceva andare a scatti, soprattutto sul telefono.
   Se nel frattempo è cambiato qualcosa che la libreria mostra (volumi segnati, sincronizzazione…) si ricostruisce. */
let page = null, libKept = null; // libKept = { el, sig }
const LIB_FIELDS = ['id', 'titleRomaji', 'titleEnglish', 'titleNative', 'color', 'thumb', 'cover', 'owned', 'read', 'totalOverride', 'apiVolumes', 'addedAt'];
const libSig = () => JSON.stringify([UID, NSFW, DB.settings, Object.values(DB.series).map(s => [...LIB_FIELDS.map(k => s[k]), itOf(s.id)?.vols])]);
function newView() {
  const el = document.createElement('main');
  el.id = 'view'; el.tabIndex = -1;
  return el;
}
function keepLibrary() {
  dropKept();
  const el = view, fresh = newView();
  el.removeAttribute('id'); el.classList.add('kept'); // content-visibility: hidden la toglie anche a tastiera e lettori di schermo
  el.before(fresh);
  pageMO.observe(fresh, { childList: true, subtree: true });
  view = fresh;
  libKept = { el, sig: libSig() };
}
function dropKept() { libKept?.el.remove(); libKept = null; }
function restoreLibrary() {
  if (!libKept) return false;
  const { el, sig } = libKept; libKept = null;
  if (sig !== libSig() || libUI.filter) { el.remove(); return false; }
  view.remove();
  el.id = 'view'; el.classList.remove('kept');
  view = el;
  return true;
}

/* ---------------- Router ---------------- */
// pagine che si vedono senza account
const GUEST = ['accesso', 'benvenuto', 's']; // s = link pubblico di una lista o di una libreria
// questo dispositivo ha già avuto un account: niente benvenuto, si va all'accesso
const knownHere = () => { try { return !!(localStorage.getItem('cardinal-known') || localStorage.getItem(LOOK_KEY)); } catch { return false; } };
let navCount = 0;
function route() {
  let [, a = '', b] = (location.hash.slice(1) || '/').split('/');
  // senza account: chi arriva per la prima volta vede il benvenuto, chi è già entrato da qui va dritto all'accesso
  if (!signedIn() && !GUEST.includes(a)) { a = knownHere() ? 'accesso' : 'benvenuto'; b = undefined; history.replaceState(history.state, '', `#/${a}`); }
  if (signedIn() && a === 'accesso') { history.replaceState(null, '', '#/profilo'); a = 'profilo'; }
  if (signedIn() && a === 'benvenuto') { history.replaceState(null, '', '#/'); a = ''; }
  const next = a === 'manga' && b ? 'manga' : ['cerca', 'liste', 'sistema', 'novita', 'accesso', 'profilo', 'benvenuto', 's'].includes(a) ? a : 'lib';
  if (page === 'lib' && next === 'manga' && !libUI.filter && $('#shelves .run', view)) keepLibrary();
  else if (next !== 'lib' && next !== 'manga') dropKept();
  page = next;
  $$('.nav a').forEach(l => l.toggleAttribute('aria-current', l.dataset.nav === (a === 'manga' ? '' : a === 'novita' ? 'sistema' : a)));
  $$('.nav a').forEach(l => l.hasAttribute('aria-current') && l.setAttribute('aria-current', 'page'));
  const bare = GUEST.includes(a) && !(a === 's' && signedIn()); // un link pubblico aperto da dentro tiene testata e menu
  document.body.classList.toggle('auth-page', bare); // prima di misurare: sulla pagina di accesso il menu è nascosto
  moveNavMark(); // prima di costruire la pagina: misurare il menu dopo costringerebbe a impaginare tutta la pagina nuova
  if (next !== 'lib') libUI.filter = ''; // il filtro per titolo non si ricorda mai
  if (a === 'cerca') renderSearch();
  else if (a === 'manga' && b) renderDetail(Number(b));
  else if (a === 'liste') renderLists(b);
  else if (a === 'sistema') renderSettings();
  else if (a === 'novita') renderNews();
  else if (a === 'accesso') renderAuth();
  else if (a === 'benvenuto') renderWelcome();
  else if (a === 'profilo') renderProfile();
  else if (a === 's') renderShared(b);
  else renderLibrary();
  document.body.classList.toggle('auth-page', bare);
  navCount++;
}

// Indicatore del menu: una sola pastiglia che scorre da una voce all'altra
function moveNavMark() {
  const nav = $('.nav'); if (!nav) return;
  let mark = $('.nav-mark', nav);
  if (!mark) { mark = document.createElement('span'); mark.className = 'nav-mark'; mark.setAttribute('aria-hidden', 'true'); nav.prepend(mark); }
  const cur = $('.nav a[aria-current]');
  if (!cur || !cur.offsetWidth) { mark.classList.remove('on'); return; }
  const first = !mark.classList.contains('on') && !mark.dataset.placed;
  if (first) mark.style.transition = 'none';
  mark.style.setProperty('--x', `${cur.offsetLeft}px`);
  mark.style.setProperty('--w', `${cur.offsetWidth}px`);
  mark.classList.add('on'); mark.dataset.placed = '1';
  if (first) { mark.offsetWidth; mark.style.transition = ''; }
}
addEventListener('resize', () => { const m = $('.nav-mark'); if (m) { m.style.transition = 'none'; moveNavMark(); m.offsetWidth; m.style.transition = ''; } });

/* ---------------- Cambio pagina: dissolvenza e "libro che vola" ----------------
   Animazione fatta sulla pagina vera, non con la View Transitions API: quella fotografa testata e menu durante
   il cambio, e sul telefono il vetro del menu perdeva la sfocatura per un attimo (e non prendeva i tocchi).
   La pagina vecchia diventa una copia ferma (main.page-ghost, fissa dov'era) che sfuma verso l'alto, quella nuova
   entra dal basso; testata e menu restano vivi. La copertina (o il dorso) che tocchi vola fino alla scheda e,
   tornando, rifà il percorso: un'immagine fissa (.book-fly) che va dalla posizione di partenza a quella d'arrivo. */
let bookId = null, bookEl = null;
const bookIn = (root, id) => root.querySelector(`.detail .holo img`) && detail?.id === Number(id) ? root.querySelector('.detail .holo img')
  : root.querySelector(`a[href="#/manga/${id}"] .face img, a[href="#/manga/${id}"] .cv img`) || root.querySelector(`a[href="#/manga/${id}"] .spine:not(.ghost)`);
const clearBook = () => { bookId = null; bookEl = null; };
document.addEventListener('click', e => {
  const a = e.target.closest('a.run, a.card');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  bookId = a.getAttribute('href').split('/').pop();
  bookEl = a.querySelector('.face img, .cv img') || a.querySelector('.spine:not(.ghost)');
});
const onScreen = el => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
const imgOf = el => (el?.tagName === 'IMG' ? el.currentSrc || el.src : null);
const PAGE_EASE = 'cubic-bezier(.2, .8, .2, 1)';
let pageAnim = null, pageStop = null;
function pageChange(run) {
  pageStop?.(); // un cambio pagina ancora in corso finisce subito
  if (!MOTION || document.hidden) { run(); clearBook(); return; }
  const old = view;
  // tornando dalla scheda il libro parte dalla copertina grande, solo se si vede
  // (se hai fatto scorrere la scheda, un libro che arriva da fuori schermo sembra un errore)
  const cover = $('.detail .holo img', old);
  if (!bookId && detail?.id && cover && onScreen(cover)) { bookId = String(detail.id); bookEl = cover; }
  const src = bookId && bookEl?.isConnected && onScreen(bookEl) ? bookEl : null;
  const from = src?.getBoundingClientRect();
  const box = old.getBoundingClientRect(); // la pagina vecchia è già impaginata: misurarla non costa
  const kids = [...old.childNodes];
  run();
  // copia ferma della pagina vecchia: i suoi nodi, ormai staccati, oppure un duplicato se sono ancora in pagina
  // (la libreria tenuta da parte aprendo una scheda)
  const ghost = document.createElement('main');
  ghost.className = 'page-ghost'; ghost.setAttribute('aria-hidden', 'true');
  ghost.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px`;
  ghost.append(...kids.map(n => (n.isConnected ? n.cloneNode(true) : n)));
  document.body.append(ghost);
  // il libro: misure d'arrivo prima di far partire le animazioni (la pagina nuova si sposta mentre entra)
  let fly = null, target = null;
  if (from) {
    const t = bookIn(view, bookId);
    const img = imgOf(src) || imgOf(t);
    if (t && img && onScreen(t)) {
      target = t;
      const to = t.getBoundingClientRect();
      const left = ghost.contains(src) ? src : bookIn(ghost, bookId);
      if (left) left.style.visibility = 'hidden';
      t.style.visibility = 'hidden';
      fly = Object.assign(document.createElement('img'), { src: img, alt: '', className: 'book-fly' });
      document.body.append(fly);
      const at = r => ({ left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
      fly.anim = fly.animate([at(from), at(to)], { duration: 500, easing: PAGE_EASE, fill: 'forwards' });
    }
  }
  const out = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
  const inn = view.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: PAGE_EASE });
  out.finished.then(() => ghost.remove(), () => {});
  const stop = () => {
    out.cancel(); ghost.remove(); inn.cancel();
    if (fly) { fly.anim.cancel(); fly.remove(); }
    if (target) target.style.visibility = '';
    clearBook();
    if (pageStop === stop) { pageStop = null; pageAnim = null; }
  };
  pageStop = stop;
  pageAnim = Promise.all([inn.finished, fly?.anim.finished]).catch(() => {}).then(() => { if (pageStop === stop) stop(); });
}
// lavori che ridisegnano la pagina (dati arrivati dalla rete…) aspettano la fine del cambio pagina
const afterPageChange = () => pageAnim || Promise.resolve();
const go = h => (location.hash === h ? route() : (location.hash = h));

/* ---------------- Box che cambiano dimensione: altezza animata e dissolvenza ----------------
   Quando un riquadro cresce o si accorcia (campo che compare, messaggio, cambio Li ho / Letti,
   modifica del profilo…) passa dalla vecchia alla nuova altezza con una breve dissolvenza.
   Non scatta cambiando pagina (gli elementi sono nuovi) né ridimensionando la finestra. */
const MORPH_SEL = '.gate-box, .vol-panel, .prof-head, .acct-card, .sys-card, .plot, .lib-tools';
const morphSize = new WeakMap(), morphing = new WeakSet();
const morphRO = 'ResizeObserver' in window && MOTION ? new ResizeObserver(entries => {
  for (const { target: el } of entries) {
    const r = { height: el.offsetHeight, width: el.offsetWidth }, prev = morphSize.get(el); // misure di layout: le trasformazioni non le falsano
    if (morphing.has(el)) continue;
    morphSize.set(el, { h: r.height, w: r.width });
    if (!prev || Math.abs(prev.w - r.width) > 1 || Math.abs(prev.h - r.height) < 4) continue;
    morphing.add(el);
    el.style.overflow = 'hidden';
    const anim = el.animate(
      [{ height: `${prev.h}px`, opacity: 0.55 }, { height: `${r.height}px`, opacity: 1 }],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' });
    anim.onfinish = anim.oncancel = () => {
      el.style.overflow = '';
      morphing.delete(el);
      morphSize.set(el, { h: el.offsetHeight, w: el.offsetWidth });
    };
  }
}) : null;
function watchBoxes(root) {
  if (!morphRO || root.nodeType !== 1) return;
  if (root.matches(MORPH_SEL)) morphRO.observe(root);
  $$(MORPH_SEL, root).forEach(el => morphRO.observe(el));
}
const pageMO = new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(watchBoxes)));
pageMO.observe(view, { childList: true, subtree: true });
/* Posizione di scorrimento: ogni voce della cronologia ha un numero (history.state.i) e la sua posizione salvata.
   Tornando indietro (o avanti) si ritrova il punto di prima; una pagina aperta da un link parte dall'alto. */
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const scrollMem = new Map();
const newEntryId = () => Date.now() + Math.random();
const entryId = () => history.state?.i ?? null;
let curEntry = entryId();
addEventListener('scroll', () => { if (curEntry != null) scrollMem.set(curEntry, scrollY); }, { passive: true });
// la testata è fissa (con sticky, su iPhone la pagina si vedeva sopra e il menu perdeva le icone):
// la pagina le lascia il suo spazio con --top-h (0 quando è nascosta, nelle pagine di accesso)
{ const top = document.querySelector('.top');
  if (top) new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px')).observe(top); }
addEventListener('hashchange', () => {
  if (!started) return;
  if (curEntry != null) scrollMem.set(curEntry, scrollY);
  let id = entryId();
  const back = id != null && scrollMem.has(id);
  if (id == null) { id = newEntryId(); history.replaceState({ ...(history.state || {}), i: id }, ''); }
  curEntry = id;
  // la posizione si legge adesso: un evento di scorrimento rimasto in coda (tocchi Indietro mentre la pagina
  // scorre ancora per inerzia) arriva dopo e la sovrascriverebbe con quella della pagina che stai lasciando
  const y = back ? scrollMem.get(id) : location.hash.startsWith('#/cerca') ? null : 0;
  pageChange(() => {
    route();
    if (y != null) { scrollTo(0, y); scrollMem.set(id, y); }
  });
  // il focus alla pagina nuova (per chi naviga da tastiera o con lettore di schermo) arriva a animazione finita:
  // dentro il cambio pagina obbligava il browser a ricalcolare tutto e bloccava l'animazione per un secondo
  afterPageChange().then(() => { const a = document.activeElement; if (!a || a === document.body || !a.isConnected) view.focus({ preventScroll: true }); });
});

/* ============================================================
   LIBRERIA
   ============================================================ */
// Il filtro per titolo vale solo finché resti in libreria; l'ordine (e il verso) si ricorda nelle impostazioni.
let libUI = { filter: '' };
const SORTS = {
  recent: { name: 'Aggiunti di recente', top: 'Più recenti in alto', bottom: 'Più recenti in basso' },
  alpha: { name: 'Ordine alfabetico', top: 'Dalla A alla Z', bottom: 'Dalla Z alla A' },
  complete: { name: 'Più completi', top: 'Più completi in alto', bottom: 'Più completi in basso' },
  missing: { name: 'Più volumi mancanti', top: 'Più mancanti in alto', bottom: 'Più mancanti in basso' },
};
const sortKey = () => (SORTS[DB.settings.libSort] ? DB.settings.libSort : 'recent');
const dirLabel = () => SORTS[sortKey()][DB.settings.libFlip ? 'bottom' : 'top'];
let shelvesEntered = false;

/* ---------------- Medaglie per serie ---------------- */
// Oro: hai tutti i volumi pubblicati. Platino: li hai tutti e li hai letti tutti.
const MEDAL = {
  au: { sym: 'Au', name: 'Oro', text: 'hai tutta la serie' },
  pt: { sym: 'Pt', name: 'Platino', text: "hai tutta la serie e l'hai letta tutta" },
};
const RANK = { au: 1, pt: 2 };
function covers(arr, t) { const st = new Set(arr || []); for (let i = 1; i <= t; i++) if (!st.has(i)) return false; return true; }
function medalOf(s) {
  const t = s && totalOf(s);
  if (!t || !covers(s.owned, t)) return null;
  return covers(s.read, t) ? 'pt' : 'au';
}
const medalHTML = (m, cls = '') => `<span class="medal ${m} ${cls}" aria-hidden="true"><i>${MEDAL[m].sym}</i></span>`;
const missingIn = (arr, t) => { const st = new Set(arr || []); let n = 0; for (let i = 1; i <= t; i++) if (!st.has(i)) n++; return n; };

function medalLine(s) {
  const t = totalOf(s); if (!t) return '';
  const m = medalOf(s);
  if (m === 'pt') return `<div class="medal-line">${medalHTML('pt')}<p><b>Platino.</b> Hai tutta la serie e l'hai letta tutta.</p></div>`;
  if (m === 'au') { const n = missingIn(s.read, t); return `<div class="medal-line">${medalHTML('au')}<p><b>Oro.</b> Hai tutta la serie. Leggi ancora ${n} ${volWord(n)} per il platino.</p></div>`; }
  const n = missingIn(s.owned, t);
  return `<div class="medal-line">${medalHTML('au', 'locked')}<p>Ti ${n === 1 ? 'manca' : 'mancano'} ${n} ${volWord(n)} per l'oro.</p></div>`;
}

const spineH = s => 118 + (hash(s.id) % 6) * 8; // ogni serie ha la sua altezza, come i formati reali

// Dorsi illustrati: ogni dorso mostra la sua fetta della copertina, così la fila ricompone il disegno.
// Le posizioni sono in percentuale, quindi restano allineate anche quando i dorsi si stringono su mobile.
function sliceOf(n, w, h, i) {
  if (n * w * 1.5 >= h) return { size: `${n * 100}% auto`, x: n > 1 ? ((i - 1) / (n - 1)) * 100 : 50 };
  const imgW = h / 1.5;
  return { size: 'auto 100%', x: (((imgW - n * w) / 2 + (i - 1) * w) / (imgW - w)) * 100 };
}

const spineW = n => (n <= 12 ? 28 : n <= 24 ? 22 : n <= 48 ? 14 : n <= 90 ? 9 : 6);
function spinesHTML(s) {
  const owned = new Set(s.owned || []), read = new Set(s.read || []);
  const n = slotsOf(s);
  const w = spineW(n);
  const cls = w < 20 ? (w < 12 ? ' thin hair' : ' thin') : '';
  const art = DB.settings.spineArt && s.cover;
  const title = esc(titleOf(s));
  const h = spineH(s);
  let html = '';
  for (let i = 1; i <= n; i++) {
    const on = owned.has(i);
    let st = `--w:${w}px;--i:${i - 1}`;
    if (on && art) { const sl = sliceOf(n, w, h, i); st += `;--bgs:${sl.size};--x:${sl.x.toFixed(2)}%`; }
    html += `<span class="spine${on ? (art ? ' art' : '') : ' ghost'}${read.has(i) ? ' read' : ''}${cls}" style="${st}">${on && !cls && !art ? `<b class="sp-t">${title}</b>` : ''}<i class="sp-n">${i}</i></span>`;
  }
  return html;
}

function faceHTML(s) {
  if (!DB.settings.faceOut || !(s.thumb || s.cover)) return '';
  return `<span class="face" aria-hidden="true"><img src="${esc(s.thumb || s.cover)}" alt="" loading="lazy" decoding="async"></span>`;
}

function runStyle(s, k) {
  const n = slotsOf(s);
  return `--c:${esc(s.color || DB.settings.accent)};--h:${spineH(s)}px;--g:${n > 60 ? 1 : 2}px;--cover:${esc(cssUrl(s.thumb || s.cover))};--art:${esc(cssUrl(s.cover || s.thumb))};--k:${k}`;
}

/* ---------------- Scaffali a contenitori dinamici ----------------
   Ogni serie sullo scaffale è un guscio leggero (link, titolo, conteggio) largo quanto lo sarebbe con i dorsi dentro:
   la larghezza si calcola qui (runInner), senza misurare la pagina. I dorsi e la copertina in vetrina (centinaia di
   elementi) entrano solo quando la serie si avvicina allo schermo e si tolgono quando si allontana, come in una lista
   che ricicla le righe: con centinaia di serie la libreria si apre e si ridisegna subito e scorre leggera.
   Le mensole del primo schermo si riempiono subito, così non si vedono mai vuote. */
let measureCtx = null;
const textW = (t, font) => { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = font; return measureCtx.measureText(t).width; };
function runInner(s, count, medal) {
  const n = slotsOf(s);
  const g = n > 60 ? 1 : 2; // spazio tra i dorsi (anche tra copertina in vetrina e primo dorso)
  const spines = n ? n * spineW(n) + (n - 1) * g : 22;
  const face = DB.settings.faceOut && (s.thumb || s.cover) ? spineH(s) * 2 / 3 + 10 + g : 0;
  // etichetta: titolo intero (.tag-t, .78rem) + medaglia + conteggio (.tag-n, 11px), con i loro spazi; rem come in styles.css.
  // 4 px in più: la misura del canvas può stare un pelo sotto quella della pagina (meglio un filo d'aria che il titolo tagliato)
  const rem = Math.min(18, Math.max(16, innerWidth * .0025 + 12.5));
  const tag = 8 + textW(titleOf(s), `500 ${rem * .78}px "Chakra Petch", system-ui, sans-serif`) + 8 + (medal ? 26 : 0) + textW(count, '11px "JetBrains Mono", ui-monospace, monospace');
  return Math.ceil(Math.max(spines + face, tag));
}
function fillRun(el) {
  if (el.dataset.full) return;
  const s = DB.series[el.dataset.id]; if (!s) return;
  el.firstElementChild.innerHTML = faceHTML(s) + (spinesHTML(s) || '<span class="spine ghost" style="--w:22px"><i class="sp-n">?</i></span>');
  el.dataset.full = '1';
}
function emptyRun(el) {
  if (!el.dataset.full) return;
  el.firstElementChild.textContent = '';
  delete el.dataset.full;
}
let shelfIO = null;
function watchRuns(box, widths) {
  shelfIO?.disconnect();
  // il primo schermo subito: righe che ci stanno in altezza (+2) per la larghezza della finestra (stima per eccesso)
  const budget = innerWidth * (Math.ceil(innerHeight / 180) + 2);
  let used = 0;
  for (const [k, el] of [...box.children].entries()) { if (used > budget) break; fillRun(el); used += widths[k] + 28; }
  shelfIO = new IntersectionObserver(entries => {
    for (const e of entries) {
      // la libreria tenuta da parte (main.kept) risulta invisibile: non va svuotata, al ritorno deve essere com'era
      if (e.target.closest('.kept')) continue;
      if (e.isIntersecting) fillRun(e.target); else emptyRun(e.target);
    }
  }, { rootMargin: '900px 0px' });
  for (const el of box.children) shelfIO.observe(el);
}

function renderLibrary() {
  if (restoreLibrary()) return; // tornando da una scheda: la libreria era solo nascosta
  const all = libList();
  const libName = NSFW ? 'Libreria +18' : 'Libreria';
  const mergeBtn = NSFW ? `<button class="btn ghost nsfw-merge" type="button" id="nsfw-merge" aria-pressed="${!!DB.settings.nsfwMerge}">${DB.settings.nsfwMerge ? 'Librerie unite' : 'Unisci le librerie'}</button>` : '';
  const vols = all.reduce((n, s) => n + s.owned.length, 0);

  if (!all.length) {
    view.innerHTML = `
      <section class="lib">
        <div class="lib-head"><div><h1 class="h-title">${libName}</h1>${mergeBtn}</div></div>
        <div class="empty glass">
          <div class="ghost-row" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<span class="spine ghost" style="--h:${70 + i * 9}px;--w:24px"><i class="sp-n">${i}</i></span>`).join('')}</div>
          <h2>${NSFW ? 'La libreria +18 è vuota' : 'Gli scaffali sono vuoti'}</h2>
          <p>${NSFW ? 'Qui stanno solo i manga per adulti, separati dalla libreria principale. Quello che aggiungi da Cerca in questa modalità finisce qui.' : "Cerca un manga e segna i volumi che hai già, anche se sono sparsi: l'1, il 2, l'8 e il 12 vanno benissimo."}</p>
          <a class="btn primary" href="#/cerca">Cerca un manga</a>
        </div>
      </section>`;
    bindMerge();
    return;
  }

  view.innerHTML = `
    <section class="lib">
      <div class="lib-head">
        <div>
          <h1 class="h-title">${libName}</h1>${mergeBtn}
          <p class="sub">${all.length} serie e ${vols} ${volWord(vols)} sugli scaffali</p>
        </div>
        <div class="lib-view seg glass" role="group" aria-label="Aspetto dello scaffale">
          <button type="button" data-look="art" aria-pressed="${DB.settings.faceOut && DB.settings.spineArt}">Con copertine</button>
          <button type="button" data-look="plain" aria-pressed="${!DB.settings.faceOut && !DB.settings.spineArt}">Solo dorsi</button>
        </div>
        <div class="lib-tools glass" role="search">
          <input class="field" id="lib-filter" type="search" autocomplete="off" placeholder="Filtra per titolo" value="${esc(libUI.filter)}" aria-label="Filtra la libreria per titolo">
          <select class="field" id="lib-sort" aria-label="Ordina">
            ${Object.entries(SORTS).map(([k, o]) => `<option value="${k}">${o.name}</option>`).join('')}
          </select>
          <button class="btn sort-dir" type="button" id="lib-dir" aria-pressed="${!!DB.settings.libFlip}" aria-label="${dirLabel()}" title="${dirLabel()}">${ICON.dir}</button>
        </div>
      </div>
      <div class="shelves" id="shelves"></div>
    </section>`;
  $('#lib-sort').value = sortKey();
  const dirBtn = () => { const b = $('#lib-dir'); b.setAttribute('aria-pressed', String(!!DB.settings.libFlip)); b.setAttribute('aria-label', dirLabel()); b.title = dirLabel(); };
  $('#lib-filter').addEventListener('input', e => { libUI.filter = e.target.value; drawShelves(); });
  $('#lib-sort').addEventListener('change', e => { DB.settings.libSort = e.target.value; settingsTouched(); save(); dirBtn(); drawShelves(); });
  $('#lib-dir').addEventListener('click', () => { DB.settings.libFlip = !DB.settings.libFlip; settingsTouched(); save(); dirBtn(); drawShelves(); toast(dirLabel()); });
  $$('[data-look]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.look === 'art';
    DB.settings.faceOut = on; DB.settings.spineArt = on; settingsTouched(); save();
    $$('[data-look]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    drawShelves();
  }));
  bindMerge();
  drawShelves();
}

function drawShelves() {
  const q = libUI.filter.trim().toLowerCase();
  let list = libList().filter(s => !q || [s.titleEnglish, s.titleRomaji, s.titleNative].some(t => t && t.toLowerCase().includes(q)));
  const ratio = s => s.owned.length / (slotsOf(s) || 1);
  const sorters = {
    recent: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    alpha: (a, b) => titleOf(a).localeCompare(titleOf(b), 'it'),
    complete: (a, b) => ratio(b) - ratio(a) || b.owned.length - a.owned.length,
    missing: (a, b) => (slotsOf(b) - b.owned.length) - (slotsOf(a) - a.owned.length),
  };
  list.sort(sorters[sortKey()]);
  if (DB.settings.libFlip) list.reverse();

  const box = $('#shelves');
  if (!list.length) {
    box.innerHTML = `<p class="sub" style="padding:20px 0">Nessuna serie contiene “${esc(libUI.filter)}”.</p>`;
    return;
  }
  const widths = [];
  box.innerHTML = list.map((s, k) => {
    const total = totalOf(s);
    const count = total ? `${s.owned.length}/${total}` : `${s.owned.length}`;
    const medal = medalOf(s);
    const label = `${titleOf(s)}: ${s.owned.length} ${volWord(s.owned.length)}${total ? ` su ${total}` : ''}${medal ? `, medaglia ${MEDAL[medal].name}` : ''}`;
    const rw = widths[k] = runInner(s, count, medal);
    // guscio: i dorsi li mette fillRun quando la serie è vicina allo schermo
    return `<a class="run" href="#/manga/${s.id}" data-id="${s.id}" style="${runStyle(s, k)};--rw:${rw}px" aria-label="${esc(label)}" title="${esc(titleOf(s))}">
      <span class="spines"></span>
      <span class="tag"><span class="tag-t">${esc(titleOf(s))}</span>${medal ? medalHTML(medal, 'mini') : ''}<span class="tag-n mono">${count}</span></span>
    </a>`;
  }).join('');
  watchRuns(box, widths);
  if (!shelvesEntered && MOTION) {
    box.classList.add('enter');
    setTimeout(() => box.classList.remove('enter'), 1500 + Math.min(list.length, 12) * 60);
  }
  shelvesEntered = true;
}

/* ============================================================
   RICERCA
   ============================================================ */
const searchState = { q: '', results: null, error: null, loading: false, genre: null };
let searchTimer, searchSeq = 0;

/* Quando non stai cercando niente la pagina propone qualcosa da scoprire:
   ricerche recenti (solo su questo dispositivo, per account), consigli di AniList partendo dall'ultima serie
   che hai aggiunto, le tendenze del momento e i generi. Ogni riga è una richiesta ad AniList tenuta in cache
   un giorno come le ricerche (chiavi che iniziano con §, così non si confondono con un titolo cercato). */
const GENRES = [
  ['Action', 'Azione'], ['Adventure', 'Avventura'], ['Comedy', 'Commedia'], ['Drama', 'Drammatico'],
  ['Fantasy', 'Fantasy'], ['Romance', 'Romantico'], ['Slice of Life', 'Vita quotidiana'], ['Mystery', 'Mistero'],
  ['Psychological', 'Psicologico'], ['Horror', 'Horror'], ['Sci-Fi', 'Fantascienza'], ['Sports', 'Sport'],
  ['Supernatural', 'Soprannaturale'], ['Thriller', 'Thriller'], ['Mecha', 'Mecha'], ['Music', 'Musica'],
];
const GENRES18 = [['Hentai', 'Hentai'], ['Ecchi', 'Ecchi']];
const genresNow = () => (NSFW ? [...GENRES18, ...GENRES] : GENRES);
const genreName = g => genresNow().find(x => x[0] === g)?.[1] || g;
const Q_TREND = `query { Page(page: 1, perPage: 18) { media(type: MANGA, sort: TRENDING_DESC, isAdult: false, countryOfOrigin: JP) { ${FIELDS} } } }`;
const Q_GENRE = `query ($g: String) { Page(page: 1, perPage: 30) { media(type: MANGA, genre: $g, sort: POPULARITY_DESC, isAdult: false, countryOfOrigin: JP) { ${FIELDS} } } }`;
const Q_RECS = `query ($id: Int) { Media(id: $id, type: MANGA) { recommendations(page: 1, perPage: 20, sort: RATING_DESC) { nodes { mediaRecommendation { ${FIELDS} type isAdult } } } } }`;

const RECENT_MAX = 8;
const recentKey = () => `cardinal-recent${NSFW ? 18 : ''}:${UID}`; // le ricerche +18 a parte: in modalità normale non si vedono
const recentQs = () => { const v = readJSON(recentKey()); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, RECENT_MAX) : []; };
function rememberQ(q) {
  q = q.trim(); if (q.length < 2 || !UID) return;
  const list = [q, ...recentQs().filter(x => x.toLowerCase() !== q.toLowerCase())].slice(0, RECENT_MAX);
  try { localStorage.setItem(recentKey(), JSON.stringify(list)); } catch {}
}

function renderSearch() {
  view.innerHTML = `
    <section class="search">
      <h1 class="h-title" style="margin-top:18px">Cerca</h1>
      <form class="prompt glass" role="search" id="search-form">
        <span class="ps mono" aria-hidden="true">system call: cerca &gt;</span>
        <input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="titolo del manga" value="${esc(searchState.q)}" aria-label="Titolo del manga">
        <button class="scan-open" type="button" id="scan-open" title="Aggiungi i volumi con la fotocamera">${ICON.barcode}<span>Scansiona</span></button>
      </form>
      <p class="status mono" id="search-status" role="status"></p>
      <div class="results" id="results"></div>
      <div class="discover" id="discover"></div>
    </section>`;
  const input = $('#q');
  input.addEventListener('input', () => {
    searchState.q = input.value; searchState.genre = null;
    clearTimeout(searchTimer);
    // ricerca già fatta di recente: subito, senza aspettare che finisci di scrivere
    searchTimer = setTimeout(runSearch, aniFresh(aniGet('search', aniKey18(input.value))) ? 0 : 450);
  });
  $('#search-form').addEventListener('submit', e => { e.preventDefault(); clearTimeout(searchTimer); rememberQ(searchState.q); runSearch(); input.blur(); });
  $('#scan-open').addEventListener('click', e => openScanner(e.currentTarget));
  // aprire un risultato vuol dire che la ricerca è servita: si ricorda
  $('#results').addEventListener('click', e => { if (e.target.closest('a.card') && !searchState.genre) rememberQ(searchState.q); });
  drawResults();
  if (!searchState.results && !searchState.genre && !matchMedia('(hover: none)').matches) setTimeout(() => input.focus(), 60);
}

async function runSearch() {
  const q = searchState.q.trim(), g = searchState.genre;
  if (!g && q.length < 2) { searchState.results = null; searchState.error = null; drawResults(); return; }
  const seq = ++searchSeq;
  const key = g ? `§genre:${g}` : q;
  const known = aniFresh(aniGet('search', aniKey18(key)));
  if (!known) { searchState.loading = true; searchState.error = null; drawResults(); }
  try {
    const { data: d } = g ? await aniQuery('search', aniKey18(key), aniAdult(Q_GENRE, true), { g }) : await aniQuery('search', aniKey18(q), aniAdult(Q_SEARCH), { q });
    if (seq !== searchSeq) return;
    searchState.error = null;
    searchState.results = d.Page.media.map(fromMedia);
  } catch (e) {
    if (seq !== searchSeq) return;
    searchState.error = e.message;
  }
  searchState.loading = false;
  drawResults();
}

function openGenre(g) {
  searchState.genre = g; searchState.q = ''; searchState.results = null;
  const input = $('#q'); if (input) input.value = '';
  runSearch();
  scrollTo({ top: 0, behavior: MOTION ? 'smooth' : 'auto' });
}
function closeGenre() { searchState.genre = null; searchState.results = null; searchState.error = null; ++searchSeq; searchState.loading = false; drawResults(); }

function cardHTML(s) {
  const inLib = DB.series[s.id];
  const meta = [s.year, s.apiVolumes ? `${s.apiVolumes} ${volWord(s.apiVolumes)}` : STATUS[s.status], FORMAT[s.format] && s.format !== 'MANGA' ? FORMAT[s.format] : null].filter(Boolean).join(', ');
  return `<a class="card glass" href="#/manga/${s.id}">
    <div class="cv">${s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy" decoding="async">` : ''}</div>
    ${inLib ? `<span class="owned-badge">${inLib.owned.length} in libreria</span>` : `<button class="quick-add" type="button" data-add="${s.id}" aria-label="Aggiungi ${esc(titleOf(s))} alla libreria" title="Aggiungi alla libreria">${ICON.plus}</button>`}
    <div class="card-body"><span class="card-t">${esc(titleOf(s))}</span><span class="card-m">${esc(meta)}</span></div>
  </a>`;
}
const skeletonCards = n => Array.from({ length: n }, () => '<div class="card glass"><div class="cv skeleton"></div><div class="card-body"><span class="card-m">&nbsp;</span></div></div>').join('');
function bindQuickAdd(box, list, redraw) {
  $$('[data-add]', box).forEach(b => b.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const s = list.find(x => x.id === Number(b.dataset.add)); if (!s) return;
    ensureInLib(s); save(); updateTopStat(); redraw();
    toast(`${titleOf(s)} aggiunto alla libreria`, { label: 'Segna i volumi', run: () => (location.hash = `#/manga/${s.id}`) });
  }));
}

function drawResults() {
  const st = $('#search-status'), box = $('#results');
  if (!st) return;
  const g = searchState.genre, browsing = !g && !searchState.loading && !searchState.error && !searchState.results;
  st.classList.toggle('err', !!searchState.error);
  st.classList.toggle('genre', !!g);
  st.hidden = browsing;
  drawDiscover(browsing);
  const genreHead = g ? `<button class="btn ghost back sr-back" type="button" id="sr-back">${ICON.back}Suggerimenti</button><span class="sr-br"></span>` : '';
  if (searchState.error) { st.innerHTML = genreHead + esc(searchState.error); box.innerHTML = ''; $('#sr-back')?.addEventListener('click', closeGenre); return; }
  if (searchState.loading) {
    st.innerHTML = `${genreHead}<span class="cur">interrogo l'archivio di AniList</span>`;
    $('#sr-back')?.addEventListener('click', closeGenre);
    if (!searchState.results) box.innerHTML = skeletonCards(8);
    return;
  }
  if (browsing) { box.innerHTML = ''; return; }
  const res = searchState.results;
  if (!res.length) { st.textContent = `Nessun manga trovato per “${searchState.q.trim()}”. Prova con il titolo originale o inglese.`; box.innerHTML = ''; return; }
  st.innerHTML = g ? `${genreHead}<b class="sr-g">${esc(genreName(g))}</b><span>i ${res.length} manga più popolari</span>` : `${res.length} ${res.length === 1 ? 'risultato' : 'risultati'}`;
  $('#sr-back')?.addEventListener('click', closeGenre);
  box.innerHTML = res.map(cardHTML).join('');
  bindQuickAdd(box, res, drawResults);
}

/* ---------------- Da scoprire (pagina Cerca vuota) ---------------- */
// la serie da cui partono i consigli: l'ultima aggiunta in libreria
const recSeed = () => libList().filter(s => s.id > 0).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))[0] || null;
const discoverData = { trend: null, recs: null, recId: null, trendErr: false, recsErr: false };

// file che scorrono di lato: niente barra, una freccia per lato che fa scorrere di quasi una schermata.
// Le frecce spariscono all'inizio e alla fine; col dito si scorre come prima.
// Le misure si leggono solo nel ResizeObserver e negli eventi, mai subito dopo aver costruito la pagina.
function arrowScroller(row) {
  if (!row || row.parentElement?.classList.contains('scroller')) return;
  const wrap = document.createElement('div');
  wrap.className = 'scroller';
  row.before(wrap); wrap.append(row);
  const btn = (dir, label) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `sc-btn sc-${dir} off`; b.setAttribute('aria-label', label);
    b.innerHTML = ICON.chev;
    b.addEventListener('click', () => row.scrollBy({
      left: (dir === 'prev' ? -1 : 1) * Math.max(row.clientWidth * .8, 120),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    }));
    wrap.append(b); return b;
  };
  const prev = btn('prev', 'Scorri indietro'), next = btn('next', 'Scorri avanti');
  const upd = () => {
    const max = row.scrollWidth - row.clientWidth;
    prev.classList.toggle('off', row.scrollLeft <= 4);
    next.classList.toggle('off', row.scrollLeft >= max - 4);
  };
  row.addEventListener('scroll', upd, { passive: true });
  new ResizeObserver(upd).observe(row);
}

function drawDiscover(on) {
  const box = $('#discover'); if (!box) return;
  box.hidden = !on;
  if (!on) { box.innerHTML = ''; return; }
  const recent = recentQs(), seed = recSeed();
  const recs = discoverData.recId === seed?.id ? discoverData.recs : null;
  const strip = (id, title, list, err, note = '') => `
    <section class="dsc-sec" aria-labelledby="${id}-h">
      <div class="dsc-head"><h2 class="h-sec" id="${id}-h">${title}</h2>${note}</div>
      ${err ? `<p class="hint">Non riesco a caricarli adesso. Riprova più tardi.</p>`
        : `<div class="strip" id="${id}" ${list ? '' : 'aria-busy="true"'}>${list ? list.map(cardHTML).join('') : skeletonCards(6)}</div>`}
    </section>`;
  box.innerHTML = `
    ${recent.length ? `<section class="dsc-sec" aria-labelledby="dsc-recent-h">
      <div class="dsc-head"><h2 class="h-sec" id="dsc-recent-h">Cercati di recente</h2><button class="btn ghost dsc-clear" type="button" id="dsc-clear">Cancella</button></div>
      <div class="chips">${recent.map(q => `<button class="chip" type="button" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    </section>` : ''}
    ${seed && (!recs || recs.length) ? strip('dsc-recs', `Perché hai ${esc(titleOf(seed))}`, recs, discoverData.recsErr && !recs, '<span class="dsc-note">consigliati dai lettori di AniList</span>') : ''}
    ${strip('dsc-trend', 'Di tendenza adesso', discoverData.trend, discoverData.trendErr && !discoverData.trend)}
    <section class="dsc-sec" aria-labelledby="dsc-genre-h">
      <div class="dsc-head"><h2 class="h-sec" id="dsc-genre-h">Esplora per genere</h2></div>
      <div class="chips genres">${genresNow().map(([g, it]) => `<button class="chip" type="button" data-genre="${esc(g)}">${esc(it)}</button>`).join('')}</div>
    </section>`;
  $$('[data-q]', box).forEach(b => b.addEventListener('click', () => {
    const input = $('#q'); input.value = b.dataset.q; searchState.q = b.dataset.q; searchState.genre = null;
    rememberQ(b.dataset.q); runSearch();
  }));
  $('#dsc-clear', box)?.addEventListener('click', () => { try { localStorage.removeItem(recentKey()); } catch {} drawDiscover(true); $('#q')?.focus(); });
  $$('[data-genre]', box).forEach(b => b.addEventListener('click', () => openGenre(b.dataset.genre)));
  if (discoverData.trend) bindQuickAdd($('#dsc-trend', box), discoverData.trend, () => drawDiscover(true));
  if (recs?.length) bindQuickAdd($('#dsc-recs', box), recs, () => drawDiscover(true));
  $$('.strip', box).forEach(arrowScroller);
  loadDiscover();
}

// carica le righe che mancano (dalla cache se fresche), poi ridisegna se sei ancora lì a guardarle
let discoverBusy = false;
async function loadDiscover() {
  const seed = recSeed();
  const needTrend = !discoverData.trend && !discoverData.trendErr;
  const needRecs = seed && discoverData.recId !== seed.id;
  if (discoverBusy || (!needTrend && !needRecs)) return;
  discoverBusy = true;
  const mode = NSFW; // cambiando modalità a metà, le risposte vecchie non servono più
  const sameMode = fn => (...a) => { if (NSFW === mode) fn(...a); };
  const jobs = [];
  if (needTrend) jobs.push(aniQuery('search', aniKey18('§trend'), aniAdult(Q_TREND, true), {})
    .then(sameMode(({ data }) => { discoverData.trend = data.Page.media.map(fromMedia); }), sameMode(() => { discoverData.trendErr = true; })));
  if (needRecs) jobs.push(aniQuery('search', `§rec:${seed.id}`, Q_RECS, { id: seed.id })
    .then(sameMode(({ data }) => {
      const seen = new Set();
      discoverData.recs = (data.Media?.recommendations?.nodes || []).map(n => n.mediaRecommendation)
        .filter(m => m && m.type === 'MANGA' && (NSFW || !m.isAdult) && !seen.has(m.id) && seen.add(m.id))
        .map(fromMedia).filter(s => !DB.series[s.id]).slice(0, 15);
      discoverData.recId = seed.id; discoverData.recsErr = false;
    }), sameMode(() => { discoverData.recsErr = true; discoverData.recId = seed.id; discoverData.recs = null; })));
  await Promise.all(jobs);
  discoverBusy = false;
  await afterPageChange();
  const box = $('#discover');
  if (box && !box.hidden) drawDiscover(true);
}

/* ============================================================
   FOTOCAMERA: codice a barre ISBN
   Si inquadra il retro del volume; dal codice si ricava il volume e la serie, tu confermi e il volume è segnato.
   1. memoria di questo dispositivo (cardinal-isbn) e memoria condivisa su Supabase (isbn_lookup): serie e volume già confermati;
   2. altrimenti api/isbn (catalogo SBN, poi Open Library) dà numero del volume, autori e a volte il nome della serie,
      e la serie si cerca prima nella tua libreria, poi su AniList (per titolo e per autore).
   Il lettore è BarcodeDetector del browser; dove non c'è (iPhone, Windows) si carica da jsDelivr la versione in WebAssembly.
   Le immagini della fotocamera restano sul dispositivo: esce solo il numero ISBN.
   ============================================================ */
const ISBN_KEY = 'cardinal-isbn';
const BD_URL = 'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.5/ponyfill/+esm';
const Q_STAFF = `query ($q: String) { Page(page: 1, perPage: 3) { staff(search: $q) { id name { full } staffMedia(type: MANGA, sort: POPULARITY_DESC, perPage: 25) { edges { staffRole node { ${FIELDS} } } } } } }`;

const isbnOk = s => /^97[89]\d{10}$/.test(s) && (10 - ([...s.slice(0, 12)].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10 === Number(s[12]);
// codice scritto a mano: anche con trattini, spazi o nel vecchio formato a 10 cifre
function isbnFrom(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^\dX]/g, '');
  if (s.length === 10 && /^\d{9}[\dX]$/.test(s)) {
    const b = '978' + s.slice(0, 9);
    const c = (10 - ([...b].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0) % 10)) % 10;
    return b + c;
  }
  return isbnOk(s) ? s : null;
}
const isbnMem = () => readJSON(ISBN_KEY) || {};
function isbnRemember(isbn, id, v) {
  const m = isbnMem();
  m[isbn] = { id: Number(id), v, at: Date.now() };
  const keys = Object.keys(m);
  if (keys.length > 2000) keys.sort((a, b) => m[a].at - m[b].at).slice(0, keys.length - 2000).forEach(k => delete m[k]);
  try { localStorage.setItem(ISBN_KEY, JSON.stringify(m)); } catch {}
}

// confronto di titoli e nomi senza accenti, maiuscole e punteggiatura ("Hyuuga" = "Hyuga")
const fold = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/([ou])u/g, '$1').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sameName = (a, b) => {
  const A = fold(a).split(' ').filter(Boolean), B = fold(b).split(' ').filter(Boolean);
  return A.length > 0 && B.length > 0 && (A.every(x => B.includes(x)) || B.every(x => A.includes(x)));
};
const titleKeys = s => [s.titleRomaji, s.titleEnglish, s.titleNative, itOf(s.id)?.page?.replace(/\s*\(.*\)$/, '')].filter(Boolean).map(fold);
const titleMatch = (s, t) => { const f = fold(t); return f.length >= 2 && titleKeys(s).some(k => k === f || (f.length >= 4 && k.length >= 4 && (k.startsWith(f) || f.startsWith(k)))); };

async function seriesById(id) {
  if (DB.series[id]) return DB.series[id];
  const hit = aniGet('detail', id);
  if (hit) return fromMedia(hit.data.Media);
  const { data } = await aniQuery('detail', id, Q_DETAIL, { id });
  return fromMedia(data.Media);
}

// Quanto è probabile che il volume sia di questa serie. Il catalogo di solito dà solo numero, sottotitolo,
// autori, editore e anno: lo stesso autore ha spesso più serie, e qui si sceglie quella che torna.
const WHY = { both: 5, title: 4, author: 2 };
function isbnScore(s, info, why, hits = 1) {
  let p = WHY[why] ?? 1;
  // più autori del volume in comune (storia e disegni, "Akira Toriyama" e "Toyotaro")
  p += 1.5 * Math.max(0, hits - 1);
  const v = info.volume, tot = totalOf(s), lib = DB.series[s.id];
  // la serie ha meno volumi (finita: impossibile; in corso: forse il totale non è aggiornato)
  if (v && tot && v > tot) p -= s.status === 'FINISHED' ? 8 : 2;
  // volume uscito prima che la serie iniziasse in Giappone
  if (info.year && s.year && info.year < s.year) p -= 8;
  // un primo volume uscito molti anni dopo l'inizio della serie è più probabilmente di una serie nuova dello stesso autore
  else if (v && info.year && s.year && info.year - s.year > v + 3) p -= 2;
  // il nome della serie nel sottotitolo ("11: Forza, Chainsaw man!") o al posto di un autore ("38 / My hero academia, Kohei Horikoshi")
  const hay = ` ${fold([info.title, ...(info.authors || [])].join(' '))} `;
  if (titleKeys(s).some(k => k.length >= 3 && hay.includes(` ${k} `))) p += 4;
  // stesso editore italiano (da Wikipedia, se la serie è già stata guardata)
  const it = itOf(s.id), pub = fold(info.publisher);
  const samePub = x => x && (fold(x).includes(pub) || pub.includes(fold(x)));
  if (pub && it && (it.label || it.house)) p += [it.label, it.house].some(samePub) ? 2 : -1;
  if (lib) {
    p += 1;
    // il volume che viene dopo (o prima) di quelli che hai: quasi certamente è lui
    const o = lib.owned || [];
    if (v && !o.includes(v) && (o.includes(v - 1) || o.includes(v + 1))) p += 2;
    // ce l'hai già: possibile (stai ricontrollando), ma meno probabile di uno che manca
    else if (v && o.includes(v)) p -= 1;
  }
  return p;
}

// Le serie che potrebbero essere quella del volume, la più probabile per prima.
async function isbnCandidates(info) {
  const lib = libList();
  const out = new Map();
  const add = (s, why) => {
    if (!s) return;
    const had = out.get(s.id);
    if (!had || (WHY[why] ?? 1) > (WHY[had.why] ?? 1)) out.set(s.id, { s, why });
  };
  const hits = new Map(); // quanti autori del volume ha la serie
  const rank = () => [...out.values()].map(x => ({ ...x, p: isbnScore(x.s, info, x.why, hits.get(x.s.id)) })).sort((a, b) => b.p - a.p);
  const names = [info.title, ...(info.authors || [])];
  if (info.series) lib.filter(s => titleMatch(s, info.series)).forEach(s => add(s, 'title'));
  for (const s of lib) {
    const n = (info.authors || []).filter(b => s.authors?.some(a => sameName(a, b))).length;
    if (n) { hits.set(s.id, n); add(s, 'author'); }
  }
  lib.filter(s => titleKeys(s).some(k => k.length >= 3 && names.some(n => ` ${fold(n)} `.includes(` ${k} `)))).forEach(s => add(s, 'title'));
  // in libreria c'è una serie che torna di sicuro (titolo, o volume accanto ai tuoi): basta quella, niente richieste ad AniList.
  // Se torna solo l'autore si guarda anche AniList: potrebbe essere un'altra sua serie.
  if (out.size && rank()[0].p >= 5) return rank();
  // niente nella libreria: AniList, per titolo e per autore (passando dalla cache, AniList concede poche richieste)
  const tasks = [];
  if (info.series && !/^\d+$/.test(info.series)) tasks.push(aniQuery('search', info.series, Q_SEARCH, { q: info.series }).then(({ data }) => ({ kind: 'title', list: data.Page.media.map(fromMedia) })));
  for (const name of (info.authors || []).slice(0, 2)) {
    const staff = q => aniQuery('search', `staff2:${q}`, Q_STAFF, { q }).then(({ data }) => data.Page.staff.find(x => sameName(x.name.full, name)) || null);
    // AniList scrive "Eiichirou Oda" e non trova "Eiichiro Oda": allora si cerca solo il cognome
    const last = name.trim().split(/\s+/).pop();
    tasks.push(staff(name).then(st => st || (last.length >= 3 && last !== name.trim() ? staff(last) : null)).then(st => {
      // solo le opere sue: AniList elenca anche quelle dove ha fatto da assistente o traduttore
      const own = (st?.staffMedia?.edges || []).filter(e => !/assist|translat|letter|edit|touch|cooperat|special thanks/i.test(e.staffRole || ''));
      return { kind: 'author', list: own.filter(e => NSFW || !e.node.isAdult).map(e => fromMedia(e.node)) };
    }));
  }
  const res = (await Promise.allSettled(tasks)).filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!res.length && tasks.length) throw new Error('AniList non risponde: scegli tu la serie qui sotto.');
  const byTitle = res.filter(r => r.kind === 'title').flatMap(r => r.list);
  const byAuthor = res.filter(r => r.kind === 'author').flatMap(r => r.list);
  const authorIds = new Set(byAuthor.map(s => s.id));
  const aniHits = new Map();
  for (const r of res.filter(r => r.kind === 'author')) for (const id of new Set(r.list.map(s => s.id))) aniHits.set(id, (aniHits.get(id) || 0) + 1);
  for (const [id, n] of aniHits) hits.set(id, Math.max(hits.get(id) || 0, n));
  // in libreria ma senza autori salvati: l'autore su AniList la ritrova
  lib.filter(s => authorIds.has(s.id)).forEach(s => add(s, 'author'));
  // titolo e autore insieme valgono più di uno solo
  byTitle.filter(s => authorIds.has(s.id)).forEach(s => add(s, 'both'));
  byTitle.filter(s => titleMatch(s, info.series)).slice(0, 2).forEach(s => add(s, 'title'));
  byAuthor.filter(s => s.format !== 'NOVEL').forEach(s => add(s, 'author'));
  byTitle.slice(0, 3).forEach(s => add(s, 'title'));
  return rank().slice(0, 8);
}

// { isbn, from: 'memory'|'shared'|'catalog', info, volume, cands: [{ s, why }] }
async function isbnIdentify(isbn) {
  const mem = isbnMem()[isbn];
  const known = mem ? { ...mem, from: 'memory' } : await Sync?.isbnLookup?.(isbn).then(r => r && { id: r.id, v: r.volume, from: 'shared' });
  if (known) {
    try { return { isbn, from: known.from, info: null, volume: known.v, cands: [{ s: await seriesById(known.id), why: known.from }] }; } catch {}
  }
  let info;
  try {
    const r = await fetch(`api/isbn?isbn=${isbn}`);
    if (!r.ok && r.status !== 404) throw new Error();
    info = await r.json();
  } catch { throw new Error(navigator.onLine ? 'Non riesco a raggiungere il catalogo. Riprova tra poco.' : 'Senza connessione posso riconoscere solo i volumi già scansionati.'); }
  if (!info.found) return { isbn, from: 'catalog', info: null, volume: null, cands: [] };
  let cands = [], error = null;
  try { cands = await isbnCandidates(info); } catch (e) { error = e.message; }
  return { isbn, from: 'catalog', info, volume: info.volume, cands, error };
}

let scan = null;
let bdLoad = null;
async function barcodeDetector() {
  const formats = ['ean_13'];
  try {
    if ('BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('ean_13')) return new BarcodeDetector({ formats });
  } catch {}
  bdLoad ||= import(BD_URL).catch(e => { bdLoad = null; throw e; });
  const mod = await bdLoad;
  return new mod.BarcodeDetector({ formats });
}

function openScanner(from) {
  if (scan) return;
  const ov = document.createElement('div');
  ov.className = 'scan-view';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'scan-h');
  ov.innerHTML = `
    <div class="scan-box">
      <header class="scan-top">
        <h2 id="scan-h">Aggiungi con la fotocamera</h2>
        <button type="button" class="cv-x" id="scan-x" aria-label="Chiudi">${ICON.close}</button>
      </header>
      <div class="scan-cam" id="scan-cam">
        <video id="scan-video" playsinline muted autoplay></video>
        <div class="scan-frame" aria-hidden="true"><span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span><i class="scan-line"></i></div>
        <p class="scan-cam-msg" id="scan-cam-msg"></p>
      </div>
      <p class="status mono scan-status" id="scan-status" role="status"></p>
      <div id="scan-result"></div>
      <form class="scan-manual" id="scan-manual" novalidate>
        <label for="scan-isbn">Oppure scrivi il codice ISBN</label>
        <div class="row">
          <input class="field mono" id="scan-isbn" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="978…">
          <button class="btn" type="submit">Cerca</button>
        </div>
      </form>
      <div id="scan-done"></div>
      <p class="scan-credit">Volumi riconosciuti con il catalogo delle biblioteche italiane (SBN) e Open Library. Le immagini della fotocamera restano sul tuo dispositivo.</p>
    </div>`;
  document.body.append(ov);
  document.body.classList.add('scan-on');
  requestAnimationFrame(() => ov.classList.add('on'));
  scan = { ov, from, stream: null, detector: null, timer: null, paused: false, last: null, lastAt: 0, cur: null, done: [], seq: 0, tick: 0 };
  scan.detP = barcodeDetector().then(async d => {
    // la versione in WebAssembly scarica il suo motore alla prima lettura: la prima la fa su un'immagine vuota
    try { const c = document.createElement('canvas'); c.width = c.height = 8; await d.detect(c); } catch {}
    return d;
  });
  scan.detP.catch(() => {});

  const onKey = e => { if (e.key === 'Escape' && !e.target.closest?.('input')) closeScanner(); };
  const onVis = () => { if (!scan) return; if (document.hidden) stopCamera(); else startCamera(); };
  scan.cleanup = () => { removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onVis); };
  addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  $('#scan-x', ov).addEventListener('click', closeScanner);
  $('#scan-manual', ov).addEventListener('submit', e => {
    e.preventDefault();
    const isbn = isbnFrom($('#scan-isbn').value);
    if (!isbn) { scanStatus('Questo non è un codice ISBN valido: sono 13 cifre e iniziano con 978 o 979.', true); $('#scan-isbn').focus(); return; }
    $('#scan-isbn').value = '';
    onIsbn(isbn);
  });
  scanStatus('Inquadra il codice a barre sul retro del volume.');
  drawScanDone();
  $('#scan-x', ov).focus({ preventScroll: true });
  startCamera();
}

function closeScanner() {
  if (!scan) return;
  const { ov, from, done, cleanup } = scan;
  stopCamera(); cleanup();
  scan = null;
  document.body.classList.remove('scan-on');
  ov.classList.remove('on');
  setTimeout(() => ov.remove(), MOTION ? 200 : 0);
  if (done.length && $('#results')) drawResults();
  from?.focus?.({ preventScroll: true });
}

const scanStatus = (msg, err) => { const st = scan && $('#scan-status', scan.ov); if (st) { st.textContent = msg; st.classList.toggle('err', !!err); } };
const camMsg = msg => {
  if (!scan) return;
  $('#scan-cam-msg', scan.ov).textContent = msg || '';
  scan.ov.querySelector('.scan-cam').classList.toggle('off', !!msg);
};

async function startCamera() {
  if (!scan || scan.stream) return;
  const s = scan;
  if (!navigator.mediaDevices?.getUserMedia) { camMsg('Questo browser non può usare la fotocamera. Scrivi il codice qui sotto.'); return; }
  camMsg('Accendo la fotocamera');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (scan !== s || document.hidden) { stream.getTracks().forEach(t => t.stop()); return; }
    s.stream = stream;
    tuneCamera(stream.getVideoTracks()[0]);
    const v = $('#scan-video', s.ov);
    v.srcObject = stream;
    await v.play().catch(() => {});
  } catch (e) {
    if (scan !== s) return;
    camMsg(e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
      ? "Cardinal non ha il permesso di usare la fotocamera. Puoi darglielo dalle impostazioni del browser, oppure scrivere il codice qui sotto."
      : e?.name === 'NotFoundError' || e?.name === 'OverconstrainedError'
        ? 'Non trovo una fotocamera. Scrivi il codice qui sotto.'
        : 'Non riesco ad accendere la fotocamera. Scrivi il codice qui sotto.');
    return;
  }
  if (!s.detector) {
    camMsg('Preparo il lettore di codici');
    try { s.detector = await (s.detP || barcodeDetector()); }
    catch { if (scan === s) camMsg(navigator.onLine ? 'Non riesco a caricare il lettore di codici. Scrivi il codice qui sotto.' : 'Il lettore di codici serve scaricarlo una volta con la connessione. Intanto scrivi il codice qui sotto.'); return; }
  }
  if (scan !== s || !s.stream) return;
  camMsg('');
  detectLoop(s);
}

function stopCamera() {
  if (!scan) return;
  clearTimeout(scan.timer);
  scan.stream?.getTracks().forEach(t => t.stop());
  scan.stream = null;
  const v = $('#scan-video', scan.ov); if (v) v.srcObject = null;
}

// Messa a fuoco continua e un po' di zoom dove si può (Android): il codice si legge tenendo il volume
// più lontano, dove la fotocamera mette a fuoco. Se il telefono non lo permette, si va avanti così.
async function tuneCamera(track) {
  const cap = track?.getCapabilities?.() || {};
  const want = {};
  if (cap.focusMode?.includes('continuous')) want.focusMode = 'continuous';
  if (cap.zoom?.max >= 1.5) want.zoom = Math.min(2, cap.zoom.max);
  if (Object.keys(want).length) try { await track.applyConstraints({ advanced: [want] }); } catch {}
}

// Si legge solo la fascia dentro il mirino (più piccola, quindi più veloce e più nitida per il lettore),
// con un po' di margine; una volta su quattro l'immagine intera, nel caso il codice sia fuori dal mirino.
function scanArea(s, v) {
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh || s.tick++ % 4 === 3) return v;
  const box = v.getBoundingClientRect();
  const k = Math.max(box.width / vw, box.height / vh);          // object-fit: cover
  const seenW = box.width / k, seenH = box.height / k;           // parte del video che si vede
  const x0 = (vw - seenW) / 2, y0 = (vh - seenH) / 2;
  const sx = x0 + seenW * .04, sw = seenW * .92, sy = y0 + seenH * .2, sh = seenH * .6;
  const c = s.canvas ||= document.createElement('canvas');
  c.width = Math.round(sw); c.height = Math.round(sh);
  c.getContext('2d', { willReadFrequently: true }).drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height);
  return c;
}

function detectLoop(s) {
  clearTimeout(s.timer);
  s.timer = setTimeout(async () => {
    if (scan !== s || !s.stream) return;
    const v = $('#scan-video', s.ov);
    if (!s.paused && v.readyState >= 2) {
      try {
        const codes = await s.detector.detect(scanArea(s, v));
        const isbn = codes.map(c => String(c.rawValue || '')).find(isbnOk);
        // lo stesso codice ancora inquadrato dopo averlo segnato non riparte subito
        if (isbn && scan === s && !s.paused && (isbn !== s.last || Date.now() - s.lastAt > 8000)) {
          navigator.vibrate?.(35);
          onIsbn(isbn);
        }
      } catch {}
    }
    if (scan === s) detectLoop(s);
  }, 90);
}

async function onIsbn(isbn) {
  if (!scan) return;
  const s = scan, seq = ++s.seq;
  s.paused = true; s.last = isbn; s.lastAt = Date.now();
  s.ov.classList.add('found');
  scanStatus(`Cerco il volume ${isbn}`);
  $('#scan-result', s.ov).innerHTML = `<div class="scan-card glass is-loading"><div class="sc-cv skeleton"></div><div class="sc-body"><p class="status mono"><span class="cur">interrogo il catalogo</span></p></div></div>`;
  try {
    const r = await isbnIdentify(isbn);
    if (scan !== s || seq !== s.seq) return;
    s.cur = { ...r, pick: r.cands[0]?.s || null, vol: r.volume || null, alt: false, q: r.info?.series && !/^\d+$/.test(r.info.series) ? r.info.series : '' };
    drawScanCard();
    // sul telefono la fotocamera occupa mezzo schermo: la scheda trovata deve vedersi
    s.ov.querySelector('.scan-card')?.scrollIntoView({ block: 'nearest', behavior: MOTION ? 'smooth' : 'auto' });
  } catch (e) {
    if (scan !== s || seq !== s.seq) return;
    s.cur = null;
    $('#scan-result', s.ov).innerHTML = '';
    scanStatus(e.message, true);
    resumeScan(false);
  }
}

function resumeScan(clear = true) {
  if (!scan) return;
  scan.paused = false; scan.lastAt = Date.now();
  scan.ov.classList.remove('found');
  if (clear) { scan.cur = null; $('#scan-result', scan.ov).innerHTML = ''; }
}

const SCAN_FROM = { memory: 'Lo avevi già scansionato', shared: 'Riconosciuto grazie agli altri utenti di Cardinal', catalog: 'Dal catalogo delle biblioteche' };

function drawScanCard() {
  const s = scan, c = s?.cur; if (!c) return;
  const box = $('#scan-result', s.ov);
  const p = c.pick;
  const lib = p && DB.series[p.id];
  const has = !!(lib && c.vol && lib.owned?.includes(c.vol));
  const raw = c.info?.title && c.info.title !== c.info.series ? c.info.title : null;
  const others = c.cands.filter(x => x.s.id !== p?.id);
  scanStatus(p ? `${SCAN_FROM[c.from]}: controlla e conferma.` : c.info ? 'Ho trovato il volume ma non so di quale serie è: sceglila qui sotto.' : 'Non conosco questo codice: scegli tu serie e volume.', false);
  box.innerHTML = `
    <div class="scan-card glass">
      <div class="sc-cv" id="sc-cv"></div>
      <div class="sc-body">
        <p class="sc-isbn mono">ISBN ${esc(c.isbn)}${c.info?.publisher ? `, ${esc(c.info.publisher)}` : ''}</p>
        <h3 class="sc-t">${p ? esc(titleOf(p)) : 'Serie da scegliere'}</h3>
        ${raw || c.info?.authors?.length ? `<p class="sc-sub">${esc([raw ? `“${raw}”` : null, c.info?.authors?.join(', ')].filter(Boolean).join(', di '))}</p>` : ''}
        <div class="sc-vol">
          <label for="sc-n">Volume</label>
          <button class="btn sc-step" type="button" data-step="-1" aria-label="Volume precedente">${ICON.minus}</button>
          <input class="field mono sc-n" id="sc-n" type="number" min="1" max="999" inputmode="numeric" value="${c.vol ?? ''}" placeholder="?">
          <button class="btn sc-step" type="button" data-step="1" aria-label="Volume successivo">${ICON.plus}</button>
        </div>
        <p class="sc-state">${!p ? '' : !c.vol ? 'Non ho trovato il numero del volume: scrivilo tu.' : has ? `Il volume ${c.vol} è già nella tua libreria.` : lib ? `Lo segno tra i tuoi volumi di questa serie.` : 'La serie non è ancora nella tua libreria: la aggiungo.'}</p>
        <div class="row sc-acts">
          <button class="btn primary" type="button" id="sc-ok" ${p && c.vol ? '' : 'disabled'}>${ICON.check}${has ? 'Va bene così' : c.vol ? `Segna il volume ${c.vol}` : 'Segna il volume'}</button>
          <button class="btn ghost" type="button" id="sc-skip">Salta</button>
        </div>
      </div>
      <div class="sc-alt">
        ${p && !c.alt ? `<button class="btn ghost sc-other" type="button" id="sc-other">Non è questa serie?</button>` : `
          ${others.length ? `<p class="sc-alt-h">${p ? 'Altre serie possibili' : 'Forse è una di queste'}</p><div class="sc-cands">${others.map(x => candHTML(x.s)).join('')}</div>` : ''}
          <form class="sc-find" id="sc-find" role="search">
            <label for="sc-q">${others.length ? 'Oppure cerca la serie' : 'Cerca la serie'}</label>
            <div class="row"><input class="field" id="sc-q" type="search" autocomplete="off" spellcheck="false" placeholder="titolo del manga" value="${esc(c.q)}"><button class="btn" type="submit">Cerca</button></div>
          </form>
          <div class="sc-cands" id="sc-found"></div>`}
        ${c.error ? `<p class="status err">${esc(c.error)}</p>` : ''}
      </div>
    </div>`;

  scanCover(c);
  const n = $('#sc-n', box);
  // mentre scrivi il numero cambia solo il pulsante (ridisegnare farebbe perdere il tocco su "Segna")
  n.addEventListener('input', () => {
    const v = parseInt(n.value, 10); c.vol = v > 0 && v < 1000 ? v : null;
    const ok = $('#sc-ok', box), have = !!(c.vol && DB.series[p?.id]?.owned?.includes(c.vol));
    scanCover(c);
    ok.disabled = !(p && c.vol);
    ok.innerHTML = `${ICON.check}${have ? 'Va bene così' : c.vol ? `Segna il volume ${c.vol}` : 'Segna il volume'}`;
    $('.sc-state', box).textContent = !p ? '' : !c.vol ? 'Scrivi il numero del volume.' : have ? `Il volume ${c.vol} è già nella tua libreria.` : DB.series[p.id] ? 'Lo segno tra i tuoi volumi di questa serie.' : 'La serie non è ancora nella tua libreria: la aggiungo.';
  });
  n.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); confirmScan(); } });
  $$('[data-step]', box).forEach(b => b.addEventListener('click', () => { c.vol = Math.min(999, Math.max(1, (c.vol || 0) + Number(b.dataset.step))); drawScanCard(); $(`[data-step="${b.dataset.step}"]`, box)?.focus(); }));
  $('#sc-ok', box).addEventListener('click', confirmScan);
  $('#sc-skip', box).addEventListener('click', () => { resumeScan(); scanStatus('Inquadra il prossimo volume.'); });
  $('#sc-other', box)?.addEventListener('click', () => { c.alt = true; drawScanCard(); (others.length ? box.querySelector('[data-pick]') : $('#sc-q', box))?.focus(); });
  const bindPicks = root => $$('[data-pick]', root).forEach(b => b.addEventListener('click', () => {
    const id = Number(b.dataset.pick);
    const hit = c.cands.find(x => x.s.id === id)?.s || c.found?.find(x => x.id === id);
    if (!hit) return;
    if (!c.cands.some(x => x.s.id === id)) c.cands.unshift({ s: hit, why: 'manual' });
    c.pick = hit; c.alt = false; c.manual = true;
    drawScanCard(); $('#sc-ok', box)?.focus?.();
  }));
  bindPicks(box);
  const find = $('#sc-find', box);
  if (find) {
    const run = async () => {
      const q = $('#sc-q', box).value.trim(); c.q = q;
      const out = $('#sc-found', box);
      if (q.length < 2) { out.innerHTML = ''; return; }
      out.innerHTML = '<p class="status mono"><span class="cur">cerco su AniList</span></p>';
      try {
        const { data } = await aniQuery('search', q, Q_SEARCH, { q });
        if (scan?.cur !== c) return;
        c.found = data.Page.media.map(fromMedia).slice(0, 8);
        out.innerHTML = c.found.length ? c.found.map(candHTML).join('') : `<p class="status">Nessun manga trovato per “${esc(q)}”.</p>`;
        bindPicks(out);
      } catch (e) { if (scan?.cur === c) out.innerHTML = `<p class="status err">${esc(e.message)}</p>`; }
    };
    find.addEventListener('submit', e => { e.preventDefault(); run(); });
    if (c.q && !p) run();
  }
}

// Nella scheda trovata la copertina è quella del volume scelto (MangaDex), e cambia col numero;
// se MangaDex non ce l'ha resta la copertina della serie. Le copertine della serie si chiedono una volta sola.
function scanCover(c) {
  const box = scan?.cur === c && $('#sc-cv', scan.ov); if (!box) return;
  const p = c.pick;
  const src = (p && c.vol && mdCover(p.id, c.vol)) || p?.thumb || null;
  const img = box.querySelector('img');
  if (!src) { box.innerHTML = ''; return; }
  if (img) { if (img.getAttribute('src') !== src) img.src = src; }
  else box.innerHTML = `<img src="${esc(src)}" alt="">`;
  box.querySelector('img').alt = c.vol && mdCover(p.id, c.vol) ? `Copertina del volume ${c.vol}` : '';
  if (p && !mdFresh(p.id) && (p.titleRomaji || p.titleEnglish)) {
    mdFetch(p).then(() => { if (scan?.cur === c && c.pick === p) scanCover(c); }, () => {});
  }
}

function candHTML(s) {
  const lib = DB.series[s.id];
  const meta = lib ? `in libreria, ${lib.owned.length} ${volWord(lib.owned.length)}` : [s.year, FORMAT[s.format] && s.format !== 'MANGA' ? FORMAT[s.format] : null].filter(Boolean).join(', ');
  return `<button type="button" class="sc-cand" data-pick="${s.id}">
    <span class="sc-cand-cv">${s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy">` : ''}</span>
    <span class="sc-cand-t">${esc(titleOf(s))}<small>${esc(meta)}</small></span>
  </button>`;
}

function confirmScan() {
  const s = scan, c = s?.cur; if (!c?.pick || !c.vol) return;
  const p = c.pick, id = p.id, v = c.vol;
  const before = medalOf(DB.series[id]);
  const added = ensureInLib(p);
  const owned = DB.series[id].owned || [];
  const has = owned.includes(v);
  if (!has) setVols(id, 'owned', [...owned, v]);
  else if (added) { save(); updateTopStat(); }
  const after = medalOf(DB.series[id]);
  if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal(DB.series[id], after);
  // ricordato qui e, se confermato da te (o scelto a mano), anche per gli altri
  isbnRemember(c.isbn, id, v);
  if (c.from === 'catalog' || c.manual || v !== c.volume) Sync?.isbnConfirm?.(c.isbn, id, v);
  if (!has) s.done.unshift({ id, v, t: titleOf(DB.series[id]) });
  drawScanDone();
  resumeScan();
  scanStatus(has ? 'Già in libreria. Inquadra il prossimo volume.' : `Volume ${v} di ${titleOf(DB.series[id])} segnato${added ? ', serie aggiunta alla libreria' : ''}. Inquadra il prossimo.`);
}

function drawScanDone() {
  if (!scan) return;
  const d = scan.done, box = $('#scan-done', scan.ov);
  box.innerHTML = d.length ? `<div class="scan-done">
      <p class="sc-alt-h">Segnati adesso: <b class="mono">${d.length}</b></p>
      <ul>${d.map(x => `<li><a href="#/manga/${x.id}" data-go>${esc(x.t)}</a><span class="mono">${x.v}</span></li>`).join('')}</ul>
    </div>` : '';
  $$('[data-go]', box).forEach(a => a.addEventListener('click', () => closeScanner()));
}

/* ============================================================
   DETTAGLIO
   ============================================================ */
let detail = null; // { id, s, loading, error, expanded }

function renderDetail(id) {
  const saved = aniGet('detail', id);
  const base = DB.series[id] || searchState.results?.find(r => r.id === id) || null;
  const known = saved ? { ...fromMedia(saved.data.Media), ...(base || {}) } : base;
  const upToDate = aniFresh(saved);
  if (upToDate && DB.series[id]) mergeInfo(fromMedia(saved.data.Media));
  detail = { id, s: known ? { ...known } : null, loading: !upToDate, error: null, expanded: false };
  drawDetail();
  if (!itFresh(id)) {
    const before = JSON.stringify(itOf(id));
    itFetch(id).then(d => afterPageChange().then(() => { if (detail?.id === id && JSON.stringify(d) !== before) drawDetail(); }), () => {});
  }
  mdLoad(id, detail.s);
  if (upToDate) return; // scheda aggiornata da meno di 3 giorni: niente rete
  // i dati di AniList arrivano spesso a metà del cambio pagina: si ridisegna a animazione finita
  aniQuery('detail', id, Q_DETAIL, { id }).then(({ data: d }) => afterPageChange().then(() => {
    if (!detail || detail.id !== id) return;
    const fresh = fromMedia(d.Media);
    if (DB.series[id]) { mergeInfo(fresh); save(); }
    detail.s = { ...(detail.s || {}), ...fresh, owned: ownedOf(id), totalOverride: DB.series[id]?.totalOverride ?? null };
    detail.loading = false; drawDetail();
    mdLoad(id, detail.s);
  }), e => afterPageChange().then(() => {
    if (!detail || detail.id !== id) return;
    // con i dati già salvati (libreria o visita precedente) la scheda è completa: l'errore non serve mostrarlo
    detail.loading = false; detail.error = detail.s?.description ? null : e.message; drawDetail();
  }));
}

function backButton() {
  const fromApp = navCount > 1 && history.length > 1;
  return `<a class="btn ghost back" href="#/" ${fromApp ? 'data-back' : ''}>${ICON.back}Indietro</a>`;
}

function drawDetail() {
  const { s, loading, error, id } = detail;
  if (!NSFW && (adultOf(DB.series[id]) || adultOf(s))) {
    view.innerHTML = `${backButton()}
      <div class="empty glass"><h2>Contenuto non disponibile</h2><p>Questa serie non si può aprire da qui.</p><a class="btn primary" href="#/">Vai alla libreria</a></div>`;
    bindBack(); return;
  }
  if (!s) {
    view.innerHTML = `${backButton()}
      <div class="d-hero"><div class="holo"><div class="skeleton" style="aspect-ratio:2/3;border-radius:2px"></div></div>
      <div class="d-info"><p class="status mono ${error ? 'err' : ''}">${error ? esc(error) : '<span class="cur">recupero la scheda della serie</span>'}</p></div></div>`;
    bindBack(); return;
  }
  const lib = DB.series[id];
  const cur = lib ? { ...s, ...lib } : s;
  const alt = altTitleOf(cur);
  const years = cur.year ? (cur.endYear && cur.endYear !== cur.year ? `${cur.year}–${cur.endYear}` : cur.status === 'RELEASING' ? `dal ${cur.year}` : `${cur.year}`) : '—';
  const total = totalOf(cur);
  const desc = cur.description;
  const it = itOf(id);
  const itHouse = it && [it.label, it.house && it.house !== it.label ? it.house : null].filter(Boolean).join(', ');

  view.innerHTML = `
    ${backButton()}
    <article class="detail" style="--c:${esc(cur.color || DB.settings.accent)}">
      <div class="d-hero">
        <figure class="holo">
          <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
          ${cur.cover ? `<img src="${esc(cur.cover)}" alt="Copertina di ${esc(titleOf(cur))}">` : '<div class="skeleton" style="aspect-ratio:2/3"></div>'}
        </figure>
        <div class="d-info">
          <h1>${esc(titleOf(cur))}</h1>
          ${alt || cur.titleNative ? `<p class="alt-t">${esc([alt, cur.titleNative].filter(Boolean).join('  /  '))}</p>` : ''}
          <dl class="facts">
            ${it?.vols
              ? `<div><dt>Volumi in Italia</dt><dd class="mono">${it.vols}${it.total > it.vols ? ` di ${it.total}` : ''}</dd></div>
                 ${cur.apiVolumes ? `<div><dt>In Giappone</dt><dd class="mono">${cur.apiVolumes}</dd></div>` : ''}`
              : `<div><dt>Volumi pubblicati</dt><dd class="mono">${total ?? 'non noti'}</dd></div>`}
            <div><dt>Stato</dt><dd>${esc(STATUS[cur.status] || '—')}${it?.status ? `<small class="it-st">in Italia ${esc(it.status)}</small>` : ''}</dd></div>
            ${itHouse ? `<div><dt>Edizione italiana</dt><dd>${esc(itHouse)}</dd></div>` : ''}
            <div><dt>Anni</dt><dd class="mono">${esc(years)}</dd></div>
            ${cur.authors?.length ? `<div><dt>${cur.authors.length > 1 ? 'Autori' : 'Autore'}</dt><dd>${esc(cur.authors.join(', '))}</dd></div>` : ''}
            ${cur.format && cur.format !== 'MANGA' ? `<div><dt>Formato</dt><dd>${esc(FORMAT[cur.format] || cur.format)}</dd></div>` : ''}
          </dl>
          ${cur.genres?.length ? `<ul class="genres">${cur.genres.map(g => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
          <div class="d-actions">
            ${lib
              ? `<span class="btn" aria-disabled="true">${ICON.check}In libreria</span><button class="btn danger" type="button" id="remove">Rimuovi dalla libreria</button>`
              : `<button class="btn primary" type="button" id="add">${ICON.plus}Aggiungi alla libreria</button>`}
            <button class="btn" type="button" id="to-list">${ICON.list}${listsWith(id).length ? 'Nelle tue liste' : 'Aggiungi a una lista'}</button>
            ${NSFW && lib && !cur.ani18 ? `<button class="btn ghost" type="button" id="move18">${lib.adult ? 'Sposta nella libreria normale' : 'Sposta nella libreria +18'}</button>` : ''}
          </div>
          <section class="plot">
            <h2>Trama</h2>
            ${desc
              ? `<p class="desc ${detail.expanded ? '' : 'clamp'}" id="desc">${esc(desc)}</p>
                 <div class="plot-tools">
                   ${desc.length > 420 ? `<button class="btn ghost" type="button" id="more">${detail.expanded ? 'Mostra meno' : 'Leggi tutto'}</button>` : ''}
                   <a class="btn ghost" target="_blank" rel="noopener" href="https://translate.google.com/?sl=auto&tl=it&op=translate&text=${encodeURIComponent(desc.slice(0, 4500))}">Traduci in italiano ${ICON.ext}</a>
                   ${cur.url ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(cur.url)}">Apri su AniList ${ICON.ext}</a>` : ''}
                   ${it?.page ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://it.wikipedia.org/wiki/${encodeURIComponent(it.page.replace(/ /g, '_'))}">Apri su Wikipedia ${ICON.ext}</a>` : ''}
                 </div>`
              : `<p class="status mono ${error ? 'err' : ''}">${loading ? '<span class="cur">recupero la trama</span>' : error ? esc(error) : 'AniList non ha una trama per questa serie.'}</p>`}
          </section>
        </div>
      </div>
      <section class="vol-panel glass" id="vol-panel" aria-labelledby="vol-h"></section>
      <section class="cv-shelf" id="cv-shelf" aria-labelledby="cv-h" hidden></section>
    </article>`;
  bindBack();
  $('#add')?.addEventListener('click', () => { ensureInLib(cur); save(); updateTopStat(); drawDetail(); toast('Aggiunto alla libreria'); });
  $('#remove')?.addEventListener('click', () => {
    const backup = DB.series[id];
    bury(id); save(); updateTopStat(); drawDetail();
    toast('Rimosso dalla libreria', { label: 'Annulla', run: () => { DB.series[id] = backup; touch(id); save(); updateTopStat(); if (detail?.id === id) drawDetail(); } });
  });
  $('#more')?.addEventListener('click', () => { detail.expanded = !detail.expanded; drawDetail(); });
  $('#move18')?.addEventListener('click', () => {
    const it = DB.series[id]; if (!it) return;
    if (it.adult) delete it.adult; else it.adult = true;
    touch(id); save(); updateTopStat(); drawDetail();
    toast(it.adult ? 'Spostata nella libreria +18' : 'Spostata nella libreria normale');
  });
  $('#to-list').addEventListener('click', e => openListDialog(cur, e.currentTarget));
  drawVolumes();
  drawCovers();
}

/* ---------------- Copertine dei volumi nella scheda ----------------
   Una fila di copertine (quelle che hai accese, le altre spente) e, toccandone una, il visore a tutto schermo.
   Una copertina per volume: l'edizione italiana se c'è, altrimenti la giapponese. Le varianti sono le copertine
   alternative della stessa edizione (non la stessa copertina in un'altra lingua): compaiono solo se esistono. */
const LOCALE_NAMES = (() => { try { return new Intl.DisplayNames(['it'], { type: 'language' }); } catch { return null; } })();
const localeName = l => {
  const fixed = { it: 'italiana', ja: 'giapponese', en: 'inglese', fr: 'francese', es: 'spagnola', 'es-la': 'latinoamericana', de: 'tedesca', 'pt-br': 'brasiliana', zh: 'cinese', 'zh-hk': 'di Hong Kong', ko: 'coreana' };
  if (fixed[l]) return `Edizione ${fixed[l]}`;
  const n = l && LOCALE_NAMES?.of(l);
  return n ? `Edizione in ${n}` : 'Edizione';
};
const mdVariants = (d, n) => {
  if (!d?.covers?.[n]) return [];
  const l = d.locales?.[n] || '';
  const same = (d.variants?.[n] || []).filter(x => x.l === l);
  return same.length ? same : [{ f: d.covers[n], l }];
};

function drawCovers() {
  const box = $('#cv-shelf'); if (!box || !detail) return;
  const id = detail.id, d = mdOf(id);
  const nums = d ? Object.keys(d.covers || {}).map(Number).sort((a, b) => a - b) : [];
  box.hidden = !nums.length;
  if (!nums.length) { box.innerHTML = ''; return; }
  const owned = new Set(DB.series[id]?.owned || []);
  const extra = nums.reduce((k, n) => k + Math.max(0, mdVariants(d, n).length - 1), 0);
  box.innerHTML = `
    <div class="cv-head">
      <h2 class="h-sec" id="cv-h">Copertine</h2>
      <p class="hint">${nums.length} ${volWord(nums.length)}${extra ? `, ${extra} ${extra === 1 ? 'variante' : 'varianti'}` : ''}. Copertine da <a href="https://mangadex.org/title/${d.id}" target="_blank" rel="noopener">MangaDex</a>.</p>
    </div>
    <div class="cv-row" role="list">
      ${nums.map(n => {
        const k = mdVariants(d, n).length;
        return `<button type="button" role="listitem" class="cv-it${owned.has(n) ? ' on' : ''}" data-cv="${n}" aria-label="Volume ${n}${owned.has(n) ? ', lo hai' : ''}${k > 1 ? `, ${k} copertine` : ''}: vedi la copertina">
          <img src="${mdCover(id, n)}" alt="" loading="lazy" decoding="async" width="128" height="192">
          <span class="cv-n mono">${n}</span>${k > 1 ? `<span class="cv-k">${k}</span>` : ''}
        </button>`;
      }).join('')}
    </div>`;
  $$('[data-cv]', box).forEach(b => b.addEventListener('click', () => openCoverViewer(Number(b.dataset.cv), 0, b)));
  arrowScroller($('.cv-row', box));
}

// visore: volume n, variante v. Frecce (anche da tastiera) per i volumi, miniature per le varianti, Esc per chiudere.
function openCoverViewer(n, v, from) {
  const id = detail?.id, d = mdOf(id); if (!d) return;
  const nums = Object.keys(d.covers).map(Number).sort((a, b) => a - b);
  let ov = $('.cv-view');
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'cv-view';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    document.body.append(ov);
    requestAnimationFrame(() => ov.classList.add('on'));
    const close = () => {
      removeEventListener('keydown', onKey);
      ov.classList.remove('on');
      setTimeout(() => ov.remove(), MOTION ? 220 : 0);
      ov.__from?.focus({ preventScroll: true });
    };
    const onKey = e => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') ov.querySelector('.cv-prev')?.click();
      else if (e.key === 'ArrowRight') ov.querySelector('.cv-next')?.click();
    };
    addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('.cv-x')) close(); });
    ov.__from = from;
  }
  const list = mdVariants(d, n), cur = list[v] || list[0];
  const i = nums.indexOf(n), prev = nums[i - 1], next = nums[i + 1];
  const has = (DB.series[id]?.owned || []).includes(n);
  ov.setAttribute('aria-label', `Copertina del volume ${n}`);
  ov.innerHTML = `
    <button type="button" class="cv-x" aria-label="Chiudi">${ICON.close}</button>
    <figure class="cv-big">
      <img src="${mdURL(d, cur.f, true)}" alt="Copertina del volume ${n}, ${esc(localeName(cur.l).toLowerCase())}">
      <figcaption><b>Volume ${n}</b><span>${esc(localeName(cur.l))}${list.length > 1 ? `, ${v + 1} di ${list.length}` : ''}${has ? ', lo hai' : ''}</span></figcaption>
    </figure>
    ${prev != null ? `<button type="button" class="cv-prev" aria-label="Volume ${prev}">${ICON.back}</button>` : ''}
    ${next != null ? `<button type="button" class="cv-next" aria-label="Volume ${next}">${ICON.back}</button>` : ''}
    ${list.length > 1 ? `<div class="cv-vars" role="group" aria-label="Varianti del volume ${n}">${list.map((x, k) => `
      <button type="button" data-var="${k}" aria-pressed="${k === v}" aria-label="${esc(localeName(x.l))}"><img src="${mdURL(d, x.f)}" alt="" loading="lazy" decoding="async"><span>${esc(x.l || '?')}</span></button>`).join('')}</div>` : ''}`;
  ov.querySelector('.cv-prev')?.addEventListener('click', () => openCoverViewer(prev, 0));
  ov.querySelector('.cv-next')?.addEventListener('click', () => openCoverViewer(next, 0));
  $$('[data-var]', ov).forEach(b => b.addEventListener('click', () => openCoverViewer(n, Number(b.dataset.var))));
  (ov.querySelector('[aria-pressed="true"]') || ov.querySelector('.cv-x')).focus({ preventScroll: true });
}

function bindBack() {
  $('[data-back]')?.addEventListener('click', e => { e.preventDefault(); history.back(); });
}

let volMode = 'own'; // 'own' = tocchi per segnare i volumi che hai, 'read' = quelli letti

function drawVolumes(focusN, popN) {
  const panel = $('#vol-panel'); if (!panel) return;
  const id = detail.id;
  const lib = DB.series[id];
  const cur = { ...detail.s, ...(lib || {}) };
  const owned = new Set(lib?.owned || []), read = new Set(lib?.read || []);
  const reading = volMode === 'read';
  const field = reading ? 'read' : 'owned';
  const set = reading ? read : owned;
  const total = totalOf(cur);
  const slots = Math.max(total || 0, ...(owned.size ? owned : [0]), ...(read.size ? read : [0]));
  const base = baseVolumes(cur), baseIt = itOf(id)?.vols != null;
  const fromApi = cur.totalOverride == null && base != null;

  let note = '';
  if (!total && !detail.loading) {
    note = cur.status === 'RELEASING' || cur.status === 'HIATUS'
      ? 'AniList non indica quanti volumi sono usciti per le serie in corso. Scrivi tu il numero qui sotto, oppure segna direttamente i volumi che hai.'
      : 'AniList non indica il numero di volumi di questa serie. Scrivi tu quanti sono, oppure segna direttamente i volumi che hai.';
  }

  let tiles = '';
  for (let i = 1; i <= slots; i++) {
    const on = owned.has(i), rd = read.has(i);
    const cv = mdCover(id, i);
    tiles += `<button type="button" class="vt${on ? ' on' : ''}${rd ? ' read' : ''}${cv ? ' cv' : ''}${popN === i ? ' pop' : ''}"${cv ? ` style="--vc:url('${cv}')"` : ''} data-n="${i}" aria-pressed="${set.has(i)}" aria-label="Volume ${i}: ${on ? 'lo hai' : 'non lo hai'}${rd ? ', letto' : ''}">${i}</button>`;
  }
  // "−" toglie l'ultimo posto, solo se è vuoto (né posseduto né letto): per chi ne ha aggiunto uno di troppo
  if (!reading && (slots > 1 || (slots && base == null)) && !owned.has(slots) && !read.has(slots)) tiles += `<button type="button" class="vt add" id="vol-less" aria-label="Togli il volume ${slots} dalla serie" title="Togli il volume ${slots}">−</button>`;
  if (!reading) tiles += `<button type="button" class="vt add" id="vol-more" aria-label="Aggiungi il volume ${slots + 1} alla serie" title="Aggiungi il volume ${slots + 1}">+</button>`;

  const meter = (src, cls) => slots && slots <= 200 ? `<div class="meter ${cls}" aria-hidden="true">${Array.from({ length: slots }, (_, k) => `<i class="${src.has(k + 1) ? 'on' : ''}"></i>`).join('')}</div>` : '';

  panel.innerHTML = `
    <div class="vol-head">
      <h2 class="h-sec" id="vol-h">I tuoi volumi</h2>
      <div class="seg vol-mode" role="group" aria-label="Cosa segni toccando un volume">
        <button type="button" data-vm="own" aria-pressed="${!reading}">Li ho</button>
        <button type="button" data-vm="read" aria-pressed="${reading}">Letti</button>
      </div>
    </div>
    <p class="vol-count"><b class="mono">${owned.size}</b> ${total ? `di ${total} ` : ''}${owned.size === 1 ? 'posseduto' : 'posseduti'}, <b class="mono">${read.size}</b> ${read.size === 1 ? 'letto' : 'letti'}</p>
    ${meter(owned, 'own')}${meter(read, 'read')}
    ${medalLine(cur)}
    ${note ? `<p class="vol-note">${note}</p>` : ''}
    <div class="vol-grid ${reading ? 'mode-read' : ''}" role="group" aria-label="${reading ? 'Tocca i volumi che hai letto' : 'Tocca i volumi che hai'}">${tiles}</div>
    <div class="vol-tools">
      <form id="range-form">
        <label for="range">${reading ? 'Segna più volumi letti insieme' : 'Segna più volumi insieme'}</label>
        <div class="row">
          <input class="field range-in" id="range" placeholder="1-5, 8, 12" inputmode="numeric" autocomplete="off">
          <button class="btn primary" type="submit" data-mode="add">Segna</button>
          <button class="btn" type="submit" data-mode="del">Togli</button>
        </div>
        <p class="hint">Numeri singoli o intervalli, separati da virgola.</p>
      </form>
      <div>
        <label for="total">Volumi pubblicati</label>
        <div class="row">
          <input class="field total-in" id="total" type="number" min="0" max="999" inputmode="numeric" value="${total ?? ''}" placeholder="?">
          ${cur.totalOverride != null && base != null ? `<button class="btn ghost" type="button" id="total-reset">${baseIt ? 'Usa i volumi italiani' : 'Usa AniList'} (${base})</button>` : ''}
        </div>
        <p class="hint">${fromApi ? (baseIt ? 'Volumi usciti in Italia secondo Wikipedia. Cambialo se la tua edizione ne ha di più o di meno.' : 'Dato di AniList. Cambialo se la tua edizione ne ha di più o di meno.') : cur.totalOverride != null ? 'Numero impostato da te.' : 'Puoi impostarlo tu.'}</p>
      </div>
      <div class="row" style="grid-column:1/-1">
        ${slots ? `<button class="btn" type="button" id="all">${reading ? `Tutti letti (${slots})` : `Segna tutti i ${slots}`}</button>` : ''}
        ${set.size ? `<button class="btn ghost" type="button" id="none">${reading ? 'Nessuno letto' : 'Togli tutti'}</button>` : ''}
      </div>
    </div>`;

  // ogni modifica: salva, ridisegna e, se la serie sale di medaglia, lo annuncia
  const commit = (list, msg, n, pop) => {
    // la medaglia si annuncia prima degli obiettivi che sblocca (quelli arrivano dal salvataggio)
    const before = medalOf(DB.series[id]);
    const after = medalOf({ ...cur, ...(DB.series[id] || {}), [field]: list });
    if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal({ ...cur, ...(DB.series[id] || {}) }, after);
    const added = ensureInLib(cur);
    setVols(id, field, list);
    if (added) { drawDetail(); toast('Aggiunto alla libreria'); }
    else drawVolumes(n, pop);
    if (msg && !added) toast(msg);
  };
  // la fila delle copertine segue quello che hai
  $$('#cv-shelf [data-cv]').forEach(b => b.classList.toggle('on', owned.has(Number(b.dataset.cv))));
  const word = reading ? ['letto', 'letti'] : ['segnato', 'segnati'];

  $$('[data-vm]', panel).forEach(b => b.addEventListener('click', () => { volMode = b.dataset.vm; drawVolumes(); }));
  $$('.vt[data-n]', panel).forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.n);
    const has = set.has(n);
    commit(has ? [...set].filter(x => x !== n) : [...set, n], null, n, has ? null : n);
  }));
  $('#vol-more')?.addEventListener('click', () => {
    const added = ensureInLib(cur);
    DB.series[id].totalOverride = slots + 1;
    touch(id); save(); updateTopStat();
    if (added) drawDetail(); else drawVolumes();
    $('#vol-more')?.focus();
  });
  $('#vol-less')?.addEventListener('click', () => {
    const added = ensureInLib(cur);
    const s = DB.series[id], v = slots - 1;
    s.totalOverride = v > 0 && v !== baseVolumes(s) ? v : null;
    touch(id); save(); updateTopStat();
    if (added) drawDetail(); else drawVolumes();
    ($('#vol-less') || $('#vol-more'))?.focus();
  });
  $('#range-form').addEventListener('submit', e => {
    e.preventDefault();
    const mode = e.submitter?.dataset.mode || 'add';
    const r = parseRange($('#range').value);
    if (!r) { toast('Scrivi i volumi così: 1-5, 8, 12'); $('#range').focus(); return; }
    const list = mode === 'add' ? [...set, ...r] : [...set].filter(x => !r.has(x));
    commit(list, mode === 'add' ? `${r.size} ${volWord(r.size)} ${r.size === 1 ? word[0] : word[1]}` : `${r.size} ${volWord(r.size)} ${r.size === 1 ? 'tolto' : 'tolti'}`);
  });
  $('#total').addEventListener('change', e => {
    const v = parseInt(e.target.value, 10);
    const before = medalOf(DB.series[id]);
    ensureInLib(cur);
    const s = DB.series[id];
    s.totalOverride = Number.isFinite(v) && v > 0 ? (v === baseVolumes(s) ? null : Math.min(v, 999)) : null;
    touch(id); save(); drawDetail();
    const after = medalOf(s);
    if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal(s, after);
  });
  $('#total-reset')?.addEventListener('click', () => { DB.series[id].totalOverride = null; touch(id); save(); drawDetail(); });
  $('#all')?.addEventListener('click', () => commit(Array.from({ length: slots }, (_, k) => k + 1), reading ? `Tutti i ${slots} volumi letti` : `Tutti i ${slots} volumi segnati`));
  $('#none')?.addEventListener('click', () => {
    const prev = [...set];
    setVols(id, field, []); drawVolumes();
    toast(reading ? 'Letture tolte' : 'Volumi tolti', { label: 'Annulla', run: () => { setVols(id, field, prev); if (detail?.id === id) drawVolumes(); } });
  });

  if (focusN) panel.querySelector(`.vt[data-n="${focusN}"]`)?.focus();
}

/* ============================================================
   SISTEMA (impostazioni)
   ============================================================ */
function renderSettings() {
  const st = DB.settings;
  const custom = !PRESETS.some(p => p.hex.toLowerCase() === st.accent.toLowerCase());
  view.innerHTML = `
    <section class="sys">
      <div class="sys-head">
        <h1 class="h-title">Sistema</h1>
        <p class="sub">Colori, trasparenza e dati dell'archivio. Le modifiche si applicano subito.</p>
      </div>
      ${NSFW ? nsfwCardHTML() : ''}


      <div class="sys-card glass">
        <h2>Colore di sistema</h2>
        <div class="preview-shelf" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map(i => `<span class="spine${i === 4 || i === 6 ? ' ghost' : ''}" style="--c:var(--accent);--h:${86 + (i % 3) * 10}px;--w:24px"><i class="sp-n">${i}</i></span>`).join('')}</div>
        <div class="swatches">
          ${PRESETS.map(p => `<button class="sw" type="button" data-hex="${p.hex}" style="--sw:${p.hex}" aria-pressed="${p.hex.toLowerCase() === st.accent.toLowerCase()}"><i></i>${p.name}</button>`).join('')}
        </div>
        <div class="custom-color">
          <input type="color" id="pick" value="${esc(st.accent)}" aria-label="Scegli un colore personalizzato">
          <input class="field" id="hex" value="${esc(st.accent)}" maxlength="7" aria-label="Codice esadecimale del colore" spellcheck="false">
          <span class="sub" style="margin:0">${custom ? 'Colore personalizzato' : 'Oppure scegline uno tuo'}</span>
        </div>
      </div>

      <div class="sys-card glass">
        <h2>Vetro</h2>
        <div class="slider">
          <label for="s-glass">Opacità dei pannelli</label><output id="o-glass" class="mono"></output>
          <input type="range" id="s-glass" min="0.1" max="0.95" step="0.05" value="${st.glass}">
        </div>
        <div class="slider">
          <label for="s-blur">Sfocatura</label><output id="o-blur" class="mono"></output>
          <input type="range" id="s-blur" min="0" max="40" step="1" value="${st.blur}">
        </div>
      </div>

      <div class="sys-card glass">
        <h2>Atmosfera</h2>
        <div class="slider">
          <label for="s-depth">Biblioteca sullo sfondo</label><output id="o-depth" class="mono"></output>
          <input type="range" id="s-depth" min="0" max="1" step="0.05" value="${st.depth}">
        </div>
        <label class="switch"><span>Copertina in vetrina<small>La prima copertina di ogni serie sta di fronte sullo scaffale</small></span><input type="checkbox" id="s-face" ${st.faceOut ? 'checked' : ''}></label>
        <label class="switch"><span>Illustrazione sui dorsi<small>I dorsi in fila ricompongono la copertina. I volumi mancanti restano vuoti</small></span><input type="checkbox" id="s-art" ${st.spineArt ? 'checked' : ''}></label>
        <label class="switch"><span>Linee di scansione<small>Una trama leggera da monitor su tutta l'app</small></span><input type="checkbox" id="s-scan" ${st.scan ? 'checked' : ''}></label>
        <label class="switch"><span>Sequenza d'avvio<small>Il messaggio di sistema quando apri l'app</small></span><input type="checkbox" id="s-boot" ${st.boot ? 'checked' : ''}></label>
      </div>

      <div class="sys-card glass">
        <h2>Titoli</h2>
        <p>Quale titolo mostrare per primo, quando AniList li ha entrambi.</p>
        <div class="seg" role="group" aria-label="Lingua dei titoli">
          <button type="button" data-titles="english" aria-pressed="${st.titles === 'english'}">Inglese</button>
          <button type="button" data-titles="romaji" aria-pressed="${st.titles === 'romaji'}">Originale (romaji)</button>
        </div>
      </div>

      <div class="sys-card glass">
        <h2>Backup</h2>
        <p>Un file con tutta la libreria, da tenere da parte o da importare su un altro dispositivo.</p>
        <div class="row">
          <button class="btn primary" type="button" id="export">Esporta backup</button>
          <label class="btn" for="import-file">Importa backup</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
          <button class="btn danger" type="button" id="wipe">Svuota libreria</button>
        </div>
        <p class="hint">Dati delle serie e trame da AniList.co, in inglese.</p>
      </div>

      <div class="sys-card glass">
        <h2>Novità</h2>
        <p>Stai usando Cardinal ${NEWS[0].v}, del ${newsDate(NEWS[0].date)}. Gli aggiornamenti arrivano da soli: quando ce n'è uno, Cardinal ti chiede di riavviarla.</p>
        <div class="row">
          <a class="btn primary" href="#/novita">Leggi le novità</a>
          <button class="btn" type="button" id="upd-check">Cerca aggiornamenti</button>
        </div>
      </div>
    </section>`;

  const setOut = () => {
    const pct = (el) => ((el.value - el.min) / (el.max - el.min)) * 100 + '%';
    [['glass', v => Math.round(v * 100) + '%'], ['blur', v => v + 'px'], ['depth', v => Math.round(v * 100) + '%']].forEach(([k, f]) => {
      const el = $('#s-' + k); el.style.setProperty('--p', pct(el)); $('#o-' + k).textContent = f(+el.value);
    });
  };
  setOut();
  const commitSetting = (k, v, redraw) => { DB.settings[k] = v; settingsTouched(); save(); applySettings(); if (redraw) renderSettings(); else setOut(); };

  $$('.sw').forEach(b => b.addEventListener('click', () => commitSetting('accent', b.dataset.hex, true)));
  $('#pick').addEventListener('input', e => { $('#hex').value = e.target.value.toUpperCase(); DB.settings.accent = e.target.value; applySettings(); });
  $('#pick').addEventListener('change', e => commitSetting('accent', e.target.value, true));
  $('#hex').addEventListener('change', e => {
    let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v;
    if (/^#[0-9a-f]{6}$/i.test(v)) commitSetting('accent', v, true);
    else { toast('Usa un colore esadecimale come #9D8CFF'); e.target.value = DB.settings.accent; }
  });
  ['glass', 'blur', 'depth'].forEach(k => $('#s-' + k).addEventListener('input', e => commitSetting(k, +e.target.value)));
  $('#s-face').addEventListener('change', e => commitSetting('faceOut', e.target.checked));
  bindNsfwCard();
  $('#s-art').addEventListener('change', e => commitSetting('spineArt', e.target.checked));
  $('#s-scan').addEventListener('change', e => commitSetting('scan', e.target.checked));
  $('#s-boot').addEventListener('change', e => commitSetting('boot', e.target.checked));
  $('#upd-check').addEventListener('click', e => {
    const b = e.currentTarget; b.disabled = true;
    checkUpdate(true).then(r => {
      b.disabled = false;
      toast(r === null ? 'Non riesco a controllare: sei offline?' : r ? "C'è un aggiornamento: lo sto scaricando" : "Hai già l'ultima versione");
    });
  });
  $$('[data-titles]').forEach(b => b.addEventListener('click', () => commitSetting('titles', b.dataset.titles, true)));

  $('#export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ app: 'cardinal', version: 1, exportedAt: new Date().toISOString(), ...DB }, null, 2)], { type: 'application/json' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `cardinal-backup-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Backup esportato');
  });
  $('#import-file').addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d || typeof d.series !== 'object') throw new Error();
      const n = Object.keys(d.series).length;
      if (!confirm(`Il backup contiene ${n} serie. Sostituire la libreria attuale?`)) return;
      const now = Date.now();
      for (const id of Object.keys(DB.series)) if (!d.series[id]) DB.deleted[id] = now;
      DB.series = d.series;
      for (const id of Object.keys(DB.series)) touch(id);
      DB.settings = { ...DEFAULTS, ...d.settings }; settingsTouched();
      if (d.lists && typeof d.lists === 'object') for (const l of Object.values(d.lists)) if (l?.id && Array.isArray(l.items)) { DB.lists[l.id] = l; touchList(l.id); }
      save(); applySettings(); updateTopStat(); renderSettings();
      toast(`Backup importato: ${n} serie`);
    } catch { toast('Questo file non è un backup di Cardinal.'); }
    e.target.value = '';
  });
  $('#wipe').addEventListener('click', () => {
    const n = Object.keys(DB.series).length;
    if (!n) { toast('La libreria è già vuota'); return; }
    if (!confirm(`Svuotare la libreria? Togli ${n} serie e tutti i volumi segnati.`)) return;
    const backup = { ...DB.series };
    for (const id of Object.keys(backup)) bury(id);
    save(); updateTopStat();
    toast('Libreria svuotata', { label: 'Annulla', run: () => { DB.series = backup; for (const id of Object.keys(backup)) touch(id); save(); updateTopStat(); } });
  });
}

/* ---------------- Account: tasto in testata e pagina di accesso ---------------- */
function savedText(st) {
  if (st.status === 'syncing') return '<span class="cur">salvo la libreria online</span>';
  if (st.status === 'offline') return 'Sei offline: salvo online appena torna la rete.';
  if (st.status === 'error') return esc(st.error);
  if (st.lastSync) return `Libreria salvata online alle ${new Date(st.lastSync).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
  return '<span class="cur">salvo la libreria online</span>';
}

/* ---------------- Indicatore offline in testata ---------------- */
// Modifiche fatte dopo l'ultimo salvataggio online riuscito
function pendingCount() {
  const since = DB.syncedAt || 0;
  let n = Object.values(DB.series).filter(s => (s.updatedAt || s.addedAt || 0) > since).length;
  n += Object.entries(DB.deleted).filter(([id, ts]) => !DB.series[id] && ts > since).length;
  if ((DB.settingsAt || 0) > since) n++;
  n += Object.values(DB.lists).filter(l => (l.updatedAt || 0) > since).length;
  n += Object.entries(DB.listsDeleted).filter(([id, ts]) => !DB.lists[id] && ts > since).length;
  return n;
}

let netWasOff = false, netPendingAtLoss = 0;
function drawNet() {
  const el = $('#net'); if (!el) return;
  const st = Sync?.state.status;
  const off = signedIn() && (!navigator.onLine || st === 'offline');
  const n = signedIn() ? pendingCount() : 0;
  if (off) {
    if (!netWasOff) { netWasOff = true; }
    netPendingAtLoss = n;
    el.hidden = false; el.classList.remove('busy');
    el.innerHTML = `${ICON.offline}<b>Offline</b>${n ? `<small>${n}<span class="net-w"> da salvare</span></small>` : ''}`;
    el.title = n ? `Sei offline. ${n} ${n === 1 ? 'modifica verrà salvata' : 'modifiche verranno salvate'} online appena torna la rete.` : 'Sei offline. Puoi continuare a usare la libreria.';
    return;
  }
  if (netWasOff && st === 'syncing') {
    el.hidden = false; el.classList.add('busy');
    el.innerHTML = `${ICON.offline}<b class="cur">Salvo le modifiche</b>`;
    el.title = 'Di nuovo online: salvo le modifiche fatte offline.';
    return;
  }
  if (netWasOff && st !== 'syncing') {
    netWasOff = false;
    if (st === 'idle' && netPendingAtLoss) toast('Di nuovo online: modifiche salvate');
    netPendingAtLoss = 0;
  }
  el.hidden = true;
}
addEventListener('online', drawNet);
addEventListener('offline', drawNet);

function drawAccountButton() {
  const el = $('#acct'); if (!el) return;
  el.hidden = !signedIn();
  if (signedIn()) {
    const p = profileOf();
    el.className = 'acct on';
    el.innerHTML = p.avatar ? `<img src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer">` : `<span aria-hidden="true">${esc((p.name[0] || '?').toUpperCase())}</span>`;
    el.setAttribute('aria-label', `Il tuo profilo: ${p.name}`);
    el.title = p.tag ? `${p.name}#${p.tag}` : p.name;
    el.dataset.state = Sync.state.status;
  } else {
    el.className = 'acct btn';
    el.innerHTML = `${ICON.user}<span>Accedi</span>`;
    el.setAttribute('aria-label', 'Accedi o crea un account');
    el.title = '';
    delete el.dataset.state;
  }
}

function loginFrame(log, inner) {
  return `<section class="login">
    <div class="gate-box">
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <div class="gate-brand">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></div>
      <pre class="boot-log mono gate-log" aria-hidden="true">${log}</pre>
      ${inner}
    </div>
    ${gateFoot()}
  </section>`;
}
const gateFoot = () => `<p class="gate-foot"><a href="#/benvenuto">Cos'è Cardinal</a><a href="privacy.html">Privacy e condizioni</a></p>`;

/* ---------------- Benvenuto (#/benvenuto) ----------------
   La prima pagina di chi apre il link senza account: cosa fa Cardinal, con uno scaffale d'esempio
   disegnato con gli stessi dorsi della libreria. Non ha bisogno di Supabase: si vede subito. */
const DEMO = [
  { id: -1, titleRomaji: 'Chainsaw Man', apiVolumes: 11, owned: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], read: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], color: '#E4572E' },
  { id: -2, titleRomaji: 'Vinland Saga', apiVolumes: 14, owned: [1, 2, 3, 5, 8, 9, 12], read: [1, 2, 3], color: '#6FA3C9' },
  { id: -3, titleRomaji: 'Frieren', apiVolumes: 13, owned: [1, 2, 3, 4, 5, 6], read: [1, 2, 3, 4], color: '#8FD3B6' },
];
function renderWelcome() {
  const runs = DEMO.map((s, k) => {
    const t = totalOf(s), m = medalOf(s);
    return `<div class="run" style="${runStyle(s, k)}">
      <span class="spines">${spinesHTML({ ...s, cover: null })}</span>
      <span class="tag"><span class="tag-t">${esc(titleOf(s))}</span>${m ? medalHTML(m, 'mini') : ''}<span class="tag-n mono">${s.owned.length}/${t}</span></span>
    </div>`;
  }).join('');
  const ghosts = [1, 2, 3, 4].map(i => `<span class="spine${i === 3 ? ' ghost' : ''}" style="--c:var(--accent);--h:${30 + i * 4}px;--w:9px"></span>`).join('');
  view.innerHTML = `
    <section class="welcome">
      <header class="wl-top">
        <a class="gate-brand" href="#/benvenuto">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></a>
        <a class="btn wl-in" href="#/accesso">Accedi</a>
      </header>
      <div class="wl-hero">
        <div class="wl-copy">
          <pre class="boot-log mono gate-log" aria-hidden="true"><span>system call</span>\n<span class="hi cur">apri la biblioteca</span></pre>
          <h1 class="wl-title">I tuoi manga, volume per volume.</h1>
          <p class="wl-lead">Segna i volumi che hai davvero, anche sparsi: l'1, il 2, l'8 e il 12. Cardinal li mette in fila sugli scaffali e ti fa vedere a colpo d'occhio cosa manca.</p>
          <div class="row wl-cta">
            <a class="btn primary" href="#/accesso/nuovo">Crea un account</a>
            <a class="btn" href="#/accesso">Ho già un account</a>
          </div>
        </div>
        <div class="wl-demo glass" role="img" aria-label="Esempio di libreria: Chainsaw Man completo con la medaglia di platino, Vinland Saga con sette volumi su quattordici, Frieren con sei volumi su tredici">
          <div class="shelves wl-shelves">${runs}</div>
        </div>
      </div>
      <ul class="wl-feats">
        <li class="glass"><span class="wl-ico wl-ghosts" aria-hidden="true">${ghosts}</span>
          <h2>Anche i volumi sparsi</h2><p>Tocchi i numeri che hai. Quelli che mancano restano dorsi vuoti sulla mensola, così sai cosa cercare in fumetteria.</p></li>
        <li class="glass"><span class="wl-ico mono" aria-hidden="true">IT</span>
          <h2>Pensato per l'edizione italiana</h2><p>Conta i volumi usciti in Italia e mostra la copertina di ogni volume, con le variant quando ci sono.</p></li>
        <li class="glass"><span class="wl-ico wl-medals" aria-hidden="true">${medalHTML('au')}${medalHTML('pt')}</span>
          <h2>Oro e platino</h2><p>La medaglia d'oro quando hai tutta la serie, il platino quando l'hai anche letta tutta. E ${ACHIEVEMENTS.length} obiettivi da sbloccare.</p></li>
        <li class="glass"><span class="wl-ico" aria-hidden="true">${ICON.device}</span>
          <h2>Sul telefono e sul computer</h2><p>Si installa sulla schermata Home come un'app e funziona anche offline. Su ogni dispositivo ritrovi la stessa libreria.</p></li>
      </ul>
      <div class="wl-end">
        <p>Gratis e senza pubblicità. Ti serve solo un'email o un account Google.</p>
        <a class="btn primary" href="#/accesso/nuovo">Crea un account</a>
      </div>
      <footer class="wl-foot">
        <p>Dati delle serie da AniList, Wikipedia e MangaDex. Cardinal non è collegato a nessun editore.</p>
        <a href="privacy.html">Privacy e condizioni</a>
      </footer>
    </section>`;
  const box = $('.wl-shelves', view);
  if (MOTION) { box.classList.add('enter'); setTimeout(() => box.classList.remove('enter'), 1700); }
}

function renderAuth() {
  if (!Sync || !Sync.ready()) {
    const err = Sync?.state.error;
    view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi ${err ? '' : 'cur'}">identificazione</span>`, `
      <h1 class="gate-title" id="login-title">Accedi</h1>
      <p class="gate-lead">${err ? esc(err) : Sync && !Sync.configured ? 'Manca il collegamento a Supabase in config.js.' : !Sync && syncFailed ? 'Non riesco a raggiungere il servizio degli account. Controlla la connessione e riprova.' : 'Collego il servizio degli account…'}</p>
      ${err || (!Sync && syncFailed) ? '<div class="row"><button class="btn primary" type="button" onclick="location.reload()">Riprova</button></div>' : ''}`);
    return;
  }
  if (signedIn()) { go('#/profilo'); return; }
  renderLogin();
}

function renderLogin() {
  if ($('#login-form')) return; // non cancellare quello che si sta scrivendo
  let mode = location.hash.startsWith('#/accesso/nuovo') ? 'up' : 'in'; // dal benvenuto, Crea un account
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">identificazione</span>`, `
    <h1 class="gate-title" id="login-title">Accedi</h1>
    <p class="gate-lead">Entra per vedere la tua libreria virtuale.</p>
    <div class="seg gate-seg" role="group" aria-label="Accedi o crea un account">
      <button type="button" data-gmode="in" aria-pressed="true">Ho già un account</button>
      <button type="button" data-gmode="up" aria-pressed="false">Crea account</button>
    </div>
    <form class="auth gate-form" id="login-form" aria-labelledby="login-title">
      <label>Email<input class="field" id="login-email" type="email" autocomplete="email" inputmode="email" required></label>
      <label>Password<input class="field" id="login-pass" type="password" autocomplete="current-password" minlength="6" required>
        <small class="gate-pw-hint" hidden>Almeno 6 caratteri.</small></label>
      <button class="btn ghost gate-forgot" type="button" id="login-forgot">Password dimenticata?</button>
      <label class="pw2" hidden>Conferma password<input class="field" id="login-pass2" type="password" autocomplete="new-password" minlength="6" disabled></label>
      <button class="btn primary gate-go" type="submit" id="login-go">Accedi</button>
      <p class="status mono" id="login-msg" role="status"></p>
    </form>
    <p class="gate-or" aria-hidden="true"><span>oppure</span></p>
    <button class="btn gate-google" type="button" id="login-google">${ICON.google}<span>Continua con Google</span></button>
    <p class="gate-terms">Creando un account, anche con Google, accetti le <a href="privacy.html#condizioni">condizioni d'uso</a> e l'<a href="privacy.html">informativa sulla privacy</a>.</p>
`);

  const setMode = m => {
    mode = m;
    $$('[data-gmode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.gmode === m)));
    $('#login-title').textContent = m === 'in' ? 'Accedi' : 'Crea un account';
    $('#login-go').textContent = m === 'in' ? 'Accedi' : 'Crea account';
    $('#login-pass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    $('.gate-pw-hint').hidden = m === 'in';
    $('#login-forgot').hidden = m === 'up';
    // la conferma serve solo creando l'account; disabilitata, il browser non la chiede per l'accesso
    const pw2 = $('.pw2');
    if (m === 'in' && !pw2.hidden && MOTION) pw2.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140 }).onfinish = () => { if (mode === 'in') pw2.hidden = true; };
    else pw2.hidden = m === 'in';
    $('#login-pass2').disabled = m === 'in';
    $('#login-pass2').required = m === 'up';
    const msg = $('#login-msg'); msg.textContent = ''; msg.classList.remove('err');
  };
  $$('[data-gmode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.gmode)));
  if (mode === 'up') setMode('up');
  $('#login-forgot').addEventListener('click', () => renderForgot($('#login-email').value.trim()));
  // con Google accedere e creare l'account sono la stessa cosa: se l'account non c'è, Supabase lo crea
  $('#login-google').addEventListener('click', async () => {
    const msg = $('#login-msg'), btns = $$('.login button');
    btns.forEach(b => (b.disabled = true));
    msg.classList.remove('err'); msg.innerHTML = '<span class="cur">apro Google</span>';
    try { await Sync.signInWithGoogle(); }
    catch (err) { msg.classList.add('err'); msg.textContent = err.message; btns.forEach(b => (b.disabled = false)); }
  });
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#login-email').value.trim();
    if (mode === 'up' && $('#login-pass').value !== $('#login-pass2').value) {
      const msg = $('#login-msg');
      msg.classList.add('err'); msg.textContent = 'Le due password non coincidono. Riscrivile uguali.';
      $('#login-pass2').focus();
      return;
    }
    const done = await authSubmit(mode, email, $('#login-pass').value, $('#login-msg'), $$('.login button'));
    if (done) { go('#/'); return; }
    const err = $('#login-msg').classList.contains('err');
    if (mode === 'up' && !err) renderWaiting(email, $('#login-pass').value);
    else if (err && $('#login-msg').textContent.includes("conferma l'email")) renderWaiting(email, $('#login-pass').value);
  });
  if (loginNotice) { const m = $('#login-msg'); m.textContent = loginNotice; loginNotice = null; }
  setTimeout(() => $('#login-email')?.focus(), 60);
}

/* ---------------- Conferma dell'email ---------------- */
let loginNotice = null;      // messaggio da mostrare all'apertura della pagina di accesso
let confirmWelcome = false;  // l'accesso arriva dalla pagina di attesa: mostra la conferma prima di entrare
let waitTimer = null;

// Dopo "Crea account": aspetta la conferma e prova ad accedere da solo (ogni 12 s e quando torni sull'app).
// La password resta solo in questa funzione, in memoria.
function renderWaiting(email, pass) {
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">in attesa della conferma</span>`, `
    <h1 class="gate-title">Controlla la tua email</h1>
    <p class="gate-lead">Ti abbiamo mandato un link a <b>${esc(email)}</b>. Aprilo per attivare l'account: appena lo fai, da qui entri in automatico.</p>
    <p class="status mono" id="wait-msg" role="status"><span class="cur">in attesa della conferma</span></p>
    <div class="row">
      <button class="btn" type="button" id="wait-resend">Invia di nuovo la mail</button>
      <button class="btn ghost" type="button" id="wait-back">Torna all'accesso</button>
    </div>
    <p class="hint">Non la trovi? Guarda anche nella cartella spam.</p>`);
  clearInterval(waitTimer);
  const stop = () => { clearInterval(waitTimer); document.removeEventListener('visibilitychange', onVis); };
  let trying = false;
  const tryIn = async () => {
    if (!$('#wait-msg')) { stop(); return; }
    if (trying || !navigator.onLine) return;
    trying = true;
    try { confirmWelcome = true; await Sync.signIn(email, pass); stop(); }
    catch (e) { confirmWelcome = false; if (!e.message.includes("conferma l'email") && $('#wait-msg')) $('#wait-msg').textContent = e.message; }
    trying = false;
  };
  const onVis = () => { if (document.visibilityState === 'visible') tryIn(); };
  waitTimer = setInterval(tryIn, 12000);
  document.addEventListener('visibilitychange', onVis);
  setTimeout(stop, 30 * 60 * 1000);
  $('#wait-resend').addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true;
    const m = $('#wait-msg'); m.classList.remove('err');
    try { await Sync.resendConfirm(email); m.textContent = `Mail inviata di nuovo a ${email}.`; }
    catch (err) { m.classList.add('err'); m.textContent = err.message; }
    setTimeout(() => { b.disabled = false; }, 30000);
  });
  $('#wait-back').addEventListener('click', () => { stop(); view.innerHTML = ''; renderLogin(); });
}

/* ---------------- Password dimenticata ---------------- */
const backToLogin = () => { view.innerHTML = ''; renderLogin(); };

function renderForgot(email = '') {
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">recupero accesso</span>`, `
    <h1 class="gate-title" id="forgot-title">Password dimenticata</h1>
    <p class="gate-lead">Scrivi l'email del tuo account: ti mandiamo un link per sceglierne una nuova.</p>
    <form class="auth gate-form" id="forgot-form" aria-labelledby="forgot-title">
      <label>Email<input class="field" id="forgot-email" type="email" autocomplete="email" inputmode="email" required value="${esc(email)}"></label>
      <button class="btn primary gate-go" type="submit" id="forgot-go">Invia il link</button>
      <p class="status mono" id="forgot-msg" role="status"></p>
    </form>
    <div class="row"><button class="btn ghost" type="button" id="forgot-back">Torna all'accesso</button></div>
    <p class="hint">Entri con Google? Non ti serve: usa "Continua con Google".</p>`);
  $('#forgot-back').addEventListener('click', backToLogin);
  $('#forgot-form').addEventListener('submit', async e => {
    e.preventDefault();
    const to = $('#forgot-email').value.trim(), msg = $('#forgot-msg'), btn = $('#forgot-go');
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">invio la mail</span>';
    try { await Sync.sendReset(to); renderResetSent(to); }
    catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  });
  setTimeout(() => $('#forgot-email')?.focus(), 60);
}

function renderResetSent(email) {
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>recupero accesso</span>\n<span class="ok">link inviato</span>`, `
    <h1 class="gate-title">Controlla la tua email</h1>
    <p class="gate-lead">Se <b>${esc(email)}</b> ha un account Cardinal, ti è arrivato un link. Aprilo per scegliere la nuova password: poi entri da solo.</p>
    <p class="status mono" id="sent-msg" role="status"></p>
    <div class="row">
      <button class="btn" type="button" id="sent-again" disabled>Invia di nuovo</button>
      <button class="btn ghost" type="button" id="sent-back">Torna all'accesso</button>
    </div>
    <p class="hint">Non la trovi? Guarda anche nella cartella spam. Il link vale un'ora.</p>`);
  const again = $('#sent-again');
  setTimeout(() => { if ($('#sent-again')) again.disabled = false; }, 60000); // Supabase: una mail al minuto per indirizzo
  again.addEventListener('click', async () => {
    again.disabled = true;
    const m = $('#sent-msg'); m.classList.remove('err');
    try { await Sync.sendReset(email); m.textContent = `Mail inviata di nuovo a ${email}.`; }
    catch (err) { m.classList.add('err'); m.textContent = err.message; }
    setTimeout(() => { if ($('#sent-again')) again.disabled = false; }, 60000);
  });
  $('#sent-back').addEventListener('click', backToLogin);
}

// Arrivo dal link della mail: sessione temporanea, si sceglie la password e si entra
function renderNewPassword(a) {
  document.body.classList.add('auth-page');
  if (a.error || !signedIn()) {
    const used = !a.error || /expired|invalid|otp/i.test(`${a.error.code} ${a.error.text}`);
    view.innerHTML = loginFrame(`<span>system call</span>\n<span>recupero accesso</span>\n<span class="bad">link non valido</span>`, `
      <h1 class="gate-title">Link non valido</h1>
      <p class="gate-lead">${used ? 'Il link per la nuova password è scaduto o è già stato usato.' : 'Il link per la nuova password non funziona.'} Chiedine uno nuovo: arriva in un attimo.</p>
      <div class="row">
        <button class="btn primary" type="button" id="np-again">Chiedi un nuovo link</button>
        <button class="btn ghost" type="button" id="np-back">Torna all'accesso</button>
      </div>`);
    $('#np-again').addEventListener('click', () => renderForgot());
    $('#np-back').addEventListener('click', backToLogin);
    return;
  }
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>recupero accesso</span>\n<span class="hi cur">nuova password</span>`, `
    <h1 class="gate-title" id="np-title">Nuova password</h1>
    <p class="gate-lead">Scegli la nuova password per <b>${esc(Sync.state.email || '')}</b>.</p>
    <form class="auth gate-form" id="np-form" aria-labelledby="np-title">
      <label>Nuova password<input class="field" id="np-pass" type="password" autocomplete="new-password" minlength="6" required>
        <small class="gate-pw-hint">Almeno 6 caratteri.</small></label>
      <label>Conferma password<input class="field" id="np-pass2" type="password" autocomplete="new-password" minlength="6" required></label>
      <button class="btn primary gate-go" type="submit" id="np-go">Salva ed entra</button>
      <p class="status mono" id="np-msg" role="status"></p>
    </form>`);
  $('#np-form').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('#np-pass').value, msg = $('#np-msg'), btn = $('#np-go');
    msg.classList.add('err');
    if (pw !== $('#np-pass2').value) { msg.textContent = 'Le due password non coincidono. Riscrivile uguali.'; $('#np-pass2').focus(); return; }
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">salvo la password</span>';
    try { await Sync.setPassword(pw); go('#/'); toast('Password aggiornata: bentornato'); }
    catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  });
  setTimeout(() => $('#np-pass')?.focus(), 60);
}

// "Email confermata": spunta, tre secondi, poi l'accesso automatico
function renderArrival(a) {
  document.body.classList.add('auth-page');
  if (a.kind === 'error') {
    const used = /expired|invalid|otp/i.test(`${a.code} ${a.text}`);
    view.innerHTML = loginFrame(`<span>system call</span>\n<span>verifica email</span>\n<span class="bad">link non valido</span>`, `
      <h1 class="gate-title">Link non valido</h1>
      <p class="gate-lead">${used ? 'Il link di conferma è scaduto o è già stato usato.' : 'Il link di conferma non funziona.'} Se hai già confermato l'email, accedi normalmente. Altrimenti accedi con email e password: ti proporrò di mandarti una nuova mail.</p>
      <div class="row"><button class="btn primary" type="button" id="arr-go">Vai all'accesso</button></div>`);
    $('#arr-go').addEventListener('click', () => go('#/accesso'));
    return;
  }
  // Il conto alla rovescia è una mensola di 5 dorsi fantasma: ne arriva uno al secondo, a fila completa si entra.
  const SECS = 5;
  const email = signedIn() ? Sync.state.email : null;
  const where = () => (signedIn() ? 'Entri nella tua libreria' : "Ti porto all'accesso");
  const left = n => `${where()} tra ${n} ${n === 1 ? 'secondo' : 'secondi'}`;
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>verifica email</span>\n<span class="ok">identità confermata</span>`, `
    <div class="ok-mark" aria-hidden="true">${ICON.check}</div>
    <h1 class="gate-title">Email confermata</h1>
    <p class="gate-lead">${email ? `L'account <b>${esc(email)}</b> è attivo.` : 'Il tuo account è attivo.'} Lo scaffale è pronto per i tuoi manga.</p>
    <div class="cd-shelf" aria-hidden="true">${Array.from({ length: SECS }, (_, i) => `<span class="cd-spine" style="--i:${i}"><i class="mono">${i + 1}</i></span>`).join('')}</div>
    <p class="hint mono cd-text" id="cd-text" role="status">${left(SECS)}</p>
    <div class="row"><button class="btn ghost" type="button" id="arr-go">Entra subito</button></div>`);
  let n = 0, gone = false;
  const next = () => {
    if (gone) return;
    gone = true; clearInterval(t);
    if (signedIn()) autoLogin();
    else { loginNotice = "Email confermata. Accedi con la tua password."; go('#/accesso'); }
  };
  const t = setInterval(() => {
    const el = $('#cd-text');
    if (!el) return clearInterval(t);
    $$('.cd-spine')[n]?.classList.add('in');
    n++;
    if (n >= SECS) { clearInterval(t); el.textContent = `${where()}…`; setTimeout(next, MOTION ? 450 : 0); }
    else el.textContent = left(SECS - n);
  }, 1000);
  $('#arr-go').addEventListener('click', next);
}

// La schermata di accesso si compila da sola e fa entrare (la sessione arriva dal link o dalla pagina di attesa)
function autoLogin() {
  const email = Sync.state.email || '';
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">accesso automatico</span>`, `
    <h1 class="gate-title">Accedi</h1>
    <div class="auth gate-form" aria-busy="true">
      <label>Email<input class="field" id="auto-email" readonly tabindex="-1"></label>
      <button class="btn primary gate-go" type="button" disabled><span class="cur">Accesso in corso</span></button>
    </div>`);
  const input = $('#auto-email');
  let i = 0;
  const type = () => {
    if (!$('#auto-email')) return;
    input.value = email.slice(0, ++i);
    if (i < email.length) setTimeout(type, MOTION ? 28 : 0);
    else setTimeout(() => { go('#/'); toast('Benvenuto in Cardinal'); }, 900);
  };
  if (MOTION) setTimeout(type, 250); else { input.value = email; setTimeout(() => { go('#/'); toast('Benvenuto in Cardinal'); }, 400); }
}

function onSyncState() {
  drawNet();
  const uid = Sync.state.uid || null;
  if (uid !== UID) {
    switchUser(uid);
    drawAccountButton();
    if (started && uid && confirmWelcome) { confirmWelcome = false; renderArrival({ kind: 'confirmed' }); }
    else if (started) go(uid ? '#/' : '#/accesso'); // uscita o sessione scaduta: subito alla pagina di accesso
    if (uid) setTimeout(() => { const f = checkAchievements(); if (f.length) { persist(); Sync.schedule(); announce(f); } }, 1500);
    return;
  }
  drawAccountButton();
  const s = $('#acct-status');
  if (signedIn() && s) {
    s.innerHTML = savedText(Sync.state);
    s.classList.toggle('err', Sync.state.status === 'error');
    const b = $('#sync-now'); if (b) b.disabled = Sync.state.status === 'syncing';
    return;
  }
  // da dentro, #/accesso esiste solo durante la conferma dell'email: non va ridisegnato.
  // Neanche da fuori va coperta la pagina d'arrivo dal link della mail (conferma o link non valido): ha il tasto #arr-go.
  if (location.hash.startsWith('#/accesso') && !signedIn() && !$('#arr-go, #np-again, #forgot-form, #sent-back')) renderAuth(); // pagine di conferma e recupero: non vanno coperte
}

// Accesso o creazione account. Ritorna true se l'utente è dentro.
async function authSubmit(mode, email, pass, msg, buttons) {
  const busy = on => buttons.forEach(b => (b.disabled = on));
  busy(true);
  msg.classList.remove('err'); msg.innerHTML = '<span class="cur">attendo Supabase</span>';
  try {
    if (mode === 'up' && await Sync.signUp(email, pass)) { busy(false); return false; }
    if (mode === 'in') await Sync.signIn(email, pass);
    toast('Accesso fatto');
    return true;
  } catch (err) {
    msg.classList.add('err'); msg.textContent = err.message;
    busy(false);
    return false;
  }
}

function onRemoteChange() {
  applySettings(); updateTopStat(); drawAccountButton();
  const fresh = checkAchievements();
  if (fresh.length) { persist(); Sync?.schedule(); announce(fresh); }
  const h = location.hash;
  if (h.startsWith('#/accesso')) return; // conferma dell'email in corso: la pagina resta com'è
  if (h.startsWith('#/profilo')) { if (!profileEditing) renderProfile(); }
  else if (h.startsWith('#/manga/') && detail) drawDetail();
  else if (h.startsWith('#/sistema')) renderSettings();
  else if (h.startsWith('#/novita')) return;
  else if (h.startsWith('#/liste')) { if (!listEditing()) renderLists(h.split('/')[2]); }
  else if (h.startsWith('#/s/')) return; // link pubblico: mostra la copia online, non la libreria
  else if (!h.startsWith('#/cerca')) renderLibrary();
}

/* ============================================================
   LISTE (#/liste): volumi mancanti e liste con nome
   ============================================================
   "Volumi mancanti" si calcola dalla libreria (solo le serie con il totale noto).
   Le liste con nome (DB.lists) le crea l'utente: ogni voce è una serie, tutta o solo alcuni volumi, con titolo
   e copertina copiati dentro, così si vede anche una serie che non è in libreria. Si salvano online come le
   serie (tabella user_lists, vince la modifica più recente): ogni modifica passa da touchList(id), poi save(). */
const listId = () => { const b = new Uint8Array(8); crypto.getRandomValues(b); return [...b].map(x => x.toString(36).padStart(2, '0')).join(''); };

// [1,2,3,5,7,8] → "1–3, 5, 7, 8"
function fmtRanges(arr) {
  const v = [...new Set(arr)].filter(n => n > 0).sort((a, b) => a - b), out = [];
  for (let i = 0; i < v.length; i++) {
    let j = i; while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    out.push(j > i + 1 ? `${v[i]}–${v[j]}` : j === i + 1 ? `${v[i]}, ${v[j]}` : `${v[i]}`);
    i = j;
  }
  return out.join(', ');
}
const volsLabel = v => `${v.length === 1 ? 'Volume' : 'Volumi'} ${fmtRanges(v)}`;
const missingOf = s => { const t = totalOf(s); if (!t) return null; const own = new Set(s.owned || []), out = []; for (let i = 1; i <= t; i++) if (!own.has(i)) out.push(i); return out; };
function missingData(list = libList()) {
  const rows = [], unknown = [];
  for (const s of list) { const m = missingOf(s); if (m == null) unknown.push(s); else if (m.length) rows.push({ s, vols: m }); }
  const byTitle = (a, b) => titleOf(a).localeCompare(titleOf(b), 'it');
  rows.sort((a, b) => byTitle(a.s, b.s)); unknown.sort(byTitle);
  return { rows, unknown, vols: rows.reduce((n, r) => n + r.vols.length, 0) };
}

const itemSnap = s => ({ ...(adultOf(s) ? { adult: true } : {}), id: Number(s.id), titleRomaji: s.titleRomaji || null, titleEnglish: s.titleEnglish || null, titleNative: s.titleNative || null, thumb: s.thumb || s.cover || null, color: s.color || null });
// se la serie è in libreria, titoli e copertina vengono da lì (più aggiornati della copia nella voce)
const itemSeries = it => ({ ...it, ...(DB.series[it.id] ? itemSnap(DB.series[it.id]) : {}) });
const itemsNow = l => l.items.filter(it => NSFW || !adultOf(itemSeries(it)));
const itemVols = it => (it.vols?.length ? volsLabel(it.vols) : 'Tutta la serie');
const listsWith = id => Object.values(DB.lists).filter(l => l.items.some(i => i.id === Number(id)));
const listsSorted = () => Object.values(DB.lists).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
function countText(l) {
  const items = itemsNow(l);
  if (!items.length) return 'Vuota';
  const v = items.reduce((n, i) => n + (i.vols?.length || 0), 0);
  return `${items.length} serie${v ? `, ${v} ${volWord(v)} scelti` : ''}`;
}
// un campo della pagina è in uso: la sincronizzazione non ridisegna sopra quello che stai scrivendo
const listEditing = () => !!document.activeElement?.matches?.('main#view input, dialog input');

/* testo da copiare o mandare (WhatsApp, note…) */
const listText = (title, rows) => [title, '', ...rows.map(r => `• ${r.t}: ${r.v}`)].join('\n');
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Lista copiata: incollala dove vuoi'); return; } catch {}
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  toast(ok ? 'Lista copiata: incollala dove vuoi' : 'Il browser non mi lascia copiare il testo.');
}
// Copia = la lista come testo; Invia = il link pubblico (send riceve il pulsante toccato)
const textTools = () => `<button class="btn" type="button" id="lst-copy">${ICON.copy}Copia</button><button class="btn" type="button" id="lst-send">${ICON.share}Invia</button>`;
function bindTextTools(textOf, send) {
  $('#lst-copy', view)?.addEventListener('click', () => copyText(textOf()));
  $('#lst-send', view)?.addEventListener('click', e => send(e.currentTarget));
}

function renderLists(b) {
  if (b === 'mancanti') renderMissing();
  else if (b) renderListPage(b);
  else renderListsHome();
}

const listBack = () => `<a class="btn ghost back" href="#/liste">${ICON.back}Liste</a>`;
const ghostIcon = () => [1, 2, 3, 4].map(i => `<span class="spine${i % 2 ? '' : ' ghost'}" style="--c:var(--accent);--h:${30 + i * 4}px;--w:9px"></span>`).join('');

function renderListsHome() {
  const md = missingData(), lists = listsSorted(), none = !libList().length;
  view.innerHTML = `
    <section class="lists">
      <div class="lst-intro">
        <h1 class="h-title">Liste</h1>
        <p class="sub">Quello che ti manca e le liste che crei tu, da tenere a portata di mano o da mandare a qualcuno.</p>
      </div>
      <a class="lst-card glass lst-auto" href="#/liste/mancanti">
        <span class="lst-ico" aria-hidden="true">${ghostIcon()}</span>
        <span class="lst-main"><b>Volumi mancanti</b><small>${md.vols ? `${md.vols} ${volWord(md.vols)} in ${md.rows.length} serie` : none ? 'La libreria è vuota' : 'Non ti manca niente'}</small></span>
        <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
      </a>
      ${none ? '' : `<button class="lst-card glass lst-share" type="button" id="lst-lib">
        <span class="lst-ico" aria-hidden="true">${ICON.link}</span>
        <span class="lst-main"><b>Condividi la libreria</b><small>${libShareText()}</small></span>
        <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
      </button>`}
      <div class="lst-sec">
        <h2 class="h-sec">Le tue liste</h2>
        <button class="btn" type="button" id="lst-new" aria-expanded="false" aria-controls="lst-form">${ICON.plus}Nuova lista</button>
      </div>
      <form class="lst-form glass" id="lst-form" hidden>
        <input class="field" id="lst-name" maxlength="60" autocomplete="off" placeholder="Es. Da comprare a Lucca" aria-label="Nome della nuova lista" required>
        <button class="btn primary" type="submit">Crea</button>
      </form>
      ${lists.length
        ? `<div class="lst-grid">${lists.map(listCardHTML).join('')}</div>`
        : `<p class="sub lst-none">Non hai ancora liste. Creane una qui, oppure apri una serie e tocca «Aggiungi a una lista».</p>`}
    </section>`;
  $('#lst-lib')?.addEventListener('click', e => openShareDialog('library', null, 'Tutta la libreria', e.currentTarget));
  $('#lst-new').addEventListener('click', e => {
    const f = $('#lst-form'), open = f.hidden;
    f.hidden = !open; e.currentTarget.setAttribute('aria-expanded', String(open));
    if (open) $('#lst-name').focus();
  });
  $('#lst-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#lst-name').value.trim(); if (!name) return;
    const id = createList(name); save();
    go(`#/liste/${id}`);
  });
}
function createList(name) {
  const id = listId(), now = Date.now();
  DB.lists[id] = { id, name: name.slice(0, 60), items: [], createdAt: now, updatedAt: now };
  touchList(id);
  return id;
}
function listCardHTML(l) {
  const thumbs = itemsNow(l).slice(0, 4).map(itemSeries)
    .map(s => s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy" decoding="async">` : `<i style="--c:${esc(s.color || 'var(--accent)')}"></i>`).join('');
  return `<a class="lst-card glass" href="#/liste/${esc(l.id)}">
    <span class="lst-thumbs" aria-hidden="true">${thumbs || ghostIcon()}</span>
    <span class="lst-main"><b>${esc(l.name)}</b><small>${countText(l)}</small></span>
    <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
  </a>`;
}
function itemRowHTML(s, volsText, n, extra = '') {
  const t = esc(titleOf(s));
  return `<li class="lst-item" style="--c:${esc(s.color || DB.settings.accent)}">
    <a class="lst-cv" href="#/manga/${s.id}" tabindex="-1" aria-hidden="true">${s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy" decoding="async">` : ''}</a>
    <div class="lst-txt"><a class="lst-t" href="#/manga/${s.id}">${t}</a><span class="lst-v">${esc(volsText)}</span></div>
    ${n != null ? `<span class="lst-n mono" aria-hidden="true">${n}</span>` : ''}${extra}
  </li>`;
}

function renderMissing() {
  const md = missingData(), title = 'Volumi mancanti';
  view.innerHTML = `
    ${listBack()}
    <section class="lists">
      <div class="lst-top">
        <div>
          <h1 class="h-title">${title}</h1>
          <p class="sub">${md.vols ? `${md.vols} ${volWord(md.vols)} in ${md.rows.length} serie. Si aggiorna da sola quando segni i volumi che hai.` : 'Non ti manca nessun volume delle serie di cui si conosce il totale.'}</p>
        </div>
        ${md.vols ? `<div class="row lst-actions">${textTools()}</div>` : ''}
      </div>
      ${md.rows.length ? `<ul class="lst-items">${md.rows.map(r => itemRowHTML(r.s, volsLabel(r.vols), r.vols.length)).join('')}</ul>` : ''}
      ${md.unknown.length ? `<p class="hint lst-unknown">Non contate perché non si sa quanti volumi hanno: ${md.unknown.map(s => `<a href="#/manga/${s.id}">${esc(titleOf(s))}</a>`).join(', ')}. Il totale si può scrivere nella pagina della serie.</p>` : ''}
    </section>`;
  bindTextTools(() => listText(title, md.rows.map(r => ({ t: titleOf(r.s), v: fmtRanges(r.vols) }))), from => openShareDialog('missing', null, title, from));
}

function renderListPage(id) {
  const l = DB.lists[id];
  if (!l) {
    view.innerHTML = `${listBack()}<div class="empty glass"><h2>Lista non trovata</h2><p>Forse l'hai eliminata, anche da un altro dispositivo.</p><a class="btn primary" href="#/liste">Torna alle liste</a></div>`;
    return;
  }
  const shownItems = itemsNow(l), items = shownItems.map(itemSeries);
  const tools = it => {
    const t = esc(titleOf(itemSeries(it)));
    return `<div class="lst-tools">
      <button class="btn ghost" type="button" data-edit="${it.id}" aria-label="Cambia i volumi di ${t}" title="Cambia i volumi">${ICON.edit}</button>
      <button class="btn ghost" type="button" data-drop="${it.id}" aria-label="Togli ${t} dalla lista" title="Togli dalla lista">${ICON.close}</button>
    </div>
    <form class="lst-edit" data-for="${it.id}" hidden>
      <input class="field mono" value="${esc(it.vols?.length ? fmtRanges(it.vols) : '')}" placeholder="Vuoto = tutta la serie" autocomplete="off" aria-label="Volumi di ${t}, ad esempio 3, 5-7. Vuoto per tutta la serie">
      <button class="btn primary" type="submit">Salva</button>
    </form>`;
  };
  view.innerHTML = `
    ${listBack()}
    <section class="lists">
      <div class="lst-top">
        <div class="lst-title">
          <h1 class="h-title" id="lst-h">${esc(l.name)}</h1>
          <form class="lst-rename" id="lst-rename" hidden>
            <input class="field" id="lst-rn" maxlength="60" value="${esc(l.name)}" autocomplete="off" aria-label="Nome della lista" required>
            <button class="btn primary" type="submit">Salva</button>
            <button class="btn ghost" type="button" id="lst-rn-x">Annulla</button>
          </form>
          <p class="sub">${countText(l)}</p>
        </div>
        <div class="row lst-actions">
          ${items.length ? textTools() : ''}
          <button class="btn ghost" type="button" id="lst-ren">${ICON.edit}Rinomina</button>
          <button class="btn danger" type="button" id="lst-del">Elimina lista</button>
        </div>
      </div>
      ${items.length
        ? `<ul class="lst-items">${shownItems.map((it, k) => itemRowHTML(items[k], itemVols(it), null, tools(it))).join('')}</ul>`
        : `<div class="empty glass lst-empty"><h2>La lista è vuota</h2><p>Apri una serie, dalla libreria o da Cerca, e tocca «Aggiungi a una lista».</p><a class="btn primary" href="#/cerca">Cerca un manga</a></div>`}
    </section>`;

  bindTextTools(() => listText(l.name, itemsNow(l).map(it => ({ t: titleOf(itemSeries(it)), v: it.vols?.length ? `${it.vols.length === 1 ? 'volume' : 'volumi'} ${fmtRanges(it.vols)}` : 'tutta la serie' }))), from => openShareDialog('list', id, l.name, from));
  const renaming = on => { $('#lst-h').hidden = on; $('#lst-rename').hidden = !on; $('#lst-ren').hidden = on; if (on) $('#lst-rn').select(); else $('#lst-ren').focus(); };
  $('#lst-ren').addEventListener('click', () => renaming(true));
  $('#lst-rn-x').addEventListener('click', () => renaming(false));
  $('#lst-rename').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#lst-rn').value.trim(); if (!name) return;
    l.name = name.slice(0, 60); touchList(id); save(); renderListPage(id);
  });
  $('#lst-del').addEventListener('click', () => {
    const backup = DB.lists[id];
    buryList(id); save(); go('#/liste');
    toast(`Lista «${backup.name}» eliminata`, { label: 'Annulla', run: () => { DB.lists[id] = backup; touchList(id); save(); if (location.hash === '#/liste') renderListsHome(); } });
  });
  $$('[data-edit]', view).forEach(b => b.addEventListener('click', () => {
    const f = $(`.lst-edit[data-for="${b.dataset.edit}"]`, view);
    f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus();
  }));
  $$('.lst-edit', view).forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const it = l.items.find(i => i.id === Number(f.dataset.for)); if (!it) return;
    const raw = f.querySelector('input').value.trim();
    const set = raw ? parseRange(raw) : null;
    if (raw && !set) { toast('Scrivi i volumi così: 3, 5-7'); return; }
    it.vols = set ? [...set].sort((a, b) => a - b) : null;
    touchList(id); save(); renderListPage(id);
  }));
  $$('[data-drop]', view).forEach(b => b.addEventListener('click', () => {
    const k = l.items.findIndex(i => i.id === Number(b.dataset.drop)); if (k < 0) return;
    const [gone] = l.items.splice(k, 1);
    touchList(id); save(); renderListPage(id);
    toast(`${titleOf(itemSeries(gone))} tolta dalla lista`, { label: 'Annulla', run: () => {
      const cur = DB.lists[id]; if (!cur || cur.items.some(i => i.id === gone.id)) return;
      cur.items.splice(Math.min(k, cur.items.length), 0, gone); touchList(id); save();
      if (location.hash === `#/liste/${id}`) renderListPage(id);
    } });
  }));
}

/* "Aggiungi a una lista" dalla scheda di una serie: tutta la serie o alcuni volumi (se la serie è in libreria
   sono già scritti quelli che mancano), poi si tocca la lista, o se ne crea una nuova al volo. */
function openListDialog(s, from) {
  const lib = DB.series[s.id], miss = lib ? missingOf(lib) : null;
  let mode = miss?.length ? 'some' : 'all';
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg';
  dlg.setAttribute('aria-labelledby', 'dl-h');
  const lists = listsSorted();
  const inList = l => l.items.find(i => i.id === Number(s.id));
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="dl-h">Aggiungi a una lista</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <p class="dl-t">${esc(titleOf(s))}</p>
      <div class="seg dl-mode" role="group" aria-label="Cosa mettere in lista">
        <button type="button" data-dm="all">Tutta la serie</button>
        <button type="button" data-dm="some">Alcuni volumi</button>
      </div>
      <div class="dl-vols">
        <input class="field mono" id="dl-v" autocomplete="off" placeholder="Es. 3, 5-7" value="${miss?.length ? fmtRanges(miss) : ''}" aria-label="Volumi da mettere in lista" aria-describedby="dl-vh">
        <p class="hint" id="dl-vh">${miss?.length ? 'Ci sono già i volumi che ti mancano: cambiali come vuoi.' : 'Numeri separati da virgole, col trattino per gli intervalli.'}</p>
      </div>
      ${lists.length ? `<p class="dl-lab">In quale lista?</p>
      <ul class="dl-lists">${lists.map(l => { const it = inList(l); return `<li><button type="button" class="dl-pick" data-list="${esc(l.id)}"><span>${esc(l.name)}</span><small>${it ? `C'è già: ${esc(itemVols(it).toLowerCase())}` : countText(l)}</small></button></li>`; }).join('')}</ul>` : ''}
      <div class="dl-new">
        <input class="field" id="dl-name" maxlength="60" autocomplete="off" placeholder="${lists.length ? 'Oppure una lista nuova' : 'Nome della lista, es. Da comprare'}" aria-label="Nome di una nuova lista">
        <button class="btn${lists.length ? '' : ' primary'}" type="button" id="dl-create">${ICON.plus}Crea${lists.length ? '' : ' e aggiungi'}</button>
      </div>
      <p class="dl-err" id="dl-err" role="alert"></p>
    </form>`;
  document.body.append(dlg);
  const err = msg => { $('#dl-err', dlg).textContent = msg || ''; };
  const setMode = m => {
    mode = m;
    $$('[data-dm]', dlg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dm === m)));
    $('.dl-vols', dlg).hidden = m !== 'some'; err();
  };
  setMode(mode);
  $$('[data-dm]', dlg).forEach(b => b.addEventListener('click', () => { setMode(b.dataset.dm); if (mode === 'some') $('#dl-v', dlg).focus(); }));
  const put = listIdTo => {
    let vols = null;
    if (mode === 'some') {
      const set = parseRange($('#dl-v', dlg).value);
      if (!set) { err('Scrivi i volumi così: 3, 5-7'); $('#dl-v', dlg).focus(); return; }
      vols = [...set].sort((a, b) => a - b);
    }
    const l = DB.lists[listIdTo]; if (!l) return;
    const old = inList(l), item = { ...itemSnap(lib || s), vols, addedAt: old?.addedAt || Date.now() };
    if (old) l.items[l.items.indexOf(old)] = item; else l.items.push(item);
    touchList(l.id); save();
    dlg.close();
    const btn = $('#to-list', view); if (btn) btn.innerHTML = `${ICON.list}Nelle tue liste`;
    toast(`${old ? 'Aggiornata in' : 'Aggiunta a'} «${l.name}»`, { label: 'Apri', run: () => go(`#/liste/${l.id}`) });
  };
  $$('.dl-pick', dlg).forEach(b => b.addEventListener('click', () => put(b.dataset.list)));
  const create = () => {
    const name = $('#dl-name', dlg).value.trim();
    if (!name) { err('Scrivi il nome della lista nuova.'); $('#dl-name', dlg).focus(); return; }
    if (mode === 'some' && !parseRange($('#dl-v', dlg).value)) { err('Scrivi i volumi così: 3, 5-7'); $('#dl-v', dlg).focus(); return; }
    put(createList(name));
  };
  $('#dl-create', dlg).addEventListener('click', create);
  $('#dl-name', dlg).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); create(); } });
  $('#dl-v', dlg).addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // tocco fuori dal riquadro
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus(); });
  dlg.showModal();
  (lists.length ? $('.dl-pick', dlg) : $('#dl-name', dlg))?.focus();
}

/* ---------------- Link pubblici in sola lettura ----------------
   Volumi mancanti, una lista o la libreria intera: chi ha il link (#/s/<codice>) vede una copia, anche senza account.
   La copia (shareData) la carica sync.js e la rifà a ogni salvataggio online se è cambiata. Dentro ci sono
   titoli, copertine, volumi e nome utente, tag e immagine di chi condivide: mai l'email.
   Revocare cancella la riga sul server; eliminando una lista il suo link smette subito di funzionare. */
const shareOf = (kind, listId) => DB.shares?.[kind === 'list' ? `list:${listId}` : kind] || null;
const shareURL = token => `${location.origin}${location.pathname}#/s/${token}`;
const SHARE_WHAT = { missing: 'i volumi che ti mancano', library: 'tutta la tua libreria, volume per volume', list: 'questa lista' };
const libShareText = () => (shareOf('library') ? 'Link attivo: chi lo apre vede i tuoi scaffali' : 'Un link per far vedere i tuoi scaffali a chi vuoi');

// la copia che vede chi apre il link (null = non c'è più niente da mostrare)
function shareData(kind, listId) {
  const p = profileOf();
  const owner = { name: p.name, tag: p.tag || null, avatar: p.avatar || null };
  const row = s => ({ id: Number(s.id), t: titleOf(s), th: s.thumb || s.cover || null, c: s.color || null });
  if (kind === 'missing') return { owner, rows: missingData(cleanList()).rows.map(r => ({ ...row(r.s), v: r.vols })) };
  if (kind === 'library') {
    const all = cleanList().sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'it'));
    return { owner, rows: all.map(s => ({ ...row(s), n: totalOf(s) || null, o: s.owned || [], r: s.read || [] })) };
  }
  const l = DB.lists[listId]; if (!l) return null;
  return { owner, name: l.name, rows: l.items.filter(it => !adultOf(itemSeries(it))).map(it => ({ ...row(itemSeries(it)), v: it.vols?.length ? it.vols : null })) };
}

function openShareDialog(kind, listId, title, from) {
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg';
  dlg.setAttribute('aria-labelledby', 'sh-h');
  document.body.append(dlg);
  let sure = false, making = false, revoked = false;
  const draw = (msg = '') => {
    const sh = shareOf(kind, listId);
    dlg.innerHTML = `
      <form class="dl-in glass" method="dialog">
        <div class="dl-head"><h2 id="sh-h">Link pubblico</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
        <p class="dl-t">${esc(title)}</p>
        ${sh ? `
          <input class="field mono sh-url" id="sh-url" readonly value="${esc(shareURL(sh.token))}" aria-label="Indirizzo del link">
          <div class="row sh-acts">
            <button class="btn primary" type="button" id="sh-copy">${ICON.copy}Copia link</button>
            ${navigator.share ? `<button class="btn" type="button" id="sh-send">${ICON.share}Invia</button>` : ''}
            <a class="btn ghost" href="#/s/${esc(sh.token)}" id="sh-open">Apri</a>
          </div>
          <p class="hint">Chi apre il link vede ${SHARE_WHAT[kind]}, anche senza account, ma non può cambiare niente. Vede anche il tuo nome utente, il tag e l'immagine del profilo, mai l'email. Si aggiorna da solo quando salvi le modifiche.</p>
          <button class="btn danger sh-off" type="button" id="sh-off">${sure ? 'Tocca di nuovo per revocarlo' : 'Revoca il link'}</button>`
        : making ? `<p class="sub sh-wait"><span class="cur">preparo il link</span></p>`
        : `
          ${revoked ? '<p class="sh-lead">Link revocato: chi lo apre non vede più niente.</p>' : ''}
          <button class="btn primary sh-make" type="button" id="sh-make">${ICON.link}${revoked ? 'Crea un link nuovo' : 'Riprova'}</button>`}
        <p class="dl-err" id="sh-err" role="alert">${esc(msg)}</p>
      </form>`;
    const busy = on => $$('button:not(.dl-x)', dlg).forEach(b => (b.disabled = on));
    $('#sh-make', dlg)?.addEventListener('click', make);
    $('#sh-copy', dlg)?.addEventListener('click', async () => {
      const url = $('#sh-url', dlg).value;
      try { await navigator.clipboard.writeText(url); toast('Link copiato'); return; } catch {}
      $('#sh-url', dlg).select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {}
      toast(ok ? 'Link copiato' : 'Il browser non mi lascia copiare: tieni premuto sul link e copialo.');
    });
    $('#sh-send', dlg)?.addEventListener('click', async () => {
      const url = $('#sh-url', dlg).value;
      try { await navigator.share({ title: `${title} su Cardinal`, url }); } catch (e) { if (e?.name !== 'AbortError') toast('Non si è aperta la condivisione: usa Copia link.'); }
    });
    $('#sh-url', dlg)?.addEventListener('focus', e => e.target.select());
    $('#sh-open', dlg)?.addEventListener('click', () => dlg.close());
    $('#sh-off', dlg)?.addEventListener('click', async e => {
      if (!sure) { sure = true; e.currentTarget.textContent = 'Tocca di nuovo per revocarlo'; return; }
      busy(true);
      try { await Sync.deleteShare(sh.token); sure = false; revoked = true; draw(); labels(); toast('Link revocato: chi lo apre non vede più niente'); $('#sh-make', dlg)?.focus(); }
      catch (err) { sure = false; draw(err.message); }
    });
  };
  // il pulsante che ha aperto la finestra dice se il link c'è
  const labels = () => {
    const lib = $('#lst-lib small', view); if (lib) lib.textContent = libShareText();
  };
  // Invia: se il link non c'è ancora si crea subito, senza chiedere
  async function make() {
    if (!Sync?.ready() || !signedIn()) { draw('Serve la connessione al servizio degli account. Riprova tra poco.'); return; }
    const data = shareData(kind, listId); if (!data) { dlg.close(); return; }
    making = true; revoked = false; draw();
    try { await Sync.createShare(kind, listId, data); making = false; draw(); labels(); }
    catch (err) { making = false; draw(err.message); }
    if (dlg.open) ($('#sh-copy', dlg) || $('#sh-make', dlg))?.focus();
  }
  draw();
  if (!shareOf(kind, listId)) make();
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus(); });
  dlg.showModal();
  ($('#sh-copy', dlg) || $('#sh-make', dlg))?.focus();
}

/* Pagina del link (#/s/<codice>): si vede anche senza account, solo da leggere */
let sharedSeq = 0;
async function renderShared(token) {
  const seq = ++sharedSeq, guest = !signedIn();
  const head = guest ? `<header class="wl-top">
      <a class="gate-brand" href="#/benvenuto">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></a>
      <a class="btn wl-in" href="#/accesso">Accedi</a>
    </header>` : '';
  const frame = inner => `<section class="shared${guest ? ' guest' : ''}">${head}${inner}</section>`;
  view.innerHTML = frame(`<p class="sub sh-wait"><span class="cur">apro il link</span></p>`);
  let res = null, err = null;
  if (/^[A-Za-z0-9_-]{20,64}$/.test(token || '')) {
    try {
      await syncLoaded;
      if (!Sync?.ready()) throw new Error('Non riesco a raggiungere Cardinal. Controlla la connessione e riprova.');
      res = await Sync.getShared(token);
    } catch (e) { err = e.message; }
  }
  if (seq !== sharedSeq || !location.hash.startsWith(`#/s/${token}`)) return; // nel frattempo sei andato altrove

  if (!res?.data) {
    view.innerHTML = frame(`<div class="empty glass">
      <h2>${err ? 'Link non raggiungibile' : 'Link non valido'}</h2>
      <p>${err ? esc(err) : "Forse chi l'ha creato l'ha revocato, oppure l'indirizzo è incompleto."}</p>
      ${err ? '<button class="btn primary" type="button" onclick="location.reload()">Riprova</button>' : `<a class="btn primary" href="${guest ? '#/benvenuto' : '#/'}">${guest ? "Cos'è Cardinal" : 'Torna alla libreria'}</a>`}
    </div>`);
    return;
  }

  const { kind, data: d } = res, o = d.owner || {}, rows = Array.isArray(d.rows) ? d.rows : [];
  const name = String(o.name || 'Qualcuno');
  const title = kind === 'list' ? String(d.name || 'Lista') : kind === 'missing' ? 'Volumi mancanti' : 'Libreria';
  const when = new Date(Number(res.updated_at) || Date.now()).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  const av = /^(https:|data:image\/)/.test(o.avatar || '') ? `<img src="${esc(o.avatar)}" alt="" referrerpolicy="no-referrer">` : esc((name[0] || '?').toUpperCase());
  const nums = a => (Array.isArray(a) ? a.map(Number).filter(n => n > 0 && n < 10000) : []);
  let body, sub, text;

  if (kind === 'library') {
    const series = rows.map(r => ({ id: Number(r.id) || 0, titleRomaji: r.t, titleEnglish: r.t, thumb: r.th, cover: r.th, color: r.c, totalOverride: Number(r.n) || null, owned: nums(r.o), read: nums(r.r) }));
    const vols = series.reduce((n, s) => n + s.owned.length, 0);
    sub = `${series.length} serie e ${vols} ${volWord(vols)} sugli scaffali.`;
    body = series.length ? `<div class="shelves sh-shelves">${series.map((s, k) => {
      const t = totalOf(s), m = medalOf(s), tt = esc(titleOf(s));
      const inner = `<span class="spines">${faceHTML(s)}${spinesHTML(s) || `<span class="spine ghost" style="--w:22px"><i class="sp-n">?</i></span>`}</span>
        <span class="tag"><span class="tag-t">${tt}</span>${m ? medalHTML(m, 'mini') : ''}<span class="tag-n mono">${t ? `${s.owned.length}/${t}` : s.owned.length}</span></span>`;
      return guest ? `<div class="run" style="${runStyle(s, k)}" title="${tt}">${inner}</div>` : `<a class="run" href="#/manga/${s.id}" style="${runStyle(s, k)}" title="${tt}">${inner}</a>`;
    }).join('')}</div>` : '<p class="sub">La libreria è vuota.</p>';
    text = () => listText(`La libreria di ${name}`, series.map(s => ({ t: titleOf(s), v: `${s.owned.length}${totalOf(s) ? `/${totalOf(s)}` : ''} ${volWord(s.owned.length)}` })));
  } else {
    const items = rows.map(r => ({ id: Number(r.id) || 0, titleRomaji: r.t, titleEnglish: r.t, thumb: r.th, color: r.c, vols: r.v == null ? null : nums(r.v) }));
    const vols = items.reduce((n, i) => n + (i.vols?.length || 0), 0);
    sub = kind === 'missing' ? `${vols} ${volWord(vols)} in ${items.length} serie.` : `${items.length} serie${vols ? `, ${vols} ${volWord(vols)} scelti` : ''}.`;
    const vText = it => (it.vols?.length ? volsLabel(it.vols) : 'Tutta la serie');
    body = items.length ? `<ul class="lst-items">${items.map(it => guest
      ? `<li class="lst-item" style="--c:${esc(it.color || DB.settings.accent)}">
          <span class="lst-cv">${it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy" decoding="async">` : ''}</span>
          <div class="lst-txt"><span class="lst-t">${esc(titleOf(it))}</span><span class="lst-v">${esc(vText(it))}</span></div>
          ${kind === 'missing' ? `<span class="lst-n mono" aria-hidden="true">${it.vols?.length || ''}</span>` : ''}
        </li>`
      : itemRowHTML(it, vText(it), kind === 'missing' ? it.vols?.length : null)).join('')}</ul>`
      : `<p class="sub">${kind === 'missing' ? 'Non manca nessun volume.' : 'La lista è vuota.'}</p>`;
    text = () => listText(title, items.map(it => ({ t: titleOf(it), v: kind === 'missing' ? fmtRanges(it.vols || []) : it.vols?.length ? `${it.vols.length === 1 ? 'volume' : 'volumi'} ${fmtRanges(it.vols)}` : 'tutta la serie' })));
  }

  const lead = kind === 'library' ? 'La libreria di' : kind === 'missing' ? 'I volumi che mancano a' : 'Una lista di';
  view.innerHTML = frame(`
    <div class="lst-top sh-top${kind === 'library' ? ' wide' : ''}">
      <div class="sh-head">
        <div class="sh-who"><span class="sh-av" aria-hidden="true">${av}</span><span><small>${lead}</small><b>${esc(name)}${o.tag ? `<span class="mono">#${esc(o.tag)}</span>` : ''}</b></span></div>
        <h1 class="h-title">${esc(title)}</h1>
        <p class="sub">${sub} Aggiornata il ${when}.</p>
      </div>
      ${rows.length ? `<div class="row lst-actions">${textTools()}</div>` : ''}
    </div>
    <div class="sh-body${kind === 'library' ? ' wide' : ''}">${body}</div>
    ${guest ? `<div class="sh-cta glass">
      <p>Su Cardinal segni i manga che hai, volume per volume, e vedi a colpo d'occhio cosa ti manca. Gratis e senza pubblicità.</p>
      <div class="row"><a class="btn primary" href="#/accesso/nuovo">Crea un account</a><a class="btn" href="#/benvenuto">Cos'è Cardinal</a></div>
    </div>` : ''}`);
  bindTextTools(text, async () => {
    const url = location.href;
    if (navigator.share) { try { await navigator.share({ title: `${title} su Cardinal`, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copiato'); } catch { toast("Copia l'indirizzo dalla barra del browser."); }
  });
  const box = $('.sh-shelves', view);
  if (box && MOTION) { box.classList.add('enter'); setTimeout(() => box.classList.remove('enter'), 1700); }
}

/* ============================================================
   PROFILO E OBIETTIVI
   ============================================================ */
// Il profilo vive dentro le impostazioni (DB.settings.profile), così si salva online senza tabelle in più.
// Gli obiettivi sbloccati (DB.settings.achievements = { id: ms }) restano sbloccati anche togliendo volumi.
function profileOf() {
  const p = DB.settings.profile || {};
  const email = Sync?.state.email || '';
  // senza scelte tue, nome e foto vengono dall'account Google (se l'hai collegato)
  const g = Sync?.state || {};
  return { name: p.name || g.name || email.split('@')[0] || 'Lettore', tag: DB.tag || '', bio: p.bio || '', avatar: p.avatar || g.avatar || null, custom: !!p.name, ownAvatar: !!p.avatar };
}

function libStats() {
  let vols = 0, series = 0, complete = 0, longest = 0, run = 0, read = 0, plat = 0;
  for (const s of cleanList()) {
    read += (s.read || []).length;
    if (medalOf(s) === 'pt') plat++;
    const o = s.owned || []; if (!o.length) continue;
    series++; vols += o.length; longest = Math.max(longest, o.length);
    const set = new Set(o); let r = 0; while (set.has(r + 1)) r++;
    run = Math.max(run, r);
    const t = totalOf(s); if (t && r >= t) complete++;
  }
  return { vols, series, complete, longest, run, read, plat };
}

const ACHIEVEMENTS = [
  { id: 'vol1', key: 'vols', goal: 1, name: 'Primo volume', desc: 'Segna il primo volume della tua libreria.' },
  { id: 'vol10', key: 'vols', goal: 10, name: 'Scaffale avviato', desc: '10 volumi in libreria.' },
  { id: 'vol25', key: 'vols', goal: 25, name: 'Mensola piena', desc: '25 volumi in libreria.' },
  { id: 'vol50', key: 'vols', goal: 50, name: 'Archivista', desc: '50 volumi in libreria.' },
  { id: 'vol100', key: 'vols', goal: 100, name: 'Bibliotecario', desc: '100 volumi in libreria.' },
  { id: 'vol250', key: 'vols', goal: 250, name: 'Custode della Grande Biblioteca', desc: '250 volumi in libreria.' },
  { id: 'vol500', key: 'vols', goal: 500, name: 'Cardinal', desc: '500 volumi: la biblioteca è tua.' },
  { id: 'ser3', key: 'series', goal: 3, name: 'Tre mondi', desc: 'Volumi di 3 serie diverse.' },
  { id: 'ser10', key: 'series', goal: 10, name: 'Multiverso', desc: 'Volumi di 10 serie diverse.' },
  { id: 'ser25', key: 'series', goal: 25, name: 'Enciclopedia', desc: 'Volumi di 25 serie diverse.' },
  { id: 'read1', key: 'read', goal: 1, name: 'Prima lettura', desc: 'Segna il primo volume letto.' },
  { id: 'read25', key: 'read', goal: 25, name: 'Lettore assiduo', desc: '25 volumi letti.' },
  { id: 'read100', key: 'read', goal: 100, name: 'Divoratore', desc: '100 volumi letti.' },
  { id: 'run10', key: 'run', goal: 10, name: 'Senza buchi', desc: 'Dal volume 1 al 10 di una serie, senza saltarne uno.' },
  { id: 'long50', key: 'longest', goal: 50, name: 'Lunga corsa', desc: '50 volumi della stessa serie.' },
  { id: 'comp1', key: 'complete', goal: 1, name: 'Primo oro', desc: 'Tutti i volumi pubblicati di una serie.' },
  { id: 'comp5', key: 'complete', goal: 5, name: 'Completista', desc: '5 serie complete.' },
  { id: 'plat1', key: 'plat', goal: 1, name: 'Primo platino', desc: 'Una serie completa e letta dal primo all\'ultimo volume.' },
];

function checkAchievements() {
  if (!UID) return [];
  const st = libStats(), got = DB.settings.achievements || {};
  const fresh = ACHIEVEMENTS.filter(x => !got[x.id] && st[x.key] >= x.goal);
  if (fresh.length) {
    const now = Date.now();
    DB.settings.achievements = { ...got, ...Object.fromEntries(fresh.map(x => [x.id, now])) };
    settingsTouched();
  }
  return fresh;
}

const badgeHTML = x => `<span class="badge" aria-hidden="true"><i>${x.goal}</i></span>`;

// Il momento dello sblocco: un avviso speciale con l'emblema che ruota in posizione. Più avvisi si mettono in fila.
function special(html) {
  if (Date.now() < achvUntil) { setTimeout(() => special(html), achvUntil - Date.now() + 150); return; }
  const t = $('#toast');
  t.className = 'toast glass achv-toast';
  t.innerHTML = html;
  t.style.pointerEvents = 'none';
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastTimer);
  achvUntil = Date.now() + 4200;
  toastTimer = setTimeout(() => t.classList.remove('show'), 4200);
}
function announce(list) {
  const x = list[list.length - 1];
  special(`<span class="achv on">${badgeHTML(x)}</span><span><small>${list.length > 1 ? `${list.length} obiettivi sbloccati` : 'Obiettivo sbloccato'}</small><b>${esc(x.name)}</b></span>`);
}
function announceMedal(s, m) {
  special(`${medalHTML(m)}<span><small>${MEDAL[m].name}: ${MEDAL[m].text}</small><b>${esc(titleOf(s))}</b></span>`);
}

let profileEditing = false;
const fmtDate = ts => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

function avatarHTML(p) {
  return `<figure class="holo prof-av">
    <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
    ${p.avatar ? `<img src="${esc(p.avatar)}" alt="Immagine del profilo" referrerpolicy="no-referrer">` : `<span class="av-initial" aria-hidden="true">${esc((p.name[0] || '?').toUpperCase())}</span>`}
  </figure>`;
}

function renderProfile() {
  const fresh = checkAchievements();
  if (fresh.length) { persist(); Sync?.schedule(); announce(fresh); }
  const p = profileOf(), st = libStats(), got = DB.settings.achievements || {}, ss = Sync.state;
  const unlocked = ACHIEVEMENTS.filter(x => got[x.id]).length;
  const prov = ss.providers || [], hasGoogle = prov.includes('google'), hasEmail = prov.includes('email') || !prov.length;

  const head = profileEditing ? `
    <form class="prof-head prof-form glass" id="profile-form">
      <div class="av-pick">
        <div id="av-preview">${avatarHTML(p)}</div>
        <label class="btn" for="av-file">Scegli immagine</label>
        <input type="file" id="av-file" accept="image/*" hidden>
        <button class="btn ghost" type="button" id="av-clear" ${p.ownAvatar ? '' : 'hidden'}>Rimuovi immagine</button>
      </div>
      <div class="prof-fields">
        <div class="name-tag">
          <label>Nome utente<input class="field" id="pf-name" maxlength="24" required value="${esc(p.custom ? p.name : '')}" placeholder="${esc(p.name)}" autocomplete="nickname"></label>
          <label>Tag<span class="tag-in"><span aria-hidden="true">#</span><input class="field mono" id="pf-tag" maxlength="5" value="${esc(p.tag)}" placeholder="${p.tag ? esc(p.tag) : 'K7QX2'}" autocapitalize="characters" spellcheck="false"></span></label>
        </div>
        <p class="hint pf-tag-hint">Il tag è solo tuo: nessun altro account può usarlo. Il nome utente invece può essere uguale a quello di altri.</p>

        <label>Descrizione<textarea class="field" id="pf-bio" maxlength="160" rows="3" placeholder="Cosa leggi, cosa stai cercando…">${esc(p.bio)}</textarea><small class="pf-count mono" id="pf-count">${p.bio.length}/160</small></label>
        <p class="status mono" id="pf-msg" role="status"></p>
        <div class="row">
          <button class="btn primary" type="submit">Salva profilo</button>
          <button class="btn ghost" type="button" id="pf-cancel">Annulla</button>
        </div>
      </div>
    </form>` : `
    <div class="prof-head">
      ${avatarHTML(p)}
      <div class="prof-id">
        <h1 class="prof-name">${esc(p.name)}${p.tag ? `<span class="prof-tag mono">#${esc(p.tag)}</span>` : ''}</h1>
        <p class="prof-bio ${p.bio ? '' : 'is-empty'}">${p.bio ? esc(p.bio) : 'Nessuna descrizione. Aggiungila con Modifica profilo.'}</p>
        <button class="btn" type="button" id="prof-edit">Modifica profilo</button>
      </div>
    </div>`;

  view.innerHTML = `
    <section class="prof">
      ${head}
      <dl class="facts prof-stats">
        <div><dt>Volumi</dt><dd class="mono">${st.vols}</dd></div>
        <div><dt>Letti</dt><dd class="mono">${st.read}</dd></div>
        <div><dt>Serie</dt><dd class="mono">${st.series}</dd></div>
        <div><dt>Oro</dt><dd class="stat-medal">${medalHTML('au', 'mini')}<span class="mono">${st.complete - st.plat}</span></dd></div>
        <div><dt>Platino</dt><dd class="stat-medal">${medalHTML('pt', 'mini')}<span class="mono">${st.plat}</span></dd></div>
        <div><dt>Obiettivi</dt><dd class="mono">${unlocked}/${ACHIEVEMENTS.length}</dd></div>
      </dl>

      <section class="prof-achv" aria-labelledby="achv-h">
        <div class="sec-head"><h2 class="h-sec" id="achv-h">Obiettivi</h2><p class="sub">${unlocked} di ${ACHIEVEMENTS.length} sbloccati</p></div>
        <ul class="achv-grid">
          ${ACHIEVEMENTS.map(x => {
            const on = !!got[x.id], v = Math.min(st[x.key], x.goal);
            return `<li class="achv ${on ? 'on' : ''}">
              ${badgeHTML(x)}
              <div class="achv-t">
                <b>${esc(x.name)}</b>
                <p>${esc(x.desc)}</p>
                ${on ? `<small>Sbloccato il ${fmtDate(got[x.id])}</small>`
                     : `<span class="prog" aria-hidden="true"><i style="width:${(v / x.goal) * 100}%"></i></span><small class="mono">${v}/${x.goal}</small>`}
              </div>
            </li>`;
          }).join('')}
        </ul>
      </section>

      <section class="glass acct-card" aria-labelledby="acct-h">
        <h2 class="h-sec" id="acct-h">Account</h2>
        <p>Sei dentro come <b>${esc(ss.email)}</b>. La libreria si salva online da sola.</p>
        <p class="status mono ${ss.status === 'error' ? 'err' : ''}" id="acct-status" role="status">${savedText(ss)}</p>
        <div class="row">
          <button class="btn" type="button" id="sync-now" ${ss.status === 'syncing' ? 'disabled' : ''}>Salva ora</button>
          <button class="btn danger" type="button" id="sign-out">Esci dall'account</button>
        </div>
        <p class="hint">Esci solo da questo dispositivo. Rientrando, ritrovi tutto com'era.</p>
        <div class="methods">
          <h3 class="h-sub">Modi per entrare</h3>
          <ul class="method-list">
            ${hasEmail ? `<li><span class="m-ico">${ICON.user}</span><span>Email e password</span><span class="m-on mono">attivo</span></li>` : ''}
            <li><span class="m-ico">${ICON.google}</span><span>Google</span>${hasGoogle
              ? `<span class="m-on mono">collegato</span>${hasEmail ? '<button class="btn ghost danger m-act" type="button" id="g-unlink">Scollega</button>' : ''}`
              : '<button class="btn m-act" type="button" id="g-link">Collega Google</button>'}</li>
          </ul>
          <p class="status mono" id="g-msg" role="status"></p>
          <p class="hint">${hasGoogle ? 'Puoi entrare con Google o con la tua email: è sempre la stessa libreria.' : 'Collegando Google potrai entrare con un tocco, ritrovando questa libreria.'}</p>
        </div>
        <div class="methods acct-del">
          <h3 class="h-sub">Elimina account</h3>
          <p class="hint">Cancella l'account e la libreria salvata online, su tutti i dispositivi. Se vuoi tenere i dati, prima scarica un backup da <a href="#/sistema">Sistema</a>.</p>
          <div class="row"><button class="btn danger" type="button" id="del-ask">Elimina account</button></div>
          <div class="del-confirm" id="del-confirm" hidden>
            <p><b>Non si può annullare.</b> Spariscono serie, volumi, profilo e obiettivi.</p>
            <label>Scrivi <span class="mono">elimina</span> per confermare<input class="field" id="del-word" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
            <div class="row">
              <button class="btn danger del-go" type="button" id="del-go" disabled>Elimina per sempre</button>
              <button class="btn ghost" type="button" id="del-no">Annulla</button>
            </div>
            <p class="status mono" id="del-msg" role="status"></p>
          </div>
        </div>
        <p class="hint acct-legal"><a href="privacy.html">Privacy e condizioni d'uso</a></p>
      </section>
    </section>`;

  const delBox = $('#del-confirm');
  $('#del-ask').addEventListener('click', () => { delBox.hidden = false; $('#del-ask').hidden = true; $('#del-word').focus(); });
  $('#del-no').addEventListener('click', () => { delBox.hidden = true; $('#del-ask').hidden = false; $('#del-word').value = ''; $('#del-go').disabled = true; });
  $('#del-word').addEventListener('input', e => { $('#del-go').disabled = e.target.value.trim().toLowerCase() !== 'elimina'; });
  $('#del-go').addEventListener('click', async () => {
    const msg = $('#del-msg'), uid = UID;
    $$('#del-confirm button').forEach(b => (b.disabled = true));
    msg.classList.remove('err'); msg.innerHTML = '<span class="cur">elimino l\'account</span>';
    try {
      await Sync.deleteAccount();
      try { localStorage.removeItem(keyFor(uid)); } catch {}
      toast('Account eliminato. Grazie di aver usato Cardinal');
    } catch (err) {
      msg.classList.add('err'); msg.textContent = err.message;
      $('#del-no').disabled = false; $('#del-go').disabled = false;
    }
  });
  $('#sync-now').addEventListener('click', () => Sync.syncNow());
  $('#sign-out').addEventListener('click', async () => { await Sync.signOut(); toast('Sei uscito dall\'account'); });
  const gAct = async (btn, fn) => {
    const msg = $('#g-msg');
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">attendo Google</span>';
    try { await fn(); } catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  };
  $('#g-link')?.addEventListener('click', e => gAct(e.currentTarget, () => Sync.linkGoogle()));
  $('#g-unlink')?.addEventListener('click', e => gAct(e.currentTarget, async () => {
    await Sync.unlinkGoogle(); toast('Google scollegato: entri con email e password'); renderProfile();
  }));

  if (!profileEditing) {
    $('#prof-edit').addEventListener('click', () => { profileEditing = true; renderProfile(); $('#pf-name')?.focus(); });
    return;
  }

  // avatar = solo l'immagine scelta da te; senza, si vede quella di Google (se c'è)
  let avatar = p.ownAvatar ? p.avatar : null;
  const preview = () => { $('#av-preview').innerHTML = avatarHTML({ ...p, avatar: avatar || Sync.state.avatar }); $('#av-clear').hidden = !avatar; };
  $('#av-file').addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { avatar = await toAvatar(f); preview(); }
    catch { toast('Non riesco a leggere questa immagine. Prova con un JPG o un PNG.'); }
    e.target.value = '';
  });
  $('#av-clear').addEventListener('click', () => { avatar = null; preview(); });
  $('#pf-bio').addEventListener('input', e => { $('#pf-count').textContent = `${e.target.value.length}/160`; });
  $('#pf-tag').addEventListener('input', e => { e.target.value = e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); });
  $('#pf-cancel').addEventListener('click', () => { profileEditing = false; renderProfile(); });
  $('#profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#pf-name').value.trim().replace(/\s+/g, ' ');
    const tag = $('#pf-tag').value.trim().toUpperCase();
    const bio = $('#pf-bio').value.trim().slice(0, 160);
    const msg = $('#pf-msg');
    msg.classList.add('err');
    if (name.length < 2) { msg.textContent = 'Il nome utente deve avere almeno 2 caratteri.'; $('#pf-name').focus(); return; }
    if (!/^[A-Z0-9]{3,5}$/.test(tag)) { msg.textContent = 'Il tag va da 3 a 5 lettere o numeri, per esempio ITA o 2077.'; $('#pf-tag').focus(); return; }
    if (tag !== (DB.tag || '')) {
      const buttons = $$('#profile-form button');
      buttons.forEach(b => (b.disabled = true));
      msg.classList.remove('err'); msg.innerHTML = '<span class="cur">controllo che il tag sia libero</span>';
      try { await Sync.claimTag(tag); DB.tag = tag; }
      catch (err) { msg.classList.add('err'); msg.textContent = err.message; buttons.forEach(b => (b.disabled = false)); $('#pf-tag').focus(); return; }
    }
    DB.settings.profile = { name, bio, avatar };
    settingsTouched(); save();
    profileEditing = false;
    renderProfile(); drawAccountButton();
    toast('Profilo salvato');
  });
}

// Immagine del profilo: ritaglio quadrato al centro, 256 px, JPEG (circa 20-40 KB, si salva online con il profilo)
function toAvatar(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('immagine')); };
    img.src = url;
  });
}

/* ============================================================
   AVVIO
   ============================================================ */
function bootSequence() {
  return new Promise(resolve => {
    const st = DB.settings;
    let seen = false; try { seen = sessionStorage.getItem('cardinal-boot') === '1'; } catch {}
    if (!st.boot || seen || !MOTION) return resolve();
    try { sessionStorage.setItem('cardinal-boot', '1'); } catch {}
    const box = $('#boot'), log = $('#boot-log');
    const list = cleanList();
    const vols = list.reduce((n, s) => n + s.owned.length, 0);
    const lines = [
      ['', 'system call'],
      ['', 'inspect entire archive'],
      ['hi', list.length ? `› ${list.length} serie indicizzate` : '› nessuna serie indicizzata'],
      ['hi', `› ${vols} ${volWord(vols)} sugli scaffali`],
      ['ok', 'accesso consentito'],
    ];
    box.hidden = false;
    let i = 0, done = false;
    const finish = () => {
      if (done) return; done = true;
      box.classList.add('out');
      setTimeout(() => { box.hidden = true; box.classList.remove('out'); }, 450);
      resolve();
    };
    const step = () => {
      if (done) return;
      if (i >= lines.length) return setTimeout(finish, 380);
      log.innerHTML = lines.slice(0, i + 1).map(([c, t], k) => `<span class="${c}${k === i ? ' cur' : ''}">${esc(t)}</span>`).join('\n');
      i++; setTimeout(step, 230);
    };
    box.addEventListener('click', finish, { once: true });
    addEventListener('keydown', finish, { once: true });
    step();
  });
}

// Ritorno da Google: si ripulisce l'indirizzo e si va dove serve (libreria, profilo o di nuovo all'accesso)
function googleArrival(a) {
  const why = e => {
    const t = `${e.code} ${e.text}`;
    if (/identity_already_exists|already linked|already been linked/i.test(t)) return 'Questo account Google è già collegato a un altro account Cardinal.';
    if (/access_denied/i.test(t)) return "Accesso con Google annullato.";
    return `Google non ha completato l'accesso${e.text ? `: ${e.text}` : '.'}`;
  };
  const to = h => { history.replaceState(null, '', location.pathname + h); route(); };
  if (a.error && signedIn()) { to('#/profilo'); toast(why(a.error)); return; }
  if (a.error || !signedIn()) { loginNotice = a.error ? why(a.error) : 'Accesso con Google non riuscito. Riprova.'; to('#/accesso'); return; }
  if (a.link) { to('#/profilo'); toast('Google collegato: da ora puoi entrare anche così'); return; }
  to('#/'); toast('Benvenuto in Cardinal');
}

/* ---------------- Modalità +18: entrata, uscita, allarme ---------------- */
// Tenendo premuto il logo per 1,5 s (la scritta si riempie dal basso con un'onda): la prima volta chiede la maggiore età.
function bindNsfwGesture() {
  const a = $('.top .brand'); if (!a) return;
  let timer = null, fired = false, x0 = 0, y0 = 0;
  const stop = () => { clearTimeout(timer); timer = null; a.classList.remove('arming'); };
  a.addEventListener('pointerdown', e => {
    if (!signedIn() || e.button > 0 || document.body.classList.contains('auth-page')) return;
    fired = false; x0 = e.clientX; y0 = e.clientY;
    a.style.setProperty('--wave', waveImage(NSFW ? DB.settings.accent : NSFW_RED)); // per uscire si riempie del tuo colore
    a.classList.add('arming');
    timer = setTimeout(() => { timer = null; fired = true; a.classList.remove('arming'); navigator.vibrate?.(60); nsfwRequest(); }, 1500);
  });
  ['pointerup', 'pointercancel'].forEach(ev => a.addEventListener(ev, stop));
  // si annulla spostando il dito (o il mouse) di più di qualche pixel, non per un'uscita "finta" del puntatore
  addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) stop(); }, { passive: true });
  addEventListener('pointerup', () => timer && stop());
  // dopo la pressione lunga il logo non porta alla libreria (ci pensa il cambio di modalità)
  a.addEventListener('click', e => { if (fired) { e.preventDefault(); fired = false; } });
  a.addEventListener('contextmenu', e => { if (signedIn()) e.preventDefault(); });
}

// un'onda (cresta in alto, pieno sotto) del colore dato, da ripetere in orizzontale dentro la scritta del logo
const waveImage = color => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 90' preserveAspectRatio='none'><path d='M0 8 Q7 0 14 8 T28 8 V90 H0Z' fill='${color}'/></svg>`)}")`;

function nsfwRequest() {
  if (NSFW) { setNsfw(false); return; }
  if (DB.settings.nsfwOk) { setNsfw(true); return; }
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg nsfw-dlg';
  dlg.setAttribute('aria-labelledby', 'n18-h');
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="n18-h">Modalità +18</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <p>Una libreria separata per i manga per adulti. Non si vede nella libreria normale, nel profilo né nei link che condividi.</p>
      <p class="hint">Per entrare devi avere almeno 18 anni. Si apre e si chiude tenendo premuto il logo; ogni volta che riapri Cardinal riparte in modalità normale.</p>
      <div class="row sh-acts">
        <button class="btn primary" type="button" id="n18-ok">Ho almeno 18 anni</button>
        <button class="btn ghost" value="x">Annulla</button>
      </div>
    </form>`;
  document.body.append(dlg);
  $('#n18-ok', dlg).addEventListener('click', () => {
    DB.settings.nsfwOk = true; settingsTouched(); save();
    dlg.close(); setNsfw(true);
  });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  dlg.showModal();
}

function setNsfw(on) {
  if (NSFW === on) return;
  NSFW = on;
  // ricerche e suggerimenti dell'altra modalità non valgono più
  Object.assign(searchState, { q: '', results: null, error: null, loading: false, genre: null });
  Object.assign(discoverData, { trend: null, recs: null, recId: null, trendErr: false, recsErr: false });
  const was = detail; detail = null; dropKept();
  // colore, numeri e gettone: cambiare l'accento ricalcola lo stile di tutta la pagina (centinaia di dorsi),
  // quindi nei cambi di pagina si fa dopo aver tolto il contenuto vecchio (softSwap), non subito
  const look = () => { document.documentElement.classList.toggle('nsfw', on); applySettings(); updateTopStat(); drawNsfwExit(); };
  if (on) alarm();
  toast(on ? 'Modalità +18 attiva' : 'Modalità normale');
  // si resta dove si è e la pagina si ridisegna per la modalità nuova (Cerca si svuota); solo la scheda di una serie +18,
  // uscendo, si chiude tornando alla pagina di prima
  if (!on && page === 'manga' && was && (adultOf(DB.series[was.id]) || adultOf(was.s))) {
    look();
    if (navCount > 1 && history.length > 1) history.back(); else location.hash = '#/';
    return;
  }
  if (page === 'sistema') { look(); sysNsfwCard(on); return; } // qui cambia solo una scheda: niente pagina ridisegnata
  softSwap(() => { look(); route(); });
}

// Cambio morbido del contenuto della pagina (testata e menu restano fermi): dissolvenza in uscita, si ridisegna,
// dissolvenza in entrata, alla stessa altezza di prima. Se ridisegnare richiede tempo (librerie grandi) compare
// un indicatore di caricamento: parte in ritardo, quindi nei cambi veloci non si vede mai. Si anima solo l'opacità.
let swapSeq = 0;
async function softSwap(run) {
  if (!MOTION) { run(); return; }
  const seq = ++swapSeq, y = scrollY, old = view;
  await old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 170, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
  if (seq !== swapSeq) return;
  const loader = document.createElement('div');
  loader.className = 'swap-loader'; loader.setAttribute('role', 'status'); loader.setAttribute('aria-label', 'Carico');
  document.body.append(loader);
  // l'indicatore deve arrivare sullo schermo prima del lavoro pesante: così gira anche mentre la pagina si costruisce
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  if (seq !== swapSeq) { loader.remove(); return; }
  old.replaceChildren(); // il contenuto vecchio (invisibile) se ne va prima: il resto del lavoro tocca una pagina vuota
  run();
  scrollTo(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
  view.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  old.getAnimations().forEach(a => a.cancel());
  loader.remove();
}

// l'allarme: lo schermo lo sfondo si accende di rosso come un neon, due impulsi lenti e si spegne piano (3,2 s, tenue, dietro a tutto); con "riduci movimento" cambia solo il colore
function alarm() {
  const bd = $('.backdrop');
  if (!MOTION || !bd) return;
  $('.bd-alarm', bd)?.remove();
  const el = document.createElement('div');
  el.className = 'bd-alarm';
  bd.classList.remove('alarming'); bd.offsetWidth; bd.classList.add('alarming');
  bd.append(el);
  el.addEventListener('animationend', () => { el.remove(); bd.classList.remove('alarming'); });
}

// in modalità +18 in testata c'è il gettone "+18": segna la modalità e, toccato, la chiude
function drawNsfwExit() {
  let b = $('#nsfw-exit');
  if (!NSFW) { b?.remove(); return; }
  if (b) return;
  b = document.createElement('button');
  b.type = 'button'; b.id = 'nsfw-exit'; b.className = 'nsfw-exit mono';
  b.textContent = '+18';
  b.title = 'Esci dalla modalità +18';
  b.setAttribute('aria-label', 'Modalità +18 attiva: tocca per uscire');
  b.addEventListener('click', () => setNsfw(false));
  $('.top-right')?.prepend(b);
}

// la scheda "Modalità +18" in Sistema
const nsfwCardHTML = () => `
      <div class="sys-card glass nsfw-card">
        <h2>Modalità +18</h2>
        <label class="switch"><span>Unisci le librerie<small>In questa modalità vedi anche la libreria normale. Quella normale resta sempre senza serie +18</small></span><input type="checkbox" id="s-merge" ${DB.settings.nsfwMerge ? 'checked' : ''}></label>
        <p class="hint">Il colore rosso vale solo in questa modalità: uscendo torna il tuo. Le serie +18 non entrano mai nel profilo, negli obiettivi e nei link pubblici.</p>
        <button class="btn" type="button" id="s-exit18">Esci dalla modalità +18</button>
      </div>`;
function bindNsfwCard() {
  $('#s-merge')?.addEventListener('change', e => { DB.settings.nsfwMerge = e.target.checked; settingsTouched(); save(); dropKept(); updateTopStat(); });
  $('#s-exit18')?.addEventListener('click', () => setNsfw(false));
}

// Sistema non si ridisegna cambiando modalità: la scheda +18 entra dall'alto in dissolvenza mentre le altre scendono,
// ed esce verso l'alto in dissolvenza, poi le altre risalgono al loro posto (FLIP: si misura prima e dopo, si anima la differenza)
function flipFrom(els, first) {
  for (const el of els) {
    const a = first.get(el), b = el.getBoundingClientRect();
    const dx = a.left - b.left, dy = a.top - b.top;
    if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  }
}
function sysNsfwCard(on) {
  const sys = $('.sys', view); if (!sys) return;
  const rects = els => new Map(els.map(c => [c, c.getBoundingClientRect()]));
  const cards = [...sys.querySelectorAll('.sys-card:not(.nsfw-card)')];
  const card = $('.nsfw-card', sys);
  if (on && !card) {
    const first = MOTION && rects(cards);
    $('.sys-head', sys).insertAdjacentHTML('afterend', nsfwCardHTML());
    bindNsfwCard();
    if (!MOTION) return;
    flipFrom(cards, first);
    $('.nsfw-card', sys).animate([{ opacity: 0, transform: 'translateY(-18px)' }, { opacity: 1, transform: 'none' }],
      { duration: 380, delay: 140, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
  } else if (!on && card) {
    if (!MOTION) { card.remove(); return; }
    card.style.pointerEvents = 'none';
    card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-18px)' }], { duration: 260, easing: 'ease-in', fill: 'forwards' })
      .finished.catch(() => {}).then(() => {
        if (!card.isConnected) return;
        const first = rects(cards);
        card.remove();
        flipFrom(cards, first);
      });
  }
}

function bindMerge() {
  $('#nsfw-merge')?.addEventListener('click', () => {
    DB.settings.nsfwMerge = !DB.settings.nsfwMerge; settingsTouched(); save();
    dropKept();
    softSwap(() => { updateTopStat(); renderLibrary(); });
    toast(DB.settings.nsfwMerge ? 'Librerie unite: qui vedi anche quella normale' : 'Qui vedi solo la libreria +18');
  });
}

/* ---------------- Novità e aggiornamenti ----------------
   Le novità stanno in news.js. All'apertura, se dall'ultima volta è uscita una versione nuova, un pannello elenca
   cosa è cambiato (una volta per dispositivo, `cardinal-news` = ultima versione vista); in Sistema › Novità ci sono tutte.
   Chi entra per la prima volta (pagina di accesso o benvenuto) non le vede: le segna già viste. */
const NEWS_KEY = 'cardinal-news';
const newsDate = d => new Date(d + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const newsSeen = () => { try { return localStorage.getItem(NEWS_KEY); } catch { return null; } };
const markNewsSeen = () => { try { localStorage.setItem(NEWS_KEY, NEWS[0].v); } catch {} };
const newsHTML = n => `
  <p class="nw-ver"><span class="nw-v mono">${esc(n.v)}</span><span>${newsDate(n.date)}</span></p>
  <ul class="nw-list">${n.items.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')}</ul>`;

function showNews() {
  const seen = newsSeen();
  if (seen === NEWS[0].v || !signedIn() || NSFW) return;
  const i = NEWS.findIndex(n => n.v === seen);
  const fresh = i > 0 ? NEWS.slice(0, i) : NEWS.slice(0, 1); // mai viste (o versione sconosciuta): solo l'ultima
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg news-dlg';
  dlg.setAttribute('aria-labelledby', 'nw-h');
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="nw-h">Novità di Cardinal</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      ${fresh.map(newsHTML).join('')}
      <div class="row sh-acts"><button class="btn primary" value="ok">Ho capito</button></div>
      <p class="hint">Per rileggerle quando vuoi: <a href="#/novita">Sistema › Novità</a>.</p>
    </form>`;
  document.body.append(dlg);
  $('a', dlg).addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { markNewsSeen(); dlg.remove(); });
  dlg.showModal();
}

function renderNews() {
  view.innerHTML = `
    <section class="news">
      ${backButton()}
      <div class="sys-head">
        <h1 class="h-title">Novità</h1>
        <p class="sub">Cosa è cambiato in Cardinal, versione per versione.</p>
      </div>
      ${NEWS.map((n, k) => `<article class="sys-card glass nw-card${k ? '' : ' now'}">${newsHTML(n).replace('</p>', k ? '</p>' : '<span class="nw-now">La tua versione</span></p>')}</article>`).join('')}
    </section>`;
  bindBack();
  markNewsSeen();
}

// Aggiornamenti: il service worker nuovo si installa da solo e prende subito il posto del vecchio (sw.js);
// la pagina aperta però ha ancora il codice vecchio, quindi un pannello obbligatorio chiede di riavviare.
// Su telefono l'app installata spesso non si riapre ma torna dallo sfondo: per questo si controlla anche
// ogni volta che torna in primo piano (al massimo una volta al minuto) e ogni 30 minuti.
let swReg = null, updShown = false, updAt = 0;
function checkUpdate(force) {
  if (!swReg || (!force && Date.now() - updAt < 60e3)) return Promise.resolve(false);
  updAt = Date.now();
  return swReg.update().then(() => !!(swReg.installing || swReg.waiting)).catch(() => null);
}
function showUpdate() {
  if (updShown) return; updShown = true;
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg upd-dlg';
  dlg.setAttribute('aria-labelledby', 'up-h');
  dlg.innerHTML = `
    <div class="dl-in glass">
      <div class="dl-head"><h2 id="up-h">Nuova versione di Cardinal</h2></div>
      <p>È pronto un aggiornamento. Riavvia l'app per usarlo: la tua libreria resta com'è.</p>
      <div class="row sh-acts"><button class="btn primary" type="button" id="up-go">Aggiorna ora</button></div>
    </div>`;
  document.body.append(dlg);
  dlg.addEventListener('cancel', e => e.preventDefault()); // niente Esc: l'aggiornamento non si salta
  $('#up-go', dlg).addEventListener('click', e => { e.currentTarget.disabled = true; persist(); location.reload(); });
  dlg.showModal();
}

let started = false, syncFailed = false;
applySettings();
bindNsfwGesture();

const syncLoaded = import('./sync.js').then(async m => {
  Sync = m;
  m.onState(onSyncState);
  await m.init({
    db: () => DB,
    persist,
    setSettings: (data, ts) => { DB.settings = { ...DEFAULTS, ...data }; DB.settingsAt = ts; },
    onRemoteChange,
    shareData,
  });
  if (started && !signedIn() && location.hash.startsWith('#/accesso')) renderAuth(); // la pagina di accesso era già aperta ad aspettare
}).catch(() => { syncFailed = true; if (started && location.hash.startsWith('#/accesso')) renderAuth(); });

// Si parte solo dopo aver capito se c'è un account: senza, l'unica pagina è quella di accesso.
// Senza una sessione salvata (chi apre il link per la prima volta) non c'è niente da aspettare: il benvenuto si vede subito.
const noSession = (() => { try { return !ARRIVAL && !localStorage.getItem('cardinal-auth'); } catch { return false; } })();
Promise.race([syncLoaded, new Promise(r => setTimeout(r, noSession ? 0 : 6000))])
  .then(() => (signedIn() && (!ARRIVAL || (ARRIVAL.kind === 'google' && !ARRIVAL.error)) ? bootSequence() : null))
  .then(() => {
    started = true;
    drawNet();
    if (ARRIVAL?.kind === 'google') { googleArrival(ARRIVAL); drawAccountButton(); return; }
    if (ARRIVAL?.kind === 'recovery') {
      history.replaceState(null, '', location.pathname + '#/accesso'); // via ?nuova-password e i token dall'indirizzo
      renderNewPassword(ARRIVAL); drawAccountButton(); return;
    }
    if (ARRIVAL) {
      history.replaceState(null, '', location.pathname + '#/accesso'); // via ?confermato e i token dall'indirizzo
      renderArrival(ARRIVAL);
      drawAccountButton();
      return;
    }
    if (!location.hash) history.replaceState(null, '', '#/');
    route();
    drawAccountButton();
    if (!signedIn()) { if (newsSeen() == null) markNewsSeen(); } // chi arriva adesso non ha niente da recuperare
    else setTimeout(showNews, 900); // dopo la libreria, che si vede prima
    // anche la prima pagina ha il suo numero, così tornandoci si ritrova la posizione
    if (entryId() == null) history.replaceState({ ...(history.state || {}), i: newEntryId() }, '');
    curEntry = entryId();
    warmFonts();
    if (signedIn()) setTimeout(refreshItalian, 2500);
  });

// Il titolo originale (giapponese, coreano, cinese) usa un carattere di sistema che il browser carica solo
// la prima volta che serve: succedeva aprendo la prima scheda, a metà animazione. Lo si carica prima, a pagina ferma.
function warmFonts() {
  const run = () => {
    const w = document.createElement('p');
    w.className = 'alt-t'; w.setAttribute('aria-hidden', 'true');
    w.textContent = 'まんがのタイトル 漫画 漫畫 만화';
    w.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden';
    document.body.append(w); w.offsetWidth; w.remove();
  };
  if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 3000 }); else setTimeout(run, 1500);
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // al primo avvio il service worker prende il controllo senza che serva riavviare: solo un cambio successivo è un aggiornamento
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) showUpdate(); had = true; });
  addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { swReg = r; updAt = Date.now(); }).catch(() => {}));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setInterval(() => { if (document.visibilityState === 'visible') checkUpdate(); }, 30 * 60e3);
}
