// Cardinal: account, accesso, benvenuto, offline.
import { $, $$, MOTION, PRESETS, esc, luminance } from './core.js';
import { DB, Sync, UID, persist, signedIn, started, switchUser, syncFailed } from './state.js';
import { titleOf, totalOf } from './util.js';
import { ICON, applySettings, toast, updateTopStat } from './ui.js';
import { go, view } from './router.js';
import { RANK, medalHTML, medalOf, renderLibrary, runStyle, spinesHTML } from './library.js';
import { confetti } from './fx.js';
import { detail, drawDetail } from './detail.js';
import { renderSettings } from './settings.js';
import { listEditing, renderLists } from './lists.js';
import { ACHIEVEMENTS, announce, checkAchievements, profileEditing, profileOf, renderProfile } from './profile.js';

/* ---------------- Account: tasto in testata e pagina di accesso ---------------- */
export function savedText(st) {
  if (st.status === 'syncing') return '<span class="cur">salvo la libreria online</span>';
  if (st.status === 'offline') return 'Sei offline: salvo online appena torna la rete.';
  if (st.status === 'error') return esc(st.error);
  if (st.lastSync) return `Libreria salvata online alle ${new Date(st.lastSync).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
  return '<span class="cur">salvo la libreria online</span>';
}

/* ---------------- Indicatore offline in testata ---------------- */
// Modifiche fatte dopo l'ultimo salvataggio online riuscito
function pendingCount() {
  const since = DB.syncedAt || 0;
  let n = Object.values(DB.series).filter(s => (s.updatedAt || s.addedAt || 0) > since).length;
  n += Object.entries(DB.deleted).filter(([id, ts]) => !DB.series[id] && ts > since).length;
  if ((DB.settingsAt || 0) > since) n++;
  n += Object.values(DB.lists).filter(l => (l.updatedAt || 0) > since).length;
  n += Object.entries(DB.listsDeleted).filter(([id, ts]) => !DB.lists[id] && ts > since).length;
  return n;
}

let netWasOff = false, netPendingAtLoss = 0;
export function drawNet() {
  const el = $('#net'); if (!el) return;
  const st = Sync?.state.status;
  const off = signedIn() && (!navigator.onLine || st === 'offline');
  const n = signedIn() ? pendingCount() : 0;
  if (off) {
    if (!netWasOff) { netWasOff = true; }
    netPendingAtLoss = n;
    el.hidden = false; el.classList.remove('busy');
    el.innerHTML = `${ICON.offline}<b>Offline</b>${n ? `<small>${n}<span class="net-w"> da salvare</span></small>` : ''}`;
    el.title = n ? `Sei offline. ${n} ${n === 1 ? 'modifica verrà salvata' : 'modifiche verranno salvate'} online appena torna la rete.` : 'Sei offline. Puoi continuare a usare la libreria.';
    return;
  }
  if (netWasOff && st === 'syncing') {
    el.hidden = false; el.classList.add('busy');
    el.innerHTML = `${ICON.offline}<b class="cur">Salvo le modifiche</b>`;
    el.title = 'Di nuovo online: salvo le modifiche fatte offline.';
    return;
  }
  if (netWasOff && st !== 'syncing') {
    netWasOff = false;
    if (st === 'idle' && netPendingAtLoss) toast('Di nuovo online: modifiche salvate');
    netPendingAtLoss = 0;
  }
  el.hidden = true;
}
addEventListener('online', drawNet);
addEventListener('offline', drawNet);

export function drawAccountButton() {
  const el = $('#acct'); if (!el) return;
  el.hidden = !signedIn();
  if (signedIn()) {
    const p = profileOf();
    el.className = 'acct on';
    el.innerHTML = p.avatar ? `<img src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer">` : `<span aria-hidden="true">${esc((p.name[0] || '?').toUpperCase())}</span>`;
    el.setAttribute('aria-label', `Il tuo profilo: ${p.name}`);
    el.title = p.tag ? `${p.name}#${p.tag}` : p.name;
    el.dataset.state = Sync.state.status;
  } else {
    el.className = 'acct btn';
    el.innerHTML = `${ICON.user}<span>Accedi</span>`;
    el.setAttribute('aria-label', 'Accedi o crea un account');
    el.title = '';
    delete el.dataset.state;
  }
}

function loginFrame(log, inner) {
  return `<section class="login">
    <div class="gate-box">
      <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
      <div class="gate-brand">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></div>
      <pre class="boot-log mono gate-log" aria-hidden="true">${log}</pre>
      ${inner}
    </div>
    ${gateFoot()}
  </section>`;
}
const gateFoot = () => `<p class="gate-foot"><a href="#/benvenuto">Cos'è Cardinal</a><a href="privacy.html">Privacy e condizioni</a></p>`;

