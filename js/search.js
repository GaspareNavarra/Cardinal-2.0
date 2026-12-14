// Cardinal: pagina Cerca.
import { $, $$, FIELDS, FORMAT, MOTION, STATUS, esc, readJSON } from './core.js';
import { DB, UID, save } from './state.js';
import { titleOf, volWord } from './util.js';
import { NSFW, aniAdult, aniKey18, libList } from './nsfw.js';
import { Q_SEARCH, aniFresh, aniGet } from './anilist.js';
import { aniQuery, fromMedia } from './mangadex.js';
import { ensureInLib } from './series.js';
import { ICON, toast, updateTopStat } from './ui.js';
import { afterPageChange, fadeIn, view } from './router.js';
import { openScanner } from './scanner.js';

/* ============================================================
   RICERCA
   ============================================================ */
export const searchState = { q: '', results: null, error: null, loading: false, genre: null };
let searchTimer, searchSeq = 0;

/* Quando non stai cercando niente la pagina propone qualcosa da scoprire:
   ricerche recenti (solo su questo dispositivo, per account), consigli di AniList partendo dall'ultima serie
   che hai aggiunto, le tendenze del momento e i generi. Ogni riga è una richiesta ad AniList tenuta in cache
   un giorno come le ricerche (chiavi che iniziano con §, così non si confondono con un titolo cercato). */
/** @type {[string, string][]} */
export const GENRES = [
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

export function renderSearch() {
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

export function drawResults() {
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
  const sig = res.map(r => r.id).join(',');
  if (box.dataset.sig !== sig) { box.dataset.sig = sig; fadeIn(box); } // risultati nuovi: entrano morbidi
  bindQuickAdd(box, res, drawResults);
}

/* ---------------- Da scoprire (pagina Cerca vuota) ---------------- */
// la serie da cui partono i consigli: l'ultima aggiunta in libreria
const recSeed = () => libList().filter(s => s.id > 0).sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))[0] || null;
export const discoverData = { trend: null, recs: null, recId: null, trendErr: false, recsErr: false };

