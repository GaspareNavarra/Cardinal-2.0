// Cardinal: fotocamera: codice a barre ISBN.
import { $, $$, FIELDS, FORMAT, MOTION, esc, readJSON } from './core.js';
import { DB, Sync, save } from './state.js';
import { titleOf, totalOf, volWord } from './util.js';
import { NSFW, libList } from './nsfw.js';
import { Q_DETAIL, Q_SEARCH, aniGet } from './anilist.js';
import { itOf } from './italia.js';
import { aniQuery, fromMedia, mdCover, mdFetch, mdFresh } from './mangadex.js';
import { ensureInLib, setVols } from './series.js';
import { ICON, scrollHint, updateTopStat } from './ui.js';
import { RANK, medalOf } from './library.js';
import { drawResults } from './search.js';
import { announceMedal } from './profile.js';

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
    const r = await fetch(`api/isbn?isbn=${isbn}`); if (r.status === 429) throw new Error('Troppi codici in poco tempo: aspetta un minuto e riprova.');
    if (!r.ok && r.status !== 404) throw new Error();
    info = await r.json();
  } catch (e) { if (/Troppi codici/.test(e.message)) throw e; throw new Error(navigator.onLine ? 'Non riesco a raggiungere il catalogo. Riprova tra poco.' : 'Senza connessione posso riconoscere solo i volumi già scansionati.'); }
  if (!info.found) return { isbn, from: 'catalog', info: null, volume: null, cands: [] };
  let cands = [], error = null;
  try { cands = await isbnCandidates(info); } catch (e) { error = e.message; }
  return { isbn, from: 'catalog', info, volume: info.volume, cands, error };
}

/** @type {any} */ let scan = null;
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

export function openScanner(from) {
  if (scan) return;
  const ov = document.createElement('div');
  ov.className = 'scan-view';
  scrollHint(ov);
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
