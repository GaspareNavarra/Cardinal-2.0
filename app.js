// Cardinal: archivio personale dei manga, volume per volume.
// Dati delle serie da AniList (GraphQL pubblico, niente chiave). Tutto il resto in localStorage.

const KEY = 'cardinal-v1';
const API = 'https://graphql.anilist.co';
const MOTION = !matchMedia('(prefers-reduced-motion: reduce)').matches;

const DEFAULTS = { accent: '#9D8CFF', glass: 0.5, blur: 16, depth: 0.6, scan: true, boot: true, titles: 'english', faceOut: true, spineArt: true };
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

/* ---------------- Stato ---------------- */
let DB = load();
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && d.series) return { series: d.series, settings: { ...DEFAULTS, ...d.settings } };
  } catch {}
  return { series: {}, settings: { ...DEFAULTS } };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(DB)); }
  catch { toast('Non riesco a salvare: lo spazio del browser è pieno. Esporta un backup da Sistema.'); }
}

/* ---------------- Utilità ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cssUrl = u => u ? `url("${String(u).replace(/["\\\n]/g, '')}")` : 'none';
const hash = n => { let x = Number(n) || 0; x = ((x >>> 16) ^ x) * 0x45d9f3b; return ((x >>> 16) ^ x) >>> 0; };

const titleOf = s => (DB.settings.titles === 'english' ? (s.titleEnglish || s.titleRomaji) : (s.titleRomaji || s.titleEnglish)) || s.titleNative || 'Senza titolo';
const altTitleOf = s => (DB.settings.titles === 'english' ? s.titleRomaji : s.titleEnglish);
const totalOf = s => s.totalOverride ?? s.apiVolumes ?? null;
const ownedOf = id => DB.series[id]?.owned || [];
const slotsOf = s => Math.max(totalOf(s) || 0, ...(s.owned?.length ? s.owned : [0]));
const volWord = n => (n === 1 ? 'volume' : 'volumi');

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
const FIELDS = `id title { romaji english native } format status volumes chapters startDate { year } coverImage { large extraLarge color }`;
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
  if (r.status === 429) throw new Error('Troppe richieste ad AniList. Aspetta un minuto e riprova.');
  const j = await r.json().catch(() => null);
  if (!r.ok || !j || j.errors) throw new Error(j?.errors?.[0]?.message ? `AniList: ${j.errors[0].message}` : `AniList ha risposto con errore ${r.status}.`);
  return j.data;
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
    DB.series[s.id] = { ...s, owned: [], totalOverride: null, addedAt: Date.now() };
    return true;
  }
  return false;
}
function mergeInfo(s) {
  const cur = DB.series[s.id]; if (!cur) return;
  for (const [k, v] of Object.entries(s)) if (v !== undefined) cur[k] = v;
}
function setOwned(id, list) {
  DB.series[id].owned = [...new Set(list)].filter(n => n > 0).sort((a, b) => a - b);
  DB.series[id].updatedAt = Date.now();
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
const view = $('#view');
let toastTimer;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (action ? ` <button type="button">${esc(action.label)}</button>` : '');
  if (action) t.querySelector('button').onclick = () => { action.run(); t.classList.remove('show'); };
  t.style.pointerEvents = action ? 'auto' : 'none';
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), action ? 5000 : 2400);
}

function updateTopStat() {
  const list = Object.values(DB.series);
  const vols = list.reduce((n, s) => n + (s.owned?.length || 0), 0);
  $('#top-stat').innerHTML = list.length
    ? `<b>${list.length}</b> serie<br><b>${vols}</b> ${volWord(vols)}`
    : 'archivio vuoto';
}

function applySettings() {
  const st = DB.settings, r = document.documentElement.style;
  r.setProperty('--accent', st.accent);
  r.setProperty('--on-accent', luminance(st.accent) > .28 ? '#0A0B1A' : '#F4F3FF');
  r.setProperty('--glass-a', st.glass);
  r.setProperty('--blur', st.blur + 'px');
  r.setProperty('--depth', st.depth);
  document.body.classList.toggle('scan', !!st.scan);
}

const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};

/* ---------------- Router ---------------- */
let navCount = 0;
function route() {
  const [, a = '', b] = (location.hash.slice(1) || '/').split('/');
  $$('.nav a').forEach(l => l.toggleAttribute('aria-current', l.dataset.nav === (a === 'manga' ? '' : a)));
  $$('.nav a').forEach(l => l.hasAttribute('aria-current') && l.setAttribute('aria-current', 'page'));
  if (a === 'cerca') renderSearch();
  else if (a === 'manga' && b) renderDetail(Number(b));
  else if (a === 'sistema') renderSettings();
  else renderLibrary();
  navCount++;
}
addEventListener('hashchange', () => { route(); if (!location.hash.startsWith('#/cerca')) scrollTo(0, 0); view.focus({ preventScroll: true }); });