/* ---------------- Benvenuto (#/benvenuto) ----------------
   La prima pagina di chi apre il link senza account: cosa fa Cardinal, con uno scaffale d'esempio da toccare
   (stessi dorsi della libreria): si segnano i volumi, si passa ai letti, scattano oro e platino con i coriandoli,
   si prova il colore di sistema. Occupa tutta la larghezza: quante serie stanno sullo scaffale lo decide la sua
   larghezza (ResizeObserver, senza leggere misure a mano). Non ha bisogno di Supabase: si vede subito. */
const DEMO = [
  { id: -1, titleRomaji: 'Chainsaw Man', apiVolumes: 11, owned: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], read: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], color: '#E4572E' },
  { id: -2, titleRomaji: 'Spy x Family', apiVolumes: 13, owned: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], read: [1, 2, 3, 4, 5, 6], color: '#E58FA8' },
  { id: -3, titleRomaji: 'Vinland Saga', apiVolumes: 14, owned: [1, 2, 3, 5, 8, 9, 12], read: [1, 2, 3], color: '#6FA3C9' },
  { id: -4, titleRomaji: 'Frieren', apiVolumes: 13, owned: [1, 2, 3, 4, 5, 6], read: [1, 2, 3, 4], color: '#8FD3B6' },
  { id: -5, titleRomaji: 'Dandadan', apiVolumes: 16, owned: [1, 2, 3, 4, 5, 6, 7, 8, 9], read: [1, 2, 3, 4, 5], color: '#B57EDC' },
  { id: -6, titleRomaji: 'Blue Period', apiVolumes: 15, owned: [1, 2, 3, 4, 7, 8], read: [1, 2], color: '#4F7FE0' },
];
// serie a scaffale secondo la larghezza della vetrina: sul telefono 3, sul tablet 4, sul computer tutte
const demoCount = w => (w < 700 ? 3 : w < 980 ? 4 : DEMO.length);
let wlColorOff = null; // il colore provato vale solo qui: uscendo dal benvenuto torna quello di sempre

