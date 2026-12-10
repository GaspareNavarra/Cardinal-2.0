// Cardinal: sequenza d'avvio e ritorno da Google.
import { $, MOTION, esc } from './core.js';
import { DB, signedIn } from './state.js';
import { volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { toast } from './ui.js';
import { route } from './router.js';
import { setLoginNotice } from './account.js';

/* ============================================================
   AVVIO
   ============================================================ */
export function bootSequence() {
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
export function googleArrival(a) {
  const why = e => {
    const t = `${e.code} ${e.text}`;
    if (/identity_already_exists|already linked|already been linked/i.test(t)) return 'Questo account Google è già collegato a un altro account Cardinal.';
    if (/access_denied/i.test(t)) return "Accesso con Google annullato.";
    return `Google non ha completato l'accesso${e.text ? `: ${e.text}` : '.'}`;
  };
  const to = h => { history.replaceState(null, '', location.pathname + h); route(); };
  if (a.error && signedIn()) { to('#/profilo'); toast(why(a.error)); return; }
  if (a.error || !signedIn()) { setLoginNotice(a.error ? why(a.error) : 'Accesso con Google non riuscito. Riprova.'); to('#/accesso'); return; }
  if (a.link) { to('#/profilo'); toast('Google collegato: da ora puoi entrare anche così'); return; }
  to('#/'); toast('Benvenuto in Cardinal');
}
