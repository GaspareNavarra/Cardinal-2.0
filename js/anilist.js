// Cardinal: AniList: richieste e cache.
import { API, DAY, FIELDS, readJSON } from './core.js';
import { afterPageChange } from './router.js';

/* ---------------- AniList ---------------- */

export const Q_SEARCH = `query ($q: String) { Page(page: 1, perPage: 30) { media(search: $q, type: MANGA, sort: SEARCH_MATCH, isAdult: false) { ${FIELDS} } } }`;
export const Q_DETAIL = `query ($id: Int) { Media(id: $id, type: MANGA) { ${FIELDS} endDate { year } description(asHtml: false) genres averageScore siteUrl
  staff(perPage: 8, sort: RELEVANCE) { edges { role node { name { full } } } } } }`;

export async function gql(query, variables) {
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
const ANI_TTL = { detail: 3 * DAY, search: DAY };
const ANI_MAX = { detail: 150, search: 60 };
const aniStore = (() => { const d = readJSON(ANI_KEY); return { detail: d?.detail || {}, search: d?.search || {} }; })();
export const aniKey = (kind, key) => (kind === 'search' ? String(key).trim().toLowerCase() : String(key));
export const aniGet = (kind, key) => aniStore[kind][aniKey(kind, key)] || null;
export const aniFresh = hit => hit && Date.now() - hit.at < ANI_TTL[hit.kind];
export function aniPut(kind, key, data) {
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
