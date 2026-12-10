// Cardinal: novità e aggiornamenti dell'app.
import { $, esc } from './core.js';
import { persist, signedIn } from './state.js';
import { NSFW } from './nsfw.js';
import { ICON, scrollHint, softDialog } from './ui.js';
import { view } from './router.js';
import { backButton, bindBack } from './detail.js';
import { NEWS } from '../news.js';

/* ---------------- Novità e aggiornamenti ----------------
   Le novità stanno in news.js. All'apertura, se dall'ultima volta è uscita una versione nuova, un pannello elenca
   cosa è cambiato (una volta per dispositivo, `cardinal-news` = "versione:punti" dell'ultimo blocco visto); in Sistema › Novità
   ci sono tutte. Un blocco per giorno: se nello stesso giorno se ne aggiungono altri punti, il blocco ricompare intero.
   Chi entra per la prima volta (pagina di accesso o benvenuto) non le vede: le segna già viste. */
const NEWS_KEY = 'cardinal-news';
export const newsDate = d => new Date(d + 'T12:00').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
export const newsSeen = () => { try { return localStorage.getItem(NEWS_KEY); } catch { return null; } };
const newsKey = n => `${n.v}:${n.items.length}`;
export const markNewsSeen = () => { try { localStorage.setItem(NEWS_KEY, newsKey(NEWS[0])); } catch {} };
const newsHTML = n => `
  <p class="nw-ver"><span class="nw-v mono">${esc(n.v)}</span><span>${newsDate(n.date)}</span></p>
  <ul class="nw-list">${n.items.map(([t, d]) => `<li><b>${esc(t)}</b><span>${esc(d)}</span></li>`).join('')}</ul>`;

export function showNews() {
  const seen = newsSeen();
  if (seen === newsKey(NEWS[0]) || !signedIn() || NSFW) return;
  const i = NEWS.findIndex(n => n.v === String(seen).split(':')[0]); // anche il vecchio formato, solo versione
  // i === 0: stesso blocco ma con punti nuovi → di nuovo, intero
  const fresh = i > 0 ? NEWS.slice(0, i) : NEWS.slice(0, 1); // mai viste (o versione sconosciuta): solo l'ultima
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg news-dlg';
  dlg.setAttribute('aria-labelledby', 'nw-h');
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="nw-h">Novità di Cardinal</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <div class="nw-scroll">${fresh.map(newsHTML).join('')}</div>
      <div class="row sh-acts"><button class="btn primary" value="ok">Ho capito</button></div>
      <p class="hint">Per rileggerle quando vuoi: <a href="#/novita">Sistema › Novità</a>.</p>
    </form>`;
  document.body.append(dlg);
  $('a', dlg).addEventListener('click', () => dlg.close());
  scrollHint($('.nw-scroll', dlg));
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { markNewsSeen(); dlg.remove(); });
  softDialog(dlg).showModal();
}

export function renderNews() {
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
export function checkUpdate(force) {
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
  scrollHint(dlg.querySelector('.dl-in'));
  dlg.showModal();
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // al primo avvio il service worker prende il controllo senza che serva riavviare: solo un cambio successivo è un aggiornamento
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) showUpdate(); had = true; });
  addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => { swReg = r; updAt = Date.now(); }).catch(() => {}));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkUpdate(); });
  setInterval(() => { if (document.visibilityState === 'visible') checkUpdate(); }, 30 * 60e3);
}
