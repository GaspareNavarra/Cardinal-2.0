// Cardinal: interfaccia comune: avvisi, colori, icone.
import { $, MOTION, esc, luminance } from './core.js';
import { DB } from './state.js';
import { volWord } from './util.js';
import { NSFW, NSFW_RED, libList } from './nsfw.js';

/* ---------------- Interfaccia comune ---------------- */

let toastTimer, achvUntil = 0;
export function toast(msg, action) {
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

export function updateTopStat() {
  const list = libList();
  const vols = list.reduce((n, s) => n + (s.owned?.length || 0), 0);
  const el = $('#top-stat');
  const old = [...el.querySelectorAll('b')].map(b => Number(b.textContent));
  el.innerHTML = list.length
    ? `<b>${list.length}</b> serie<br><b>${vols}</b> ${volWord(vols)}`
    : 'archivio vuoto';
  // il numero che cambia scorre: sale se cresce, scende se cala (non alla prima apertura né cambiando modalità)
  if (!MOTION || old.length !== 2 || document.hidden) return;
  [...el.querySelectorAll('b')].forEach((b, i) => {
    const now = Number(b.textContent); if (now === old[i]) return;
    const up = now > old[i];
    b.animate([{ transform: `translateY(${up ? 70 : -70}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
}

export function applySettings() {
  const st = DB.settings, r = document.documentElement.style;
  const accent = NSFW ? NSFW_RED : st.accent;
  r.setProperty('--accent', accent);
  r.setProperty('--on-accent', luminance(accent) > .28 ? '#0A0B1A' : '#F4F3FF');
  r.setProperty('--glass-a', st.glass);
  r.setProperty('--blur', st.blur + 'px');
  r.setProperty('--depth', st.depth);
  document.body.classList.toggle('scan', !!st.scan);
}

/* Pannelli (<dialog>) che entrano e escono in dissolvenza. close() aspetta la fine dell'animazione d'uscita;
   anche Esc e i pulsanti dei form "dialog" passano di qui. Non per i pannelli obbligatori (aggiornamento). */
/* Regola dell'utente: le barre di scorrimento non si vedono MAI (styles.css le nasconde tutte). Dove si scorre
   serve un altro segnale: nelle file di Cerca e della scheda le frecce (arrowScroller), altrove scrollHint, che sfuma
   il bordo dal lato in cui c'è ancora contenuto (classi more-*, maschera in styles.css). */
export function scrollHint(el) {
  if (!el || el.dataset.hint) return;
  el.dataset.hint = '1';
  let raf = 0;
  const upd = () => {
    raf = 0;
    const my = el.scrollHeight - el.clientHeight, mx = el.scrollWidth - el.clientWidth;
    el.classList.toggle('more-up', my > 2 && el.scrollTop > 4);
    el.classList.toggle('more-down', my > 2 && el.scrollTop < my - 4);
    el.classList.toggle('more-left', mx > 2 && el.scrollLeft > 4);
    el.classList.toggle('more-right', mx > 2 && el.scrollLeft < mx - 4);
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(upd); };
  el.addEventListener('scroll', later, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(later).observe(el);
  new MutationObserver(later).observe(el, { childList: true, subtree: true }); // contenuto che cambia, stessa altezza
  later();
}

export function softDialog(dlg) {
  scrollHint(dlg.querySelector('.dl-in'));
  const real = HTMLDialogElement.prototype.close.bind(dlg);
  let closing = false;
  dlg.close = v => {
    if (closing || !dlg.open) return;
    if (!MOTION) { real(v); return; }
    closing = true; dlg.classList.add('closing');
    setTimeout(() => { real(v); dlg.classList.remove('closing'); closing = false; }, 280);
  };
  dlg.addEventListener('cancel', e => { e.preventDefault(); dlg.close(); });
  // tocco fuori dal pannello (sullo sfondo): si chiude. Solo se anche la pressione è partita fuori,
  // così trascinare dentro il pannello e lasciare fuori (un ritaglio, una selezione) non lo chiude
  let downOut = false;
  dlg.addEventListener('pointerdown', e => { downOut = e.target === dlg; });
  dlg.addEventListener('click', e => { if (downOut && e.target === dlg) dlg.close(); downOut = false; });
  dlg.addEventListener('submit', e => { if (e.target.method === 'dialog') { e.preventDefault(); dlg.close(e.submitter?.value ?? ''); } });
  return dlg;
}

export const ICON = {
  back: '<svg viewBox="0 0 24 24"><path d="M15 5 8 12l7 7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  device: '<svg viewBox="0 0 24 24"><rect x="2.5" y="4" width="13" height="10" rx="1.2"/><path d="M6 18h6M9 14v4"/><rect x="16.5" y="8" width="5" height="11" rx="1"/><path d="M18.5 17h1"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h7M4 6h.5M4 12h.5M4 18h.5"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="8.5" y="8.5" width="11" height="11" rx="1.5"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V3.5M8 7.5l4-4 4 4"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>',
  grip: '<svg viewBox="0 0 24 24"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" stroke-width="3"/></svg>',
  camera: '<svg viewBox="0 0 24 24"><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.5-2.2h5.4L16.2 7h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z"/><circle cx="12" cy="12.8" r="3.4"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7M10.3 10.5v5.5M13.7 10.5v5.5"/></svg>',
  picture: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17.5 5-5 4 4 2.5-2.5 4.5 4.5"/></svg>',
  edit: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  barcode: '<svg viewBox="0 0 24 24"><path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4"/><path d="M7.5 8v8M10.5 8v8M13 8v8M16.5 8v8"/></svg>',
  filters: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  dir: '<svg viewBox="0 0 24 24"><path d="M8 4v16M4.5 7.5 8 4l3.5 3.5"/><path d="M14 7h6M14 12h4.5M14 17h3"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><path d="M3 4.5h2.4l2.3 10h10.1l2.2-7.2H6.3"/><circle cx="9.6" cy="19" r="1.3"/><circle cx="16.6" cy="19" r="1.3"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20c1.2-3.8 4-5.6 7.5-5.6s6.3 1.8 7.5 5.6"/></svg>',
  offline: '<svg viewBox="0 0 24 24"><path d="M7 18h10.5a3.5 3.5 0 0 0 .6-6.95A6 6 0 0 0 7.2 9.1 4.5 4.5 0 0 0 7 18Z" stroke-dasharray="3 2.4"/><path d="m4 4 16 16"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  // logo Google a colori pieni (le linee guida di Google vogliono la "G" originale sul pulsante)
  google: '<svg class="g-logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
};
// Il momento dello sblocco: un avviso speciale con l'emblema che ruota in posizione. Più avvisi si mettono in fila.
export function special(html) {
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
