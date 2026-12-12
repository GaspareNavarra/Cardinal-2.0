// Cardinal: modalità +18.
import { $, MOTION } from './core.js';
import { DB, save, settingsTouched, signedIn } from './state.js';
import { ICON, applySettings, softDialog, toast, updateTopStat } from './ui.js';
import { dropKept, navCount, page, route, view } from './router.js';
import { renderLibrary } from './library.js';
import { discoverData, searchState } from './search.js';
import { detail, setDetail } from './detail.js';

/* ---------------- Modalità +18 ----------------
   Una seconda libreria, per i manga per adulti, che non si vede: si apre tenendo premuto il logo (1,5 s).
   Le serie hanno adult: true (nei dati della serie, salvati online come il resto); ani18 = per adulti secondo AniList.
   La modalità vive solo in memoria: ogni apertura dell'app riparte in modalità normale.
   In modalità normale le serie +18 non compaiono da nessuna parte (libreria, numeri, profilo, obiettivi, liste, Cerca);
   in modalità +18 si vedono solo loro, o tutto insieme con "Unisci le librerie" (DB.settings.nsfwMerge).
   I link pubblici, il profilo e gli obiettivi contano sempre solo la libreria normale. */
export let NSFW = false;
export function resetNsfw() { if (NSFW) { NSFW = false; document.documentElement.classList.remove('nsfw'); } }
export const NSFW_RED = '#ff0022';
export const adultOf = s => !!(s?.adult || s?.ani18);
const shownNow = s => (NSFW ? adultOf(s) || !!DB.settings.nsfwMerge : !adultOf(s));
export const libList = () => Object.values(DB.series).filter(shownNow);
export const cleanList = () => Object.values(DB.series).filter(s => !adultOf(s));
// le richieste ad AniList: in modalità normale niente contenuti per adulti; in modalità +18 tendenze e generi solo per adulti
export const aniAdult = (q, only) => (NSFW ? q.replace('isAdult: false', only ? 'isAdult: true' : '').replace(/,\s*,/g, ',') : q);
export const aniKey18 = k => (NSFW ? `18:${k}` : k);

/* ---------------- Modalità +18: entrata, uscita, allarme ---------------- */
// Tenendo premuto il logo per 1,5 s (la scritta si riempie dal basso con un'onda): la prima volta chiede la maggiore età.
export function bindNsfwGesture() {
  const a = $('.top .brand'); if (!a) return;
  const word = $('.brand-word', a);
  let timer = null, fired = false, x0 = 0, y0 = 0, wave = null;
  // posizioni in px misurate sulla scritta (su iPhone con le em l'onda si fermava sotto la cima delle lettere):
  // a riposo l'onda sta sotto il testo, piena quando anche la cresta è sopra il bordo alto
  const pos = () => { const fs = parseFloat(getComputedStyle(word).fontSize) || 20, h = word.offsetHeight || fs * 1.5;
    return { REST: `0px ${h}px, 0px 0px`, FULL: `64px ${-Math.round(fs * .6)}px, 0px 0px` }; };
  let REST = '0px 1em, 0px 0px';
  // sul telefono iPhone "solleva" i link tenuti premuti (un rettangolo attorno al logo): durante la pressione il logo
  // non è un link; l'indirizzo torna al rilascio, prima del clic
  const href = a.getAttribute('href');
  const relink = () => { if (!a.hasAttribute('href')) a.setAttribute('href', href); };
  // l'onda torna giù da dove è arrivata
  const down = (delay = 0) => {
    if (!wave) return;
    const from = getComputedStyle(word).backgroundPosition; wave.cancel();
    wave = word.animate([{ backgroundPosition: from }, { backgroundPosition: REST }], { duration: 350, delay, easing: 'ease-out', fill: 'backwards' });
    const w = wave; w.finished.then(() => { if (wave === w) wave = null; }, () => {});
  };
  const stop = () => { relink(); if (!timer) return; clearTimeout(timer); timer = null; down(); };
  a.addEventListener('pointerdown', e => {
    if (!signedIn() || e.button > 0 || document.body.classList.contains('auth-page')) return;
    fired = false; x0 = e.clientX; y0 = e.clientY;
    a.style.setProperty('--wave', waveImage(NSFW ? DB.settings.accent : NSFW_RED)); // per uscire si riempie del tuo colore
    if (e.pointerType !== 'mouse') a.removeAttribute('href');
    wave?.cancel();
    const P = pos(); REST = P.REST;
    wave = word.animate([{ backgroundPosition: P.REST }, { backgroundPosition: P.FULL }], { duration: 1500, easing: 'linear', fill: 'forwards' });
    // piena fino in cima per un attimo, poi torna giù
    timer = setTimeout(() => { timer = null; fired = true; down(450); navigator.vibrate?.(60); nsfwRequest(); }, 1500);
  });
  ['pointerup', 'pointercancel'].forEach(ev => a.addEventListener(ev, stop));
  // si annulla spostando il dito (o il mouse) di più di qualche pixel, non per un'uscita "finta" del puntatore
  addEventListener('pointermove', e => { if (timer && Math.hypot(e.clientX - x0, e.clientY - y0) > 12) stop(); }, { passive: true });
  addEventListener('pointerup', stop);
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
  softDialog(dlg).showModal();
}