/* ============================================================
   LIBRERIA
   ============================================================ */
let libUI = { filter: '', sort: 'recent' };
let shelvesEntered = false;

const spineH = s => 118 + (hash(s.id) % 6) * 8; // ogni serie ha la sua altezza, come i formati reali

// Dorsi illustrati: ogni dorso mostra la sua fetta della copertina, così la fila ricompone il disegno.
// Le posizioni sono in percentuale, quindi restano allineate anche quando i dorsi si stringono su mobile.
function sliceOf(n, w, h, i) {
  if (n * w * 1.5 >= h) return { size: `${n * 100}% auto`, x: n > 1 ? ((i - 1) / (n - 1)) * 100 : 50 };
  const imgW = h / 1.5;
  return { size: 'auto 100%', x: (((imgW - n * w) / 2 + (i - 1) * w) / (imgW - w)) * 100 };
}

function spinesHTML(s) {
  const owned = new Set(s.owned || []);
  const n = slotsOf(s);
  const w = n <= 12 ? 28 : n <= 24 ? 22 : n <= 48 ? 14 : n <= 90 ? 9 : 6;
  const cls = w < 20 ? (w < 12 ? ' thin hair' : ' thin') : '';
  const art = DB.settings.spineArt && s.cover;
  const title = esc(titleOf(s));
  const h = spineH(s);
  let html = '';
  for (let i = 1; i <= n; i++) {
    const on = owned.has(i);
    let st = `--w:${w}px;--i:${i - 1}`;
    if (on && art) { const sl = sliceOf(n, w, h, i); st += `;--bgs:${sl.size};--x:${sl.x.toFixed(2)}%`; }
    html += `<span class="spine${on ? (art ? ' art' : '') : ' ghost'}${cls}" style="${st}">${on && !cls && !art ? `<b class="sp-t">${title}</b>` : ''}<i class="sp-n">${i}</i></span>`;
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

function renderLibrary() {
  const all = Object.values(DB.series);
  const vols = all.reduce((n, s) => n + s.owned.length, 0);

  if (!all.length) {
    view.innerHTML = `
      <section class="lib">
        <div class="lib-head"><div><h1 class="h-title">Libreria</h1></div></div>
        <div class="empty glass">
          <div class="ghost-row" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<span class="spine ghost" style="--h:${70 + i * 9}px;--w:24px"><i class="sp-n">${i}</i></span>`).join('')}</div>
          <h2>Gli scaffali sono vuoti</h2>
          <p>Cerca un manga e segna i volumi che hai già, anche se sono sparsi: l'1, il 2, l'8 e il 12 vanno benissimo.</p>
          <a class="btn primary" href="#/cerca">Cerca un manga</a>
        </div>
      </section>`;
    return;
  }

  view.innerHTML = `
    <section class="lib">
      <div class="lib-head">
        <div>
          <h1 class="h-title">Libreria</h1>
          <p class="sub">${all.length} serie e ${vols} ${volWord(vols)} sugli scaffali</p>
        </div>
        <div class="lib-view seg glass" role="group" aria-label="Aspetto dello scaffale">
          <button type="button" data-look="art" aria-pressed="${DB.settings.faceOut && DB.settings.spineArt}">Con copertine</button>
          <button type="button" data-look="plain" aria-pressed="${!DB.settings.faceOut && !DB.settings.spineArt}">Solo dorsi</button>
        </div>
        <div class="lib-tools glass" role="search">
          <input class="field" id="lib-filter" type="search" placeholder="Filtra per titolo" value="${esc(libUI.filter)}" aria-label="Filtra la libreria per titolo">
          <select class="field" id="lib-sort" aria-label="Ordina">
            <option value="recent">Aggiunti di recente</option>
            <option value="alpha">Ordine alfabetico</option>
            <option value="complete">Più completi</option>
            <option value="missing">Più volumi mancanti</option>
          </select>
        </div>
      </div>
      <div class="shelves" id="shelves"></div>
    </section>`;
  $('#lib-sort').value = libUI.sort;
  $('#lib-filter').addEventListener('input', e => { libUI.filter = e.target.value; drawShelves(); });
  $('#lib-sort').addEventListener('change', e => { libUI.sort = e.target.value; drawShelves(); });
  $$('[data-look]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.look === 'art';
    DB.settings.faceOut = on; DB.settings.spineArt = on; save();
    $$('[data-look]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    drawShelves();
  }));
  drawShelves();
}

function drawShelves() {
  const q = libUI.filter.trim().toLowerCase();
  let list = Object.values(DB.series).filter(s => !q || [s.titleEnglish, s.titleRomaji, s.titleNative].some(t => t && t.toLowerCase().includes(q)));
  const ratio = s => s.owned.length / (slotsOf(s) || 1);
  const sorters = {
    recent: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    alpha: (a, b) => titleOf(a).localeCompare(titleOf(b), 'it'),
    complete: (a, b) => ratio(b) - ratio(a) || b.owned.length - a.owned.length,
    missing: (a, b) => (slotsOf(b) - b.owned.length) - (slotsOf(a) - a.owned.length),
  };
  list.sort(sorters[libUI.sort]);

  const box = $('#shelves');
  if (!list.length) {
    box.innerHTML = `<p class="sub" style="padding:20px 0">Nessuna serie contiene “${esc(libUI.filter)}”.</p>`;
    return;
  }
  box.innerHTML = list.map((s, k) => {
    const total = totalOf(s);
    const count = total ? `${s.owned.length}/${total}` : `${s.owned.length}`;
    const label = `${titleOf(s)}: ${s.owned.length} ${volWord(s.owned.length)}${total ? ` su ${total}` : ''}`;
    return `<a class="run" href="#/manga/${s.id}" style="${runStyle(s, k)}" aria-label="${esc(label)}" title="${esc(titleOf(s))}">
      <span class="spines">${faceHTML(s)}${spinesHTML(s) || `<span class="spine ghost" style="--w:22px"><i class="sp-n">?</i></span>`}</span>
      <span class="tag"><span class="tag-t">${esc(titleOf(s))}</span><span class="tag-n mono">${count}</span></span>
    </a>`;
  }).join('');
  if (!shelvesEntered && MOTION) {
    box.classList.add('enter');
    setTimeout(() => box.classList.remove('enter'), 600 + list.length * 70 + 600);
  }
  shelvesEntered = true;
}

/* ============================================================
   RICERCA
   ============================================================ */
const searchState = { q: '', results: null, error: null, loading: false };
let searchTimer, searchSeq = 0;

function renderSearch() {
  view.innerHTML = `
    <section class="search">
      <h1 class="h-title" style="margin-top:18px">Cerca</h1>
      <form class="prompt glass" role="search" id="search-form">
        <span class="ps mono" aria-hidden="true">system call: cerca &gt;</span>
        <input id="q" type="search" autocomplete="off" spellcheck="false" placeholder="titolo del manga" value="${esc(searchState.q)}" aria-label="Titolo del manga">
      </form>
      <p class="status mono" id="search-status" role="status"></p>
      <div class="results" id="results"></div>
    </section>`;
  const input = $('#q');
  input.addEventListener('input', () => {
    searchState.q = input.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(runSearch, 450);
  });
  $('#search-form').addEventListener('submit', e => { e.preventDefault(); clearTimeout(searchTimer); runSearch(); input.blur(); });
  drawResults();
  if (!searchState.results) setTimeout(() => input.focus(), 60);
}

async function runSearch() {
  const q = searchState.q.trim();
  if (q.length < 2) { searchState.results = null; searchState.error = null; drawResults(); return; }
  const seq = ++searchSeq;
  searchState.loading = true; searchState.error = null; drawResults();
  try {
    const d = await gql(Q_SEARCH, { q });
    if (seq !== searchSeq) return;
    searchState.results = d.Page.media.map(fromMedia);
  } catch (e) {
    if (seq !== searchSeq) return;
    searchState.error = e.message;
  }
  searchState.loading = false;
  drawResults();
}

function drawResults() {
  const st = $('#search-status'), box = $('#results');
  if (!st) return;
  st.classList.toggle('err', !!searchState.error);
  if (searchState.error) { st.textContent = searchState.error; box.innerHTML = ''; return; }
  if (searchState.loading) {
    st.innerHTML = '<span class="cur">interrogo l\'archivio di AniList</span>';
    if (!searchState.results) box.innerHTML = Array.from({ length: 8 }, () => '<div class="card glass"><div class="cv skeleton"></div><div class="card-body"><span class="card-m">&nbsp;</span></div></div>').join('');
    return;
  }
  if (!searchState.results) { st.textContent = 'Scrivi un titolo: originale, inglese o giapponese.'; box.innerHTML = ''; return; }
  const res = searchState.results;
  if (!res.length) { st.textContent = `Nessun manga trovato per “${searchState.q.trim()}”. Prova con il titolo originale o inglese.`; box.innerHTML = ''; return; }
  st.textContent = `${res.length} ${res.length === 1 ? 'risultato' : 'risultati'}`;
  box.innerHTML = res.map(s => {
    const inLib = DB.series[s.id];
    const meta = [s.year, s.apiVolumes ? `${s.apiVolumes} ${volWord(s.apiVolumes)}` : STATUS[s.status], FORMAT[s.format] && s.format !== 'MANGA' ? FORMAT[s.format] : null].filter(Boolean).join(', ');
    return `<a class="card glass" href="#/manga/${s.id}">
      <div class="cv">${s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy">` : ''}</div>
      ${inLib ? `<span class="owned-badge">${inLib.owned.length} in libreria</span>` : `<button class="quick-add" type="button" data-add="${s.id}" aria-label="Aggiungi ${esc(titleOf(s))} alla libreria" title="Aggiungi alla libreria">${ICON.plus}</button>`}
      <div class="card-body"><span class="card-t">${esc(titleOf(s))}</span><span class="card-m">${esc(meta)}</span></div>
    </a>`;
  }).join('');
  $$('[data-add]', box).forEach(b => b.addEventListener('click', e => {
    e.preventDefault(); e.stopPropagation();
    const s = res.find(x => x.id === Number(b.dataset.add));
    ensureInLib(s); save(); updateTopStat(); drawResults();
    toast(`${titleOf(s)} aggiunto alla libreria`, { label: 'Segna i volumi', run: () => (location.hash = `#/manga/${s.id}`) });
  }));
}