export function renderWelcome() {
  const demo = DEMO.map(s => ({ ...s, owned: [...s.owned], read: [...s.read] }));
  let mode = 'own', shown = 3;
  const ghosts = [1, 2, 3, 4].map(i => `<span class="spine${i === 3 ? ' ghost' : ''}" style="--c:var(--accent);--h:${30 + i * 4}px;--w:9px"></span>`).join('');
  const sw = PRESETS.map((p, i) => `<button type="button" class="wl-sw" data-hex="${p.hex}" style="--sw:${p.hex}" aria-pressed="${i === 0}" aria-label="${esc(p.name)}" title="${esc(p.name)}"><i></i></button>`).join('');
  const feat = (ico, h, p, k) => `<li class="glass wl-card wl-rv" style="--k:${k}"><span class="wl-ico${ico.cls ? ' ' + ico.cls : ''}" aria-hidden="true">${ico.html}</span><h2>${h}</h2><p>${p}</p></li>`;
  view.innerHTML = `
    <section class="welcome">
      <header class="wl-top">
        <a class="gate-brand" href="#/benvenuto">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></a>
        <a class="btn wl-in" href="#/accesso">Accedi</a>
      </header>
      <div class="wl-hero">
        <div class="wl-copy">
          <pre class="boot-log mono gate-log" aria-hidden="true"><span>system call</span>\n<span class="hi cur">apri la biblioteca</span></pre>
          <h1 class="wl-title">I tuoi manga, <span>volume per volume.</span></h1>
          <p class="wl-lead">Segna i volumi che hai davvero, anche sparsi: l'1, il 2, l'8 e il 12. Cardinal li mette in fila sugli scaffali e ti fa vedere a colpo d'occhio cosa manca.</p>
          <div class="row wl-cta">
            <a class="btn primary" href="#/accesso/nuovo">Crea un account</a>
            <a class="btn" href="#/accesso">Ho già un account</a>
          </div>
          <p class="wl-free">Gratis, senza pubblicità, anche offline.</p>
        </div>
        <div class="wl-demo glass">
          <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
          <div class="wl-dhead">
            <div>
              <h2 class="wl-dt">Prova lo scaffale</h2>
              <p class="wl-stats" id="wl-stats"></p>
            </div>
            <div class="seg" role="group" aria-label="Cosa segni toccando un dorso">
              <button type="button" data-wm="own" aria-pressed="true">Li ho</button>
              <button type="button" data-wm="read" aria-pressed="false">Letti</button>
            </div>
          </div>
          <div class="shelves wl-shelves" id="wl-shelves"></div>
          <div class="wl-dfoot">
            <p class="wl-hint" id="wl-hint" aria-live="polite"></p>
            <div class="wl-tools">
              <div class="wl-sws" role="group" aria-label="Prova un colore di sistema"><span class="wl-swl">Colore</span>${sw}</div>
              <button type="button" class="btn ghost wl-reset" id="wl-reset" hidden>Ricomincia</button>
            </div>
          </div>
        </div>
      </div>
      <ul class="wl-feats">
        ${feat({ cls: 'wl-ghosts', html: ghosts }, 'Anche i volumi sparsi', 'Tocchi i numeri che hai. Quelli che mancano restano dorsi vuoti sulla mensola, così sai cosa cercare in fumetteria.', 0)}
        ${feat({ cls: 'mono', html: 'IT' }, "Pensato per l'edizione italiana", 'Conta i volumi usciti in Italia e mostra la copertina di ogni volume, con le variant quando ci sono.', 1)}
        ${feat({ cls: 'wl-medals', html: medalHTML('au') + medalHTML('pt') }, 'Oro e platino', `La medaglia d'oro per la serie completa, il platino quando è anche letta tutta. E ${ACHIEVEMENTS.length} obiettivi da sbloccare.`, 2)}
        ${feat({ html: ICON.barcode }, 'Con la fotocamera', 'Inquadri il codice a barre sul retro del volume: Cardinal trova la serie e lo segna da solo.', 3)}
        ${feat({ html: ICON.list }, 'Liste e statistiche', 'I volumi che mancano, quelli da comprare con il prezzo, quanto hai letto e il riepilogo del tuo anno.', 4)}
        ${feat({ html: ICON.device }, 'Sul telefono e sul computer', "Si installa sulla schermata Home come un'app e funziona anche offline. Su ogni dispositivo ritrovi la stessa libreria.", 5)}
      </ul>
      <div class="wl-end wl-rv">
        <p>Gratis e senza pubblicità. Basta un'email o un account Google.</p>
        <a class="btn primary" href="#/accesso/nuovo">Crea un account</a>
      </div>
      <footer class="wl-foot">
        <p>Dati delle serie da AniList, Wikipedia e MangaDex. Cardinal non è collegato a nessun editore.</p>
        <a href="privacy.html">Privacy e condizioni</a>
      </footer>
    </section>`;

  const box = $('#wl-shelves', view), hint = $('#wl-hint', view), stats = $('#wl-stats', view), reset = $('#wl-reset', view);
  const HINT = {
    own: "Tocca un dorso vuoto per segnare il volume, o uno pieno per toglierlo. A Spy x Family ne manca uno solo.",
    read: 'Ora tocca i volumi che hai letto: quando li hai tutti e li hai letti tutti, la serie passa al platino.',
  };
  const runHTML = (s, k) => {
    const t = totalOf(s), m = medalOf(s);
    return `<div class="run" role="group" data-k="${k}" style="${runStyle(s, k)}" aria-label="${esc(titleOf(s))}">
      <span class="spines">${spinesHTML({ ...s, cover: null })}</span>
      <span class="tag"><span class="tag-t">${esc(titleOf(s))}</span>${m ? medalHTML(m, 'mini') : ''}<span class="tag-n mono">${s.owned.length}/${t}</span></span>
    </div>`;
  };
  // ogni dorso diventa un pulsante; da tastiera uno solo per fila è raggiungibile col Tab, le frecce scorrono la fila
  const wire = run => {
    const s = demo[run.dataset.k];
    $$('.spine', run).forEach((sp, i) => {
      const n = i + 1, on = s.owned.includes(n), rd = s.read.includes(n);
      sp.setAttribute('role', 'button');
      sp.tabIndex = i === (Number(run.dataset.f) || 0) ? 0 : -1;
      sp.setAttribute('aria-pressed', String(mode === 'read' ? rd : on));
      sp.setAttribute('aria-label', `Volume ${n}: ${on ? 'lo hai' : 'non lo hai'}${rd ? ', letto' : ''}`);
    });
  };
  const nudge = () => {
    // il volume che manca a Spy x Family pulsa, finché non lo segni
    $$('.wl-ping', box).forEach(x => x.remove());
    const s = demo[1], miss = s.owned.length < totalOf(s) ? [...Array(totalOf(s)).keys()].map(i => i + 1).find(n => !s.owned.includes(n)) : null;
    if (mode === 'own' && miss && shown > 1) $$('.run[data-k="1"] .spine', box)[miss - 1]?.insertAdjacentHTML('beforeend', '<i class="wl-ping" aria-hidden="true"></i>');
  };
  const drawStats = () => {
    const list = demo.slice(0, shown);
    const vols = list.reduce((a, s) => a + s.owned.length, 0), read = list.reduce((a, s) => a + s.read.length, 0);
    const au = list.filter(s => medalOf(s) === 'au').length, pt = list.filter(s => medalOf(s) === 'pt').length;
    stats.innerHTML = `<span><b class="mono">${vols}</b> volumi</span><span><b class="mono">${read}</b> letti</span><span><b class="mono">${au}</b> oro</span><span><b class="mono">${pt}</b> platino</span>`;
  };
  const drawShelf = enter => {
    box.innerHTML = demo.slice(0, shown).map(runHTML).join('');
    $$('.run', box).forEach(wire);
    nudge(); drawStats();
    if (enter && MOTION) { box.classList.add('enter'); setTimeout(() => box.classList.remove('enter'), 1700); }
  };
  const toggle = sp => {
    const run = sp.closest('.run'), k = Number(run.dataset.k), s = demo[k];
    const n = $$('.spine', run).indexOf(sp) + 1;
    const field = mode === 'read' ? 'read' : 'owned', has = s[field].includes(n);
    const before = medalOf(s);
    s[field] = has ? s[field].filter(x => x !== n) : [...s[field], n].sort((a, b) => a - b);
    const after = medalOf(s);
    run.dataset.f = n - 1;
    run.outerHTML = runHTML(s, k);
    const fresh = $(`.run[data-k="${k}"]`, box);
    fresh.dataset.f = n - 1; wire(fresh);
    const tile = $$('.spine', fresh)[n - 1];
    if (!has && MOTION) tile.classList.add('wl-pop');
    tile.focus({ preventScroll: true });
    nudge(); drawStats(); reset.hidden = false;
    const t = titleOf(s);
    if (after && (RANK[after] || 0) > (RANK[before] || 0)) {
      confetti(after);
      hint.textContent = after === 'pt' ? `${t} è completa e letta tutta: platino. Nella tua libreria ogni serie può arrivarci.` : `${t} è completa: medaglia d'oro. Ora passa a Letti e finisci di leggerla per il platino.`;
    } else hint.textContent = mode === 'read' ? `${t}: ${s.read.length} ${s.read.length === 1 ? 'letto' : 'letti'} su ${totalOf(s)}.` : `${t}: ${s.owned.length} su ${totalOf(s)}, ${has ? `tolto il ${n}` : `segnato il ${n}`}.`;
  };
  box.addEventListener('click', e => { const sp = e.target.closest('.spine'); if (sp) toggle(sp); });
  box.addEventListener('keydown', e => {
    const sp = e.target.closest('.spine'); if (!sp) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(sp); return; }
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
    const all = $$('.spine', sp.closest('.run')), to = all[all.indexOf(sp) + d]; if (!to) return;
    e.preventDefault(); sp.tabIndex = -1; to.tabIndex = 0; to.focus();
    sp.closest('.run').dataset.f = all.indexOf(to);
  });
  $$('[data-wm]', view).forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.wm;
    $$('[data-wm]', view).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    box.classList.toggle('wl-reading', mode === 'read');
    $$('.run', box).forEach(wire); nudge();
    hint.textContent = HINT[mode];
  }));
  reset.addEventListener('click', () => {
    demo.splice(0, demo.length, ...DEMO.map(s => ({ ...s, owned: [...s.owned], read: [...s.read] })));
    drawShelf(true); hint.textContent = HINT[mode]; reset.hidden = true;
  });
  // il colore di sistema provato qui: tutta la pagina (sfondo compreso) lo prende, uscendo torna quello di prima
  $$('.wl-sw', view).forEach(b => b.addEventListener('click', () => {
    const hex = b.dataset.hex, r = document.documentElement.style;
    r.setProperty('--accent', hex); r.setProperty('--on-accent', luminance(hex) > .28 ? '#0A0B1A' : '#F4F3FF');
    $$('.wl-sw', view).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    if (!wlColorOff) {
      wlColorOff = () => { if (location.hash.startsWith('#/benvenuto')) return; removeEventListener('hashchange', wlColorOff); wlColorOff = null; applySettings(); };
      addEventListener('hashchange', wlColorOff);
    }
  }));
  hint.textContent = HINT.own;
  // quante serie stanno: decide la larghezza della vetrina (anche quando giri il telefono o allarghi la finestra)
  const demoBox = $('.wl-demo', view);
  let first = true;
  new ResizeObserver(([e]) => {
    if (!demoBox.isConnected) return;
    const n = demoCount(e.contentRect.width);
    if (n !== shown || first) { shown = n; drawShelf(first); first = false; }
  }).observe(demoBox);
  // le schede sotto entrano quando arrivano sullo schermo
  if (MOTION && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { rootMargin: '0px 0px -8% 0px' });
    $$('.wl-rv', view).forEach(el => { el.classList.add('wait'); io.observe(el); });
  }
}

