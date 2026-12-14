// Cardinal: router, cambio pagina, libreria tenuta da parte, posizione di scorrimento.
import { $, $$, MOTION } from './core.js';
import { DB, LOOK_KEY, UID, signedIn, started } from './state.js';
import { NSFW } from './nsfw.js';
import { itOf } from './italia.js';
import { libUI, renderLibrary } from './library.js';
import { renderSearch } from './search.js';
import { detail, renderDetail } from './detail.js';
import { renderSettings } from './settings.js';
import { renderAuth, renderWelcome } from './account.js';
import { renderLists, renderShared } from './lists.js';
import { renderProfile } from './profile.js';
import { renderNews } from './updates.js';

export let view = $('#view'); // la pagina visibile (cambia quando la libreria resta da parte, vedi keepLibrary)

/* ---------------- La libreria resta da parte mentre guardi una scheda ----------------
   Aprendo una serie, la pagina della libreria non si butta: diventa invisibile (content-visibility: hidden,
   che conserva stile e impaginazione) e al ritorno ricompare così com'era. Ricostruire e reimpaginare
   centinaia di dorsi proprio mentre parte l'animazione la faceva andare a scatti, soprattutto sul telefono.
   Se nel frattempo è cambiato qualcosa che la libreria mostra (volumi segnati, sincronizzazione…) si ricostruisce. */
export let page = null, libKept = null; // libKept = { el, sig }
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
export function dropKept() { libKept?.el.remove(); libKept = null; }
export function restoreLibrary() {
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
export let navCount = 0;
export function route() {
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
  else if (a === 'profilo') renderProfile(b);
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
// dissolvenze: partenza e arrivo dolci (con PAGE_EASE quasi tutto il cambio avveniva nei primi 100 ms e sembrava uno scatto)
const SOFT_EASE = 'cubic-bezier(.33, .1, .25, 1)';
const PAGE_IN = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
// cambio pagina in due tempi (richiesta dell'utente: "lento e scenico"): prima sfuma la pagina vecchia, poi entra la nuova
const PAGE_OUT_MS = 320, PAGE_IN_MS = 560;
/* Su iPhone, ogni tanto, a fine animazione la pagina nuova restava non disegnata finché non si scorreva.
   Un ritocco minimo dell'opacità obbliga Safari a ridisegnarla; il timer di riserva chiude l'animazione
   anche se il browser non la dà mai per finita. */
const repaint = el => { if (!el?.isConnected) return; el.style.opacity = '.999'; requestAnimationFrame(() => { el.style.opacity = ''; }); };
let pageAnim = null, pageStop = null, pageRun = false;
// Prima pagina dopo l'avvio: entra come nei cambi pagina (dal basso, in dissolvenza), invece di comparire di colpo.
export function enterPage() {
  if (!MOTION || document.hidden) return;
  pageStop?.();
  const inn = view.animate(PAGE_IN, { duration: 700, easing: SOFT_EASE });
  const el = view;
  const stop = () => { inn.cancel(); clearTimeout(guard); repaint(el); if (pageStop === stop) { pageStop = null; pageAnim = null; } };
  const guard = setTimeout(() => { if (pageStop === stop) stop(); }, 700 + 500);
  pageStop = stop;
  pageAnim = inn.finished.catch(() => {}).then(() => { if (pageStop === stop) stop(); });
}
/* Cambi dentro la pagina, morbidi come i cambi pagina (richiesta dell'utente: niente comparse di colpo).
   fadeIn: un pezzo appena disegnato entra in dissolvenza. fadeSwap: il contenuto vecchio sfuma, poi entra il nuovo.
   fadeNew: ridisegna e fa entrare solo i pezzi che prima non c'erano (dati arrivati dalla rete); durante un cambio
   pagina non fa niente, ci pensa già l'animazione della pagina. Solo opacity: niente ricalcoli. */
/* Niente dissolvenze dentro una pagina che sta ancora entrando: su iPhone un'animazione di opacità dentro un'altra
   bloccava il disegno (la pagina nuova restava invisibile finché non si scorreva). Ci pensa già l'entrata della pagina. */
const entering = el => pageRun || (pageStop && view.contains(el));
export function fadeIn(el, ms = 420) {
  if (!MOTION || !el || document.hidden || entering(el)) return;
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ms, easing: SOFT_EASE });
}
// due fotogrammi: il contenuto nuovo viene impaginato e disegnato mentre è ancora trasparente, poi entra
// (partire subito faceva saltare i primi fotogrammi della dissolvenza, occupati dal disegno)
const painted = fn => requestAnimationFrame(() => requestAnimationFrame(fn));
const swaps = new WeakMap();
export function fadeSwap(el, run) {
  if (!MOTION || !el || document.hidden) { run(); return; }
  const token = {}; swaps.set(el, token);
  el.getAnimations().forEach(a => a.cancel());
  el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: SOFT_EASE, fill: 'forwards' }).finished.then(() => {
    if (swaps.get(el) !== token) return; // nel frattempo è partito un altro cambio: vince l'ultimo
    run(); // resta trasparente (fill: forwards) finché il nuovo non è disegnato
    painted(() => {
      if (swaps.get(el) !== token) return;
      el.getAnimations().forEach(a => a.cancel());
      if (el.isConnected) fadeIn(el);
    });
  }, () => {});
}
export function fadeNew(root, sels, run) {
  const had = pageRun || !MOTION ? null : sels.map(s => !!root.querySelector(s));
  run();
  if (had) sels.forEach((s, i) => { if (!had[i]) root.querySelectorAll(s).forEach(el => fadeIn(el)); });
}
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
  pageRun = true;
  try { run(); } finally { pageRun = false; }
  // copia ferma della pagina vecchia: i suoi nodi, ormai staccati, oppure un duplicato se sono ancora in pagina
  // (la libreria tenuta da parte aprendo una scheda)
  const ghost = document.createElement('main');
  ghost.className = 'page-ghost'; ghost.setAttribute('aria-hidden', 'true');
  ghost.style.cssText = `top:${box.top}px;left:${box.left}px;width:${box.width}px`;
  ghost.append(...kids.map(n => (n.isConnected ? n.cloneNode(true) : n)));
  document.body.append(ghost);
  // il libro: misure d'arrivo prima di far partire le animazioni (la pagina nuova si sposta mentre entra)
  /** @type {any} */ let fly = null; let target = null;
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
      // posizioni nella pagina, non sullo schermo: se scorri mentre vola, il libro va dove la copertina è davvero
      const sx = scrollX, sy = scrollY;
      const at = r => ({ left: r.left + sx + 'px', top: r.top + sy + 'px', width: r.width + 'px', height: r.height + 'px' });
      fly.anim = fly.animate([at(from), at(to)], { duration: PAGE_OUT_MS + PAGE_IN_MS - 80, easing: PAGE_EASE, fill: 'forwards' });
    }
  }
  const out = ghost.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(-6px)' }], { duration: PAGE_OUT_MS, easing: SOFT_EASE, fill: 'forwards' });
  // la nuova aspetta che la vecchia sia sparita (fill: backwards = invisibile nell'attesa)
  const inn = view.animate(PAGE_IN, { duration: PAGE_IN_MS, delay: PAGE_OUT_MS, easing: SOFT_EASE, fill: 'backwards' });
  const el = view;
  out.finished.then(() => ghost.remove(), () => {});
  const stop = () => {
    out.cancel(); ghost.remove(); inn.cancel(); clearTimeout(guard); repaint(el);
    if (fly) { fly.anim.cancel(); fly.remove(); }
    if (target) target.style.visibility = '';
    clearBook();
    if (pageStop === stop) { pageStop = null; pageAnim = null; }
  };
  pageStop = stop;
  const guard = setTimeout(() => { if (pageStop === stop) stop(); }, PAGE_OUT_MS + PAGE_IN_MS + 500);
  pageAnim = Promise.all([inn.finished, fly?.anim.finished]).catch(() => {}).then(() => { if (pageStop === stop) stop(); });
}
/* Immagini che arrivano dalla rete (copertine, risultati, scheda): restano trasparenti finché non sono pronte,
   poi entrano in dissolvenza, invece di comparire di colpo a pezzi. Solo nelle pagine e nei pannelli; non nella
   copia ferma della pagina vecchia. Il valore d'arrivo è quello del CSS (keyframe implicito: alcune sono velate). */