/* ============================================================
   DETTAGLIO
   ============================================================ */
let detail = null; // { id, s, loading, error, expanded }

function renderDetail(id) {
  const cached = DB.series[id] || searchState.results?.find(r => r.id === id) || null;
  detail = { id, s: cached ? { ...cached } : null, loading: true, error: null, expanded: false };
  drawDetail();
  gql(Q_DETAIL, { id }).then(d => {
    if (!detail || detail.id !== id) return;
    const fresh = fromMedia(d.Media);
    if (DB.series[id]) { mergeInfo(fresh); save(); }
    detail.s = { ...(detail.s || {}), ...fresh, owned: ownedOf(id), totalOverride: DB.series[id]?.totalOverride ?? null };
    detail.loading = false; drawDetail();
  }).catch(e => {
    if (!detail || detail.id !== id) return;
    detail.loading = false; detail.error = e.message; drawDetail();
  });
}

function backButton() {
  const fromApp = navCount > 1 && history.length > 1;
  return `<a class="btn ghost back" href="#/" ${fromApp ? 'data-back' : ''}>${ICON.back}Indietro</a>`;
}

function drawDetail() {
  const { s, loading, error, id } = detail;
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
            <div><dt>Volumi pubblicati</dt><dd class="mono">${total ?? 'non noti'}</dd></div>
            <div><dt>Stato</dt><dd>${esc(STATUS[cur.status] || '—')}</dd></div>
            <div><dt>Anni</dt><dd class="mono">${esc(years)}</dd></div>
            ${cur.authors?.length ? `<div><dt>${cur.authors.length > 1 ? 'Autori' : 'Autore'}</dt><dd>${esc(cur.authors.join(', '))}</dd></div>` : ''}
            ${cur.format && cur.format !== 'MANGA' ? `<div><dt>Formato</dt><dd>${esc(FORMAT[cur.format] || cur.format)}</dd></div>` : ''}
          </dl>
          ${cur.genres?.length ? `<ul class="genres">${cur.genres.map(g => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
          <div class="d-actions">
            ${lib
              ? `<span class="btn" aria-disabled="true">${ICON.check}In libreria</span><button class="btn danger" type="button" id="remove">Rimuovi dalla libreria</button>`
              : `<button class="btn primary" type="button" id="add">${ICON.plus}Aggiungi alla libreria</button>`}
          </div>
          <section class="plot">
            <h2>Trama</h2>
            ${desc
              ? `<p class="desc ${detail.expanded ? '' : 'clamp'}" id="desc">${esc(desc)}</p>
                 <div class="plot-tools">
                   ${desc.length > 420 ? `<button class="btn ghost" type="button" id="more">${detail.expanded ? 'Mostra meno' : 'Leggi tutto'}</button>` : ''}
                   <a class="btn ghost" target="_blank" rel="noopener" href="https://translate.google.com/?sl=auto&tl=it&op=translate&text=${encodeURIComponent(desc.slice(0, 4500))}">Traduci in italiano ${ICON.ext}</a>
                   ${cur.url ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(cur.url)}">Apri su AniList ${ICON.ext}</a>` : ''}
                 </div>`
              : `<p class="status mono ${error ? 'err' : ''}">${loading ? '<span class="cur">recupero la trama</span>' : error ? esc(error) : 'AniList non ha una trama per questa serie.'}</p>`}
          </section>
        </div>
      </div>
      <section class="vol-panel glass" id="vol-panel" aria-labelledby="vol-h"></section>
    </article>`;
  bindBack();
  $('#add')?.addEventListener('click', () => { ensureInLib(cur); save(); updateTopStat(); drawDetail(); toast('Aggiunto alla libreria'); });
  $('#remove')?.addEventListener('click', () => {
    const backup = DB.series[id];
    delete DB.series[id]; save(); updateTopStat(); drawDetail();
    toast('Rimosso dalla libreria', { label: 'Annulla', run: () => { DB.series[id] = backup; save(); updateTopStat(); if (detail?.id === id) drawDetail(); } });
  });
  $('#more')?.addEventListener('click', () => { detail.expanded = !detail.expanded; drawDetail(); });
  drawVolumes();
}

function bindBack() {
  $('[data-back]')?.addEventListener('click', e => { e.preventDefault(); history.back(); });
}

function drawVolumes(focusN, popN) {
  const panel = $('#vol-panel'); if (!panel) return;
  const id = detail.id;
  const lib = DB.series[id];
  const cur = { ...detail.s, ...(lib || {}) };
  const owned = new Set(lib?.owned || []);
  const total = totalOf(cur);
  const slots = Math.max(total || 0, ...(owned.size ? owned : [0]));
  const fromApi = cur.totalOverride == null && cur.apiVolumes != null;

  let note = '';
  if (!total && !detail.loading) {
    note = cur.status === 'RELEASING' || cur.status === 'HIATUS'
      ? 'AniList non indica quanti volumi sono usciti per le serie in corso. Scrivi tu il numero qui sotto, oppure segna direttamente i volumi che hai.'
      : 'AniList non indica il numero di volumi di questa serie. Scrivi tu quanti sono, oppure segna direttamente i volumi che hai.';
  }

  let tiles = '';
  for (let i = 1; i <= slots; i++) {
    const on = owned.has(i);
    tiles += `<button type="button" class="vt${on ? ' on' : ''}${popN === i ? ' pop' : ''}" data-n="${i}" aria-pressed="${on}" aria-label="Volume ${i}${on ? ', lo hai' : ', non lo hai'}">${i}</button>`;
  }
  tiles += `<button type="button" class="vt add" id="vol-more" aria-label="Aggiungi il volume ${slots + 1} alla serie" title="Aggiungi il volume ${slots + 1}">+</button>`;

  const meter = slots && slots <= 200 ? `<div class="meter" aria-hidden="true">${Array.from({ length: slots }, (_, k) => `<i class="${owned.has(k + 1) ? 'on' : ''}"></i>`).join('')}</div>` : '';

  panel.innerHTML = `
    <div class="vol-head">
      <h2 class="h-sec" id="vol-h">I tuoi volumi</h2>
      <p class="vol-count"><b class="mono">${owned.size}</b> ${total ? `di ${total} ` : ''}${owned.size === 1 ? 'volume segnato' : 'volumi segnati'}</p>
    </div>
    ${meter}
    ${note ? `<p class="vol-note">${note}</p>` : ''}
    <div class="vol-grid" role="group" aria-label="Volumi: tocca per segnare quelli che hai">${tiles}</div>
    <div class="vol-tools">
      <form id="range-form">
        <label for="range">Segna più volumi insieme</label>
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
          ${cur.totalOverride != null && cur.apiVolumes != null ? `<button class="btn ghost" type="button" id="total-reset">Usa AniList (${cur.apiVolumes})</button>` : ''}
        </div>
        <p class="hint">${fromApi ? 'Dato di AniList. Cambialo se la tua edizione ne ha di più o di meno.' : cur.totalOverride != null ? 'Numero impostato da te.' : 'Puoi impostarlo tu.'}</p>
      </div>
      <div class="row" style="grid-column:1/-1">
        ${slots ? `<button class="btn" type="button" id="all">Segna tutti i ${slots}</button>` : ''}
        ${owned.size ? `<button class="btn ghost" type="button" id="none">Togli tutti</button>` : ''}
      </div>
    </div>`;

  const commit = (list, msg, n, pop) => {
    const added = ensureInLib(cur);
    setOwned(id, list);
    if (added) { drawDetail(); toast('Aggiunto alla libreria'); }
    else drawVolumes(n, pop);
    if (msg && !added) toast(msg);
  };

  $$('.vt[data-n]', panel).forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.n);
    const has = owned.has(n);
    const list = has ? [...owned].filter(x => x !== n) : [...owned, n];
    commit(list, null, n, has ? null : n);
  }));
  $('#vol-more').addEventListener('click', () => {
    const added = ensureInLib(cur);
    DB.series[id].totalOverride = slots + 1;
    save(); updateTopStat();
    if (added) drawDetail(); else drawVolumes();
    $('#vol-more')?.focus();
  });
  $('#range-form').addEventListener('submit', e => {
    e.preventDefault();
    const mode = e.submitter?.dataset.mode || 'add';
    const set = parseRange($('#range').value);
    if (!set) { toast('Scrivi i volumi così: 1-5, 8, 12'); $('#range').focus(); return; }
    const list = mode === 'add' ? [...owned, ...set] : [...owned].filter(x => !set.has(x));
    commit(list, mode === 'add' ? `${set.size} ${volWord(set.size)} ${set.size === 1 ? 'segnato' : 'segnati'}` : `${set.size} ${volWord(set.size)} ${set.size === 1 ? 'tolto' : 'tolti'}`);
  });
  $('#total').addEventListener('change', e => {
    const v = parseInt(e.target.value, 10);
    ensureInLib(cur);
    const s = DB.series[id];
    s.totalOverride = Number.isFinite(v) && v > 0 ? (v === s.apiVolumes ? null : Math.min(v, 999)) : null;
    save(); drawDetail();
  });
  $('#total-reset')?.addEventListener('click', () => { DB.series[id].totalOverride = null; save(); drawDetail(); });
  $('#all')?.addEventListener('click', () => commit(Array.from({ length: slots }, (_, k) => k + 1), `Tutti i ${slots} volumi segnati`));
  $('#none')?.addEventListener('click', () => {
    const prev = [...owned];
    setOwned(id, []); drawVolumes();
    toast('Volumi tolti', { label: 'Annulla', run: () => { setOwned(id, prev); if (detail?.id === id) drawVolumes(); } });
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
        <h2>Dati</h2>
        <p>La libreria vive solo su questo dispositivo. Esporta un backup ogni tanto: se cancelli i dati del browser, si perde.</p>
        <div class="row">
          <button class="btn primary" type="button" id="export">Esporta backup</button>
          <label class="btn" for="import-file">Importa backup</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
          <button class="btn danger" type="button" id="wipe">Svuota libreria</button>
        </div>
        <p class="hint">Dati delle serie e trame da AniList.co, in inglese.</p>
      </div>
    </section>`;

  const setOut = () => {
    const pct = (el) => ((el.value - el.min) / (el.max - el.min)) * 100 + '%';
    [['glass', v => Math.round(v * 100) + '%'], ['blur', v => v + 'px'], ['depth', v => Math.round(v * 100) + '%']].forEach(([k, f]) => {
      const el = $('#s-' + k); el.style.setProperty('--p', pct(el)); $('#o-' + k).textContent = f(+el.value);
    });
  };
  setOut();
  const commitSetting = (k, v, redraw) => { DB.settings[k] = v; save(); applySettings(); if (redraw) renderSettings(); else setOut(); };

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
  $('#s-art').addEventListener('change', e => commitSetting('spineArt', e.target.checked));
  $('#s-scan').addEventListener('change', e => commitSetting('scan', e.target.checked));
  $('#s-boot').addEventListener('change', e => commitSetting('boot', e.target.checked));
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
      DB = { series: d.series, settings: { ...DEFAULTS, ...d.settings } };
      save(); applySettings(); updateTopStat(); renderSettings();
      toast(`Backup importato: ${n} serie`);
    } catch { toast('Questo file non è un backup di Cardinal.'); }
    e.target.value = '';
  });
  $('#wipe').addEventListener('click', () => {
    const n = Object.keys(DB.series).length;
    if (!n) { toast('La libreria è già vuota'); return; }
    if (!confirm(`Svuotare la libreria? Togli ${n} serie e tutti i volumi segnati.`)) return;
    const backup = DB.series; DB.series = {}; save(); updateTopStat();
    toast('Libreria svuotata', { label: 'Annulla', run: () => { DB.series = backup; save(); updateTopStat(); } });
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
    const list = Object.values(DB.series);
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

applySettings();
updateTopStat();
bootSequence().then(() => { if (!location.hash) history.replaceState(null, '', '#/'); route(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