export function renderAuth() {
  if (!Sync || !Sync.ready()) {
    const err = Sync?.state.error;
    view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi ${err ? '' : 'cur'}">identificazione</span>`, `
      <h1 class="gate-title" id="login-title">Accedi</h1>
      <p class="gate-lead">${err ? esc(err) : Sync && !Sync.configured ? 'Manca il collegamento a Supabase in config.js.' : !Sync && syncFailed ? 'Non riesco a raggiungere il servizio degli account. Controlla la connessione e riprova.' : 'Collego il servizio degli account…'}</p>
      ${err || (!Sync && syncFailed) ? '<div class="row"><button class="btn primary" type="button" onclick="location.reload()">Riprova</button></div>' : ''}`);
    return;
  }
  if (signedIn()) { go('#/profilo'); return; }
  renderLogin();
}

function renderLogin() {
  if ($('#login-form')) return; // non cancellare quello che si sta scrivendo
  let mode = location.hash.startsWith('#/accesso/nuovo') ? 'up' : 'in'; // dal benvenuto, Crea un account
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">identificazione</span>`, `
    <h1 class="gate-title" id="login-title">Accedi</h1>
    <p class="gate-lead">Entra per vedere la tua libreria virtuale.</p>
    <div class="seg gate-seg" role="group" aria-label="Accedi o crea un account">
      <button type="button" data-gmode="in" aria-pressed="true">Ho già un account</button>
      <button type="button" data-gmode="up" aria-pressed="false">Crea account</button>
    </div>
    <form class="auth gate-form" id="login-form" aria-labelledby="login-title">
      <label>Email<input class="field" id="login-email" type="email" autocomplete="email" inputmode="email" required></label>
      <label>Password<input class="field" id="login-pass" type="password" autocomplete="current-password" minlength="6" required>
        <small class="gate-pw-hint" hidden>Almeno 6 caratteri.</small></label>
      <button class="btn ghost gate-forgot" type="button" id="login-forgot">Password dimenticata?</button>
      <label class="pw2" hidden>Conferma password<input class="field" id="login-pass2" type="password" autocomplete="new-password" minlength="6" disabled></label>
      <button class="btn primary gate-go" type="submit" id="login-go">Accedi</button>
      <p class="status mono" id="login-msg" role="status"></p>
    </form>
    <p class="gate-or" aria-hidden="true"><span>oppure</span></p>
    <button class="btn gate-google" type="button" id="login-google">${ICON.google}<span>Continua con Google</span></button>
    <p class="gate-terms">Creando un account, anche con Google, accetti le <a href="privacy.html#condizioni">condizioni d'uso</a> e l'<a href="privacy.html">informativa sulla privacy</a>.</p>
`);

  const setMode = m => {
    mode = m;
    $$('[data-gmode]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.gmode === m)));
    $('#login-title').textContent = m === 'in' ? 'Accedi' : 'Crea un account';
    $('#login-go').textContent = m === 'in' ? 'Accedi' : 'Crea account';
    $('#login-pass').autocomplete = m === 'in' ? 'current-password' : 'new-password';
    $('.gate-pw-hint').hidden = m === 'in';
    $('#login-forgot').hidden = m === 'up';
    // la conferma serve solo creando l'account; disabilitata, il browser non la chiede per l'accesso
    const pw2 = $('.pw2');
    if (m === 'in' && !pw2.hidden && MOTION) pw2.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140 }).onfinish = () => { if (mode === 'in') pw2.hidden = true; };
    else pw2.hidden = m === 'in';
    $('#login-pass2').disabled = m === 'in';
    $('#login-pass2').required = m === 'up';
    const msg = $('#login-msg'); msg.textContent = ''; msg.classList.remove('err');
  };
  $$('[data-gmode]').forEach(b => b.addEventListener('click', () => setMode(b.dataset.gmode)));
  if (mode === 'up') setMode('up');
  $('#login-forgot').addEventListener('click', () => renderForgot($('#login-email').value.trim()));
  // con Google accedere e creare l'account sono la stessa cosa: se l'account non c'è, Supabase lo crea
  $('#login-google').addEventListener('click', async () => {
    const msg = $('#login-msg'), btns = $$('.login button');
    btns.forEach(b => (b.disabled = true));
    msg.classList.remove('err'); msg.innerHTML = '<span class="cur">apro Google</span>';
    try { await Sync.signInWithGoogle(); }
    catch (err) { msg.classList.add('err'); msg.textContent = err.message; btns.forEach(b => (b.disabled = false)); }
  });
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#login-email').value.trim();
    if (mode === 'up' && $('#login-pass').value !== $('#login-pass2').value) {
      const msg = $('#login-msg');
      msg.classList.add('err'); msg.textContent = 'Le due password non coincidono. Riscrivile uguali.';
      $('#login-pass2').focus();
      return;
    }
    const done = await authSubmit(mode, email, $('#login-pass').value, $('#login-msg'), $$('.login button'));
    if (done) { go('#/'); return; }
    const err = $('#login-msg').classList.contains('err');
    if (mode === 'up' && !err) renderWaiting(email, $('#login-pass').value);
    else if (err && $('#login-msg').textContent.includes("conferma l'email")) renderWaiting(email, $('#login-pass').value);
  });
  if (loginNotice) { const m = $('#login-msg'); m.textContent = loginNotice; loginNotice = null; }
  setTimeout(() => $('#login-email')?.focus(), 60);
}