function setNsfw(on) {
  if (NSFW === on) return;
  NSFW = on;
  // ricerche e suggerimenti dell'altra modalità non valgono più
  Object.assign(searchState, { q: '', results: null, error: null, loading: false, genre: null });
  Object.assign(discoverData, { trend: null, recs: null, recId: null, trendErr: false, recsErr: false });
  const was = detail; setDetail(null); dropKept();
  // colore, numeri e gettone: cambiare l'accento ricalcola lo stile di tutta la pagina (centinaia di dorsi),
  // quindi nei cambi di pagina si fa dopo aver tolto il contenuto vecchio (softSwap), non subito
  const look = () => { document.documentElement.classList.toggle('nsfw', on); applySettings(); updateTopStat(); drawNsfwExit(); };
  if (on) { alarm(); stamp(); }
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

// l'allarme: lo schermo lo sfondo si accende di rosso come un neon, tre impulsi lenti e si spegne piano (4,4 s, tenue, dietro a tutto); con "riduci movimento" cambia solo il colore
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

/* Il divieto (idea dell'utente): entrando, al centro dello schermo compare un cartello rosso con "+18", il resto va in
   ombra; dopo un attimo il cartello si rimpicciolisce e vola sul mini divieto della testata, l'ombra sparisce e l'app
   torna usabile. Un tocco sull'ombra lo manda via subito. Solo transform e opacity; niente con "riduci movimento". */
function stamp() {
  if (!MOTION) return;
  $('.n18-stamp')?.remove();
  const ov = document.createElement('div');
  ov.className = 'n18-stamp'; ov.setAttribute('aria-hidden', 'true');
  ov.innerHTML = '<div class="n18-shade"></div><div class="n18-sign"><span>+18</span></div>';
  document.body.append(ov);
  const shade = ov.firstChild, sign = ov.lastChild;
  shade.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out', fill: 'forwards' });
  sign.animate([
    { opacity: 0, transform: 'scale(1.7)' },
    { opacity: 1, transform: 'scale(.94)', offset: .7 },
    { opacity: 1, transform: 'scale(1)' },
  ], { duration: 560, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'forwards' });
  let gone = false;
  const away = () => {
    if (gone || !ov.isConnected) return;
    gone = true; clearTimeout(timer);
    ov.style.pointerEvents = 'none';
    // il mini divieto c'è già (in Sistema e nella scheda subito, altrove appena la pagina si ridisegna): si misura adesso
    const b = $('#nsfw-exit'), mini = b?.querySelector('.n18-sign'), r = sign.getBoundingClientRect();
    let to = 'translateY(-30vh) scale(.1)';
    if (b && mini) {
      const t = mini.getBoundingClientRect();
      to = `translate(${(t.left + t.width / 2 - (r.left + r.width / 2)).toFixed(1)}px, ${(t.top + t.height / 2 - (r.top + r.height / 2)).toFixed(1)}px) scale(${(t.height / r.height).toFixed(3)})`;
      b.style.opacity = '0';
    }
    shade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 620, easing: 'ease-in-out', fill: 'forwards' });
    sign.animate([{ opacity: 1, transform: 'none' }, { opacity: mini ? 1 : 0, transform: to }], { duration: 720, easing: 'cubic-bezier(.6, 0, .2, 1)', fill: 'forwards' })
      .finished.catch(() => {}).then(() => {
        ov.remove();
        if (!mini) return;
        b.style.opacity = '';
        b.animate([{ transform: 'scale(1.4)' }, { transform: 'scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
      });
  };
  const timer = setTimeout(away, 1500);
  ov.addEventListener('pointerdown', away);
}

// in modalità +18 in testata c'è il mini divieto "+18" (lo stesso cartello dell'ingresso, piccolo: idea dell'utente):
// segna la modalità e, toccato, la chiude
function drawNsfwExit() {
  let b = $('#nsfw-exit');
  if (!NSFW) { b?.remove(); return; }
  if (b) return;
  b = document.createElement('button');
  b.type = 'button'; b.id = 'nsfw-exit'; b.className = 'nsfw-exit';
  b.innerHTML = '<span class="n18-sign" aria-hidden="true"><span>+18</span></span>';
  b.title = 'Esci dalla modalità +18';
  b.setAttribute('aria-label', 'Modalità +18 attiva: tocca per uscire');
  b.addEventListener('click', () => setNsfw(false));
  // durante il cartello dell'ingresso resta nascosto: compare quando il cartello ci atterra sopra (stamp)
  if ($('.n18-stamp')) b.style.opacity = '0';
  $('.top-right')?.prepend(b);
}

// la scheda "Modalità +18" in Sistema
export const nsfwCardHTML = () => `
      <div class="sys-card glass nsfw-card">
        <h2>Modalità +18</h2>
        <label class="switch"><span>Unisci le librerie<small>In questa modalità vedi anche la libreria normale. Quella normale resta sempre senza serie +18</small></span><input type="checkbox" id="s-merge" ${DB.settings.nsfwMerge ? 'checked' : ''}></label>
        <p class="hint">Il colore rosso vale solo in questa modalità: uscendo torna il tuo. Le serie +18 non entrano mai nel profilo, negli obiettivi e nei link pubblici.</p>
        <button class="btn" type="button" id="s-exit18">Esci dalla modalità +18</button>
      </div>`;
export function bindNsfwCard() {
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

export function bindMerge() {
  $('#nsfw-merge')?.addEventListener('click', () => {
    DB.settings.nsfwMerge = !DB.settings.nsfwMerge; settingsTouched(); save();
    dropKept();
    softSwap(() => { updateTopStat(); renderLibrary(); });
    toast(DB.settings.nsfwMerge ? 'Librerie unite: qui vedi anche quella normale' : 'Qui vedi solo la libreria +18');
  });
}
