// Cardinal: archivio personale dei manga, volume per volume.
// Dati delle serie da AniList (GraphQL pubblico, niente chiave). Tutto il resto in localStorage.
// Il codice è diviso in moduli in js/ (uno per pagina o funzione); qui solo l'avvio.

import { flushErrors } from './js/errors.js'; // per primo: raccoglie anche gli errori al caricamento degli altri moduli
import './js/util.js';
import './js/anilist.js';
import './js/mangadex.js';
import './js/series.js';
import './js/library.js';
import './js/search.js';
import './js/scanner.js';
import './js/detail.js';
import './js/settings.js';
import './js/profile.js';
import './js/fx.js';
import './js/peek.js';
import { ARRIVAL, DEFAULTS } from './js/core.js';
import { DB, persist, setStarted, setSync, setSyncFailed, setSyncLoaded, signedIn, started, syncLoaded } from './js/state.js';
import { bindNsfwGesture } from './js/nsfw.js';
import { refreshItalian } from './js/italia.js';
import { applySettings } from './js/ui.js';
import { enterPage, entryId, newEntryId, route, setCurEntry } from './js/router.js';
import { drawAccountButton, drawNet, onRemoteChange, onSyncState, renderArrival, renderAuth, renderNewPassword } from './js/account.js';
import { shareData } from './js/lists.js';
import { bootSequence, googleArrival } from './js/boot.js';
import { markNewsSeen, newsSeen, showNews } from './js/updates.js';

applySettings();
bindNsfwGesture();
// niente zoom con due dita: Safari su iPhone ignora user-scalable=no (il ritaglio delle immagini usa i pointer event, non questi)
for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });

setSyncLoaded(import('./sync.js').then(async m => {
  setSync(m);
  m.onState(onSyncState);
  await m.init({
    db: () => DB,
    persist,
    setSettings: (data, ts) => { DB.settings = { ...DEFAULTS, ...data }; DB.settingsAt = ts; },
    onRemoteChange,
    shareData,
  });
  setTimeout(flushErrors, 5000); // errori rimasti in coda dall'ultima volta (anche di prima dell'accesso)
  if (started && !signedIn() && location.hash.startsWith('#/accesso')) renderAuth(); // la pagina di accesso era già aperta ad aspettare
}).catch(() => { setSyncFailed(true); if (started && location.hash.startsWith('#/accesso')) renderAuth(); }));

// Si parte solo dopo aver capito se c'è un account: senza, l'unica pagina è quella di accesso.
// Senza una sessione salvata (chi apre il link per la prima volta) non c'è niente da aspettare: il benvenuto si vede subito.
const noSession = (() => { try { return !ARRIVAL && !localStorage.getItem('cardinal-auth'); } catch { return false; } })();
Promise.race([syncLoaded, new Promise(r => setTimeout(r, noSession ? 0 : 6000))])
  .then(() => (signedIn() && (!ARRIVAL || (ARRIVAL.kind === 'google' && !ARRIVAL.error)) ? bootSequence() : null))
  .then(() => {
    setStarted(true);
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
    enterPage();
    drawAccountButton();
    if (!signedIn()) { if (newsSeen() == null) markNewsSeen(); } // chi arriva adesso non ha niente da recuperare
    else setTimeout(showNews, 900); // dopo la libreria, che si vede prima
    // anche la prima pagina ha il suo numero, così tornandoci si ritrova la posizione
    if (entryId() == null) history.replaceState({ ...(history.state || {}), i: newEntryId() }, '');
    setCurEntry(entryId());
    warmFonts();
    if (signedIn()) setTimeout(refreshItalian, 2500);
    // riepiloghi: quelli finiti si fermano, e quando ne esce uno nuovo un avviso lo dice (dopo le novità)
    if (signedIn()) setTimeout(() => import('./js/wrapped.js').then(m => m.announceWrapped()), 3500);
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