/* ---------------- Conferma dell'email ---------------- */
let loginNotice = null;      // messaggio da mostrare all'apertura della pagina di accesso
export function setLoginNotice(v) { loginNotice = v; }
let confirmWelcome = false;  // l'accesso arriva dalla pagina di attesa: mostra la conferma prima di entrare
let waitTimer = null;

// Dopo "Crea account": aspetta la conferma e prova ad accedere da solo (ogni 12 s e quando torni sull'app).
// La password resta solo in questa funzione, in memoria.
function renderWaiting(email, pass) {
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">in attesa della conferma</span>`, `
    <h1 class="gate-title">Controlla la tua email</h1>
    <p class="gate-lead">Abbiamo mandato un link a <b>${esc(email)}</b>. Il link attiva l'account: appena è aperto, da qui l'accesso avviene in automatico.</p>
    <p class="status mono" id="wait-msg" role="status"><span class="cur">in attesa della conferma</span></p>
    <div class="row">
      <button class="btn" type="button" id="wait-resend">Invia di nuovo la mail</button>
      <button class="btn ghost" type="button" id="wait-back">Torna all'accesso</button>
    </div>
    <p class="hint">Non la trovi? Guarda anche nella cartella spam.</p>`);
  clearInterval(waitTimer);
  const stop = () => { clearInterval(waitTimer); document.removeEventListener('visibilitychange', onVis); };
  let trying = false;
  const tryIn = async () => {
    if (!$('#wait-msg')) { stop(); return; }
    if (trying || !navigator.onLine) return;
    trying = true;
    try { confirmWelcome = true; await Sync.signIn(email, pass); stop(); }
    catch (e) { confirmWelcome = false; if (!e.message.includes("conferma l'email") && $('#wait-msg')) $('#wait-msg').textContent = e.message; }
    trying = false;
  };
  const onVis = () => { if (document.visibilityState === 'visible') tryIn(); };
  waitTimer = setInterval(tryIn, 12000);
  document.addEventListener('visibilitychange', onVis);
  setTimeout(stop, 30 * 60 * 1000);
  $('#wait-resend').addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true;
    const m = $('#wait-msg'); m.classList.remove('err');
    try { await Sync.resendConfirm(email); m.textContent = `Mail inviata di nuovo a ${email}.`; }
    catch (err) { m.classList.add('err'); m.textContent = err.message; }
    setTimeout(() => { b.disabled = false; }, 30000);
  });
  $('#wait-back').addEventListener('click', () => { stop(); view.innerHTML = ''; renderLogin(); });
}

/* ---------------- Password dimenticata ---------------- */
const backToLogin = () => { view.innerHTML = ''; renderLogin(); };

function renderForgot(email = '') {
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">recupero accesso</span>`, `
    <h1 class="gate-title" id="forgot-title">Password dimenticata</h1>
    <p class="gate-lead">Arriverà un link alla mail per il reset della password.</p>
    <form class="auth gate-form" id="forgot-form" aria-labelledby="forgot-title">
      <label>Email<input class="field" id="forgot-email" type="email" autocomplete="email" inputmode="email" required value="${esc(email)}"></label>
      <button class="btn primary gate-go" type="submit" id="forgot-go">Invia il link</button>
      <p class="status mono" id="forgot-msg" role="status"></p>
    </form>
    <div class="row"><button class="btn ghost" type="button" id="forgot-back">Torna all'accesso</button></div>
    <p class="hint">Con Google non serve: basta "Continua con Google".</p>`);
  $('#forgot-back').addEventListener('click', backToLogin);
  $('#forgot-form').addEventListener('submit', async e => {
    e.preventDefault();
    const to = $('#forgot-email').value.trim(), msg = $('#forgot-msg'), btn = $('#forgot-go');
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">invio la mail</span>';
    try { await Sync.sendReset(to); renderResetSent(to); }
    catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  });
  setTimeout(() => $('#forgot-email')?.focus(), 60);
}