// file che scorrono di lato: niente barra, una freccia per lato che fa scorrere di quasi una schermata.
// Le frecce spariscono all'inizio e alla fine; col dito si scorre come prima.
// Le misure si leggono solo nel ResizeObserver e negli eventi, mai subito dopo aver costruito la pagina.
export function arrowScroller(row) {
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

/* ---------------- Sorprendimi ----------------
   Richiesta dell'utente: una serie a caso dai generi che hai di più, con un'animazione da slot machine sulle
   copertine. Il genere si pesca pesando i volumi che hai; le serie arrivano dalle più popolari del genere
   (una pagina a caso tra le prime tre, dalla cache di AniList), senza quelle già in libreria. */
const Q_GENRE_P = `query ($g: String, $p: Int) { Page(page: $p, perPage: 30) { media(type: MANGA, genre: $g, sort: POPULARITY_DESC, isAdult: false, countryOfOrigin: JP) { ${FIELDS} } } }`;
let surprise = null, spinning = false; // surprise.adult: pescata in modalità +18, non si mostra in quella normale (e viceversa)
function favGenres() {
  const m = new Map();
  for (const s of libList()) for (const g of s.genres || []) m.set(g, (m.get(g) || 0) + (s.owned?.length || 1));
  const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 4);
  return top.length ? top : genresNow().slice(0, 4).map(([g]) => [g, 1]);
}
const pickWeighted = list => { let r = Math.random() * list.reduce((a, x) => a + x[1], 0); for (const x of list) if ((r -= x[1]) <= 0) return x[0]; return list[0][0]; };
function surpriseHTML() {
  const s = surprise?.adult === NSFW ? surprise.s : null;
  return `
    <div class="sz-reel" aria-hidden="true"><div class="sz-track">${s ? `<span class="sz-cv">${s.thumb ? `<img src="${esc(s.thumb)}" alt="">` : ''}</span>` : '<span class="sz-cv sz-q">?</span>'}</div></div>
    <div class="sz-t" aria-live="polite">
      ${s ? `<small>Perché ami il genere ${esc(genreName(surprise.g))}</small>
        <b>${esc(titleOf(s))}</b>
        <span class="sz-m">${esc([s.year, s.apiVolumes ? `${s.apiVolumes} ${volWord(s.apiVolumes)}` : STATUS[s.status]].filter(Boolean).join(', '))}</span>
        <div class="row"><a class="btn primary" href="#/manga/${s.id}">Apri</a>${DB.series[s.id] ? '<span class="sz-m">Ora è in libreria</span>' : `<button class="btn" type="button" id="sz-add">${ICON.plus}Aggiungi</button>`}<button class="btn ghost" type="button" id="sz-go">Un'altra</button></div>`
      : `<b>Non sai cosa leggere?</b><span class="sz-m">Una serie a caso dai generi che hai di più.</span><div class="row"><button class="btn primary" type="button" id="sz-go">Sorprendimi</button></div>`}
    </div>`;
}
function bindSurprise(sec) {
  $('#sz-go', sec)?.addEventListener('click', () => spinSurprise(sec));
  $('#sz-add', sec)?.addEventListener('click', () => {
    const s = surprise.s; ensureInLib(s); save(); updateTopStat();
    sec.innerHTML = surpriseHTML(); bindSurprise(sec);
    toast(`${titleOf(s)} aggiunto alla libreria`, { label: 'Segna i volumi', run: () => (location.hash = `#/manga/${s.id}`) });
  });
}
async function spinSurprise(sec) {
  if (spinning) return;
  spinning = true;
  const mode = NSFW;
  const btn = $('#sz-go', sec); if (btn) btn.disabled = true;
  const reel = $('.sz-track', sec);
  // mentre arriva la risposta le copertine già note girano
  reel.classList.add('spin');
  let pool = [], g = null;
  try {
    for (let tries = 0; tries < 4 && !pool.length; tries++) {
      g = pickWeighted(favGenres());
      const p = 1 + ((Math.random() * 3) | 0);
      const { data } = await aniQuery('search', aniKey18(`§genre:${g}:p${p}`), aniAdult(Q_GENRE_P, true), { g, p });
      pool = data.Page.media.map(fromMedia).filter(s => !DB.series[s.id] && s.thumb);
    }
  } catch { pool = []; }
  if (!pool.length || !sec.isConnected || NSFW !== mode) {
    spinning = false; reel.classList.remove('spin'); if (btn) btn.disabled = false;
    if (sec.isConnected && NSFW === mode) toast('Non riesco a pescare una serie adesso. Riprova più tardi.');
    return;
  }
  const pick = pool[(Math.random() * pool.length) | 0];
  const faces = [...pool.filter(s => s !== pick).sort(() => Math.random() - .5).slice(0, 13), pick];
  reel.classList.remove('spin');
  reel.innerHTML = faces.map(s => `<span class="sz-cv"><img src="${esc(s.thumb)}" alt="" decoding="async"></span>`).join('');
  surprise = { s: pick, g, adult: mode };
  const land = () => { spinning = false; if (!sec.isConnected) return; sec.innerHTML = surpriseHTML(); bindSurprise(sec); };
  if (!MOTION) { land(); return; }
  const h = reel.firstElementChild.getBoundingClientRect().height;
  const a = reel.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-(faces.length - 1) * h}px)` }],
    { duration: 1900, easing: 'cubic-bezier(.12, .7, .2, 1)', fill: 'forwards' });
  a.finished.then(() => { navigator.vibrate?.(20); land(); }, land);
}

function drawDiscover(on) {
  const box = $('#discover'); if (!box) return;
  box.hidden = !on;
  if (!on) { box.innerHTML = ''; return; }
  const busy = new Set([...$$('.strip[aria-busy]', box)].map(s => s.id)); // strisce ancora in caricamento
  const recent = recentQs(), seed = recSeed();
  const recs = discoverData.recId === seed?.id ? discoverData.recs : null;
  const strip = (id, title, list, err, note = '') => `
    <section class="dsc-sec" aria-labelledby="${id}-h">
      <div class="dsc-head"><h2 class="h-sec" id="${id}-h">${title}</h2>${note}</div>
      ${err ? `<p class="hint">Non riesco a caricarli adesso. Riprova più tardi.</p>`
        : `<div class="strip" id="${id}" ${list ? '' : 'aria-busy="true"'}>${list ? list.map(cardHTML).join('') : skeletonCards(6)}</div>`}
    </section>`;
  box.innerHTML = `
    <section class="dsc-sec sz-sec glass" id="dsc-surprise" aria-label="Sorprendimi">${surpriseHTML()}</section>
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
  bindSurprise($('#dsc-surprise', box));
  if (discoverData.trend) bindQuickAdd($('#dsc-trend', box), discoverData.trend, () => drawDiscover(true));
  if (recs?.length) bindQuickAdd($('#dsc-recs', box), recs, () => drawDiscover(true));
  $$('.strip', box).forEach(arrowScroller);
  $$('.strip:not([aria-busy])', box).forEach(s => busy.has(s.id) && fadeIn(s)); // arrivate adesso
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