if (MOTION && 'MutationObserver' in window) {
  const shown = img => {
    img.classList.remove('img-wait');
    if (!document.hidden && img.naturalWidth && !entering(img)) img.animate([{ opacity: 0, offset: 0 }], { duration: 480, easing: SOFT_EASE });
  };
  const wait = img => {
    if (img.complete || img.classList.contains('img-wait') || !img.closest('main, dialog') || img.closest('.page-ghost')) return;
    img.classList.add('img-wait');
    img.addEventListener('load', () => shown(img), { once: true });
    img.addEventListener('error', () => img.classList.remove('img-wait'), { once: true });
  };
  new MutationObserver(list => {
    for (const m of list) for (const n of /** @type {any} */ (m.addedNodes)) {
      if (n.nodeType !== 1) continue;
      if (n.tagName === 'IMG') wait(n); else if (n.firstElementChild) n.querySelectorAll('img').forEach(wait);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
// lavori che ridisegnano la pagina (dati arrivati dalla rete…) aspettano la fine del cambio pagina
export const afterPageChange = () => pageAnim || Promise.resolve();
export const go = h => (location.hash === h ? route() : (location.hash = h));

/* ---------------- Box che cambiano dimensione: altezza animata e dissolvenza ----------------
   Quando un riquadro cresce o si accorcia (campo che compare, messaggio, cambio Li ho / Letti,
   modifica del profilo…) passa dalla vecchia alla nuova altezza con una breve dissolvenza.
   Non scatta cambiando pagina (gli elementi sono nuovi) né ridimensionando la finestra. */
const MORPH_SEL = '.gate-box, .vol-panel, .prof-head, .sys-card, .plot, .lib-tools';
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
export const newEntryId = () => Date.now() + Math.random();
export const entryId = () => history.state?.i ?? null;
let curEntry = entryId();
export function setCurEntry(v) { curEntry = v; }
addEventListener('scroll', () => { if (curEntry != null) scrollMem.set(curEntry, scrollY); }, { passive: true });
// la testata è fissa (con sticky, su iPhone la pagina si vedeva sopra e il menu perdeva le icone):
// la pagina le lascia il suo spazio con --top-h (0 quando è nascosta, nelle pagine di accesso)
{ const top = document.querySelector('.top');
  if (top) new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px')).observe(top); }
// profilo e sua modifica sono la stessa pagina: si passa dall'una all'altra sul posto, senza cambio pagina (richiesta dell'utente)
const PROF_RE = /^#\/profilo(\/modifica)?$/;
let lastHash = location.hash;
addEventListener('hashchange', () => {
  const prevHash = lastHash; lastHash = location.hash;
  if (!started) return;
  if (curEntry != null) scrollMem.set(curEntry, scrollY);
  let id = entryId();
  const back = id != null && scrollMem.has(id);
  if (id == null) { id = newEntryId(); history.replaceState({ ...(history.state || {}), i: id }, ''); }
  curEntry = id;
  if (PROF_RE.test(prevHash) && PROF_RE.test(location.hash) && prevHash !== location.hash && $('.prof-head', view)) { route(); return; }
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