function renderResetSent(email) {
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>recupero accesso</span>\n<span class="ok">link inviato</span>`, `
    <h1 class="gate-title">Controlla la tua email</h1>
    <p class="gate-lead">Se <b>${esc(email)}</b> ha un account Cardinal, è arrivato un link. Il link porta alla scelta della nuova password, poi l'accesso è automatico.</p>
    <p class="status mono" id="sent-msg" role="status"></p>
    <div class="row">
      <button class="btn" type="button" id="sent-again" disabled>Invia di nuovo</button>
      <button class="btn ghost" type="button" id="sent-back">Torna all'accesso</button>
    </div>
    <p class="hint">Non la trovi? Guarda anche nella cartella spam. Il link vale un'ora.</p>`);
  const again = $('#sent-again');
  setTimeout(() => { if ($('#sent-again')) again.disabled = false; }, 60000); // Supabase: una mail al minuto per indirizzo
  again.addEventListener('click', async () => {
    again.disabled = true;
    const m = $('#sent-msg'); m.classList.remove('err');
    try { await Sync.sendReset(email); m.textContent = `Mail inviata di nuovo a ${email}.`; }
    catch (err) { m.classList.add('err'); m.textContent = err.message; }
    setTimeout(() => { if ($('#sent-again')) again.disabled = false; }, 60000);
  });
  $('#sent-back').addEventListener('click', backToLogin);
}

// Arrivo dal link della mail: sessione temporanea, si sceglie la password e si entra
export function renderNewPassword(a) {
  document.body.classList.add('auth-page');
  if (a.error || !signedIn()) {
    const used = !a.error || /expired|invalid|otp/i.test(`${a.error.code} ${a.error.text}`);
    view.innerHTML = loginFrame(`<span>system call</span>\n<span>recupero accesso</span>\n<span class="bad">link non valido</span>`, `
      <h1 class="gate-title">Link non valido</h1>
      <p class="gate-lead">${used ? 'Il link per la nuova password è scaduto o è già stato usato.' : 'Il link per la nuova password non funziona.'} Chiedine uno nuovo: arriva in un attimo.</p>
      <div class="row">
        <button class="btn primary" type="button" id="np-again">Chiedi un nuovo link</button>
        <button class="btn ghost" type="button" id="np-back">Torna all'accesso</button>
      </div>`);
    $('#np-again').addEventListener('click', () => renderForgot());
    $('#np-back').addEventListener('click', backToLogin);
    return;
  }
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>recupero accesso</span>\n<span class="hi cur">nuova password</span>`, `
    <h1 class="gate-title" id="np-title">Nuova password</h1>
    <form class="auth gate-form" id="np-form" aria-labelledby="np-title">
      <label>Nuova password<input class="field" id="np-pass" type="password" autocomplete="new-password" minlength="6" required>
        <small class="gate-pw-hint">Almeno 6 caratteri.</small></label>
      <label>Conferma password<input class="field" id="np-pass2" type="password" autocomplete="new-password" minlength="6" required></label>
      <button class="btn primary gate-go" type="submit" id="np-go">Salva ed entra</button>
      <p class="status mono" id="np-msg" role="status"></p>
    </form>`);
  $('#np-form').addEventListener('submit', async e => {
    e.preventDefault();
    const pw = $('#np-pass').value, msg = $('#np-msg'), btn = $('#np-go');
    msg.classList.add('err');
    if (pw !== $('#np-pass2').value) { msg.textContent = 'Le due password non coincidono. Riscrivile uguali.'; $('#np-pass2').focus(); return; }
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">salvo la password</span>';
    try { await Sync.setPassword(pw); go('#/'); toast('Password aggiornata: bentornato'); }
    catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  });
  setTimeout(() => $('#np-pass')?.focus(), 60);
}

// "Email confermata": spunta, tre secondi, poi l'accesso automatico
export function renderArrival(a) {
  document.body.classList.add('auth-page');
  if (a.kind === 'error') {
    const used = /expired|invalid|otp/i.test(`${a.code} ${a.text}`);
    view.innerHTML = loginFrame(`<span>system call</span>\n<span>verifica email</span>\n<span class="bad">link non valido</span>`, `
      <h1 class="gate-title">Link non valido</h1>
      <p class="gate-lead">${used ? 'Il link di conferma è scaduto o è già stato usato.' : 'Il link di conferma non funziona.'} Se l'email è già confermata, basta accedere normalmente. Altrimenti, accedendo con email e password, Cardinal propone di mandare una nuova mail.</p>
      <div class="row"><button class="btn primary" type="button" id="arr-go">Vai all'accesso</button></div>`);
    $('#arr-go').addEventListener('click', () => go('#/accesso'));
    return;
  }
  // Il conto alla rovescia è una mensola di 5 dorsi fantasma: ne arriva uno al secondo, a fila completa si entra.
  const SECS = 5;
  const email = signedIn() ? Sync.state.email : null;
  const where = () => (signedIn() ? 'Entri nella libreria' : 'Ritorno alla login');
  const left = n => `${where()} tra ${n} ${n === 1 ? 'secondo' : 'secondi'}`;
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>verifica email</span>\n<span class="ok">identità confermata</span>`, `
    <div class="ok-mark" aria-hidden="true">${ICON.check}</div>
    <h1 class="gate-title">Email confermata</h1>
    <p class="gate-lead">${email ? `L'account <b>${esc(email)}</b> è attivo.` : 'Account è attivo.'}</p>
    <div class="cd-shelf" aria-hidden="true">${Array.from({ length: SECS }, (_, i) => `<span class="cd-spine" style="--i:${i}"><i class="mono">${i + 1}</i></span>`).join('')}</div>
    <p class="hint mono cd-text" id="cd-text" role="status">${left(SECS)}</p>
    <div class="row"><button class="btn ghost" type="button" id="arr-go">Entra subito</button></div>`);
  let n = 0, gone = false;
  const next = () => {
    if (gone) return;
    gone = true; clearInterval(t);
    if (signedIn()) autoLogin();
    else { loginNotice = "Email confermata"; go('#/accesso'); }
  };
  const t = setInterval(() => {
    const el = $('#cd-text');
    if (!el) return clearInterval(t);
    $$('.cd-spine')[n]?.classList.add('in');
    n++;
    if (n >= SECS) { clearInterval(t); el.textContent = `${where()}…`; setTimeout(next, MOTION ? 450 : 0); }
    else el.textContent = left(SECS - n);
  }, 1000);
  $('#arr-go').addEventListener('click', next);
}

// La schermata di accesso si compila da sola e fa entrare (la sessione arriva dal link o dalla pagina di attesa)
function autoLogin() {
  const email = Sync.state.email || '';
  view.innerHTML = loginFrame(`<span>system call</span>\n<span class="hi cur">accesso automatico</span>`, `
    <h1 class="gate-title">Accedi</h1>
    <div class="auth gate-form" aria-busy="true">
      <label>Email<input class="field" id="auto-email" readonly tabindex="-1"></label>
      <button class="btn primary gate-go" type="button" disabled><span class="cur">Accesso in corso</span></button>
    </div>`);
  const input = $('#auto-email');
  let i = 0;
  const type = () => {
    if (!$('#auto-email')) return;
    input.value = email.slice(0, ++i);
    if (i < email.length) setTimeout(type, MOTION ? 28 : 0);
    else setTimeout(() => { go('#/'); toast('Benvenuto in Cardinal'); }, 900);
  };
  if (MOTION) setTimeout(type, 250); else { input.value = email; setTimeout(() => { go('#/'); toast('Benvenuto in Cardinal'); }, 400); }
}

export function onSyncState() {
  drawNet();
  const uid = Sync.state.uid || null;
  if (uid !== UID) {
    switchUser(uid);
    drawAccountButton();
    if (started && uid && confirmWelcome) { confirmWelcome = false; renderArrival({ kind: 'confirmed' }); }
    else if (started) go(uid ? '#/' : '#/accesso'); // uscita o sessione scaduta: subito alla pagina di accesso
    if (uid) setTimeout(() => { const f = checkAchievements(); if (f.length) { persist(); Sync.schedule(); announce(f); } }, 1500);
    return;
  }
  drawAccountButton();
  const s = $('#acct-status');
  if (signedIn() && s) {
    s.innerHTML = savedText(Sync.state);
    s.classList.toggle('err', Sync.state.status === 'error');
    return;
  }
  // da dentro, #/accesso esiste solo durante la conferma dell'email: non va ridisegnato.
  // Neanche da fuori va coperta la pagina d'arrivo dal link della mail (conferma o link non valido): ha il tasto #arr-go.
  if (location.hash.startsWith('#/accesso') && !signedIn() && !$('#arr-go, #np-again, #forgot-form, #sent-back')) renderAuth(); // pagine di conferma e recupero: non vanno coperte
}

// Accesso o creazione account. Ritorna true se l'utente è dentro.
async function authSubmit(mode, email, pass, msg, buttons) {
  const busy = on => buttons.forEach(b => (b.disabled = on));
  busy(true);
  msg.classList.remove('err'); msg.innerHTML = '<span class="cur">attendo Supabase</span>';
  try {
    if (mode === 'up' && await Sync.signUp(email, pass)) { busy(false); return false; }
    if (mode === 'in') await Sync.signIn(email, pass);
    toast('Accesso fatto');
    return true;
  } catch (err) {
    msg.classList.add('err'); msg.textContent = err.message;
    busy(false);
    return false;
  }
}

export function onRemoteChange() {
  applySettings(); updateTopStat(); drawAccountButton();
  const fresh = checkAchievements();
  if (fresh.length) { persist(); Sync?.schedule(); announce(fresh); }
  const h = location.hash;
  if (h.startsWith('#/accesso')) return; // conferma dell'email in corso: la pagina resta com'è
  if (h.startsWith('#/profilo')) { if (!profileEditing) renderProfile(); }
  else if (h.startsWith('#/manga/') && detail) drawDetail();
  else if (h.startsWith('#/sistema')) renderSettings();
  else if (h.startsWith('#/novita')) return;
  else if (h.startsWith('#/liste')) { if (!listEditing()) renderLists(h.split('/')[2]); }
  else if (h.startsWith('#/s/')) return; // link pubblico: mostra la copia online, non la libreria
  else if (!h.startsWith('#/cerca')) renderLibrary();
}
