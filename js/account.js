// Cardinal: account, accesso, benvenuto, offline.
import { $, $$, MOTION, esc } from './core.js';
import { DB, Sync, UID, persist, signedIn, started, switchUser, syncFailed } from './state.js';
import { titleOf, totalOf } from './util.js';
import { ICON, applySettings, toast, updateTopStat } from './ui.js';
import { go, view } from './router.js';
import { medalHTML, medalOf, renderLibrary, runStyle, spinesHTML } from './library.js';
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
   La prima pagina di chi apre il link senza account: cosa fa Cardinal, con uno scaffale d'esempio
   disegnato con gli stessi dorsi della libreria. Non ha bisogno di Supabase: si vede subito. */
const DEMO = [
  { id: -1, titleRomaji: 'Chainsaw Man', apiVolumes: 11, owned: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], read: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], color: '#E4572E' },
  { id: -2, titleRomaji: 'Vinland Saga', apiVolumes: 14, owned: [1, 2, 3, 5, 8, 9, 12], read: [1, 2, 3], color: '#6FA3C9' },
  { id: -3, titleRomaji: 'Frieren', apiVolumes: 13, owned: [1, 2, 3, 4, 5, 6], read: [1, 2, 3, 4], color: '#8FD3B6' },
];
export function renderWelcome() {
  const runs = DEMO.map((s, k) => {
    const t = totalOf(s), m = medalOf(s);
    return `<div class="run" style="${runStyle(s, k)}">
      <span class="spines">${spinesHTML({ ...s, cover: null })}</span>
      <span class="tag"><span class="tag-t">${esc(titleOf(s))}</span>${m ? medalHTML(m, 'mini') : ''}<span class="tag-n mono">${s.owned.length}/${t}</span></span>
    </div>`;
  }).join('');
  const ghosts = [1, 2, 3, 4].map(i => `<span class="spine${i === 3 ? ' ghost' : ''}" style="--c:var(--accent);--h:${30 + i * 4}px;--w:9px"></span>`).join('');
  view.innerHTML = `
    <section class="welcome">
      <header class="wl-top">
        <a class="gate-brand" href="#/benvenuto">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></a>
        <a class="btn wl-in" href="#/accesso">Accedi</a>
      </header>
      <div class="wl-hero">
        <div class="wl-copy">
          <pre class="boot-log mono gate-log" aria-hidden="true"><span>system call</span>\n<span class="hi cur">apri la biblioteca</span></pre>
          <h1 class="wl-title">I tuoi manga, volume per volume.</h1>
          <p class="wl-lead">Segna i volumi che hai davvero, anche sparsi: l'1, il 2, l'8 e il 12. Cardinal li mette in fila sugli scaffali e ti fa vedere a colpo d'occhio cosa manca.</p>
          <div class="row wl-cta">
            <a class="btn primary" href="#/accesso/nuovo">Crea un account</a>
            <a class="btn" href="#/accesso">Ho già un account</a>
          </div>
        </div>
        <div class="wl-demo glass" role="img" aria-label="Esempio di libreria: Chainsaw Man completo con la medaglia di platino, Vinland Saga con sette volumi su quattordici, Frieren con sei volumi su tredici">
          <div class="shelves wl-shelves">${runs}</div>
        </div>
      </div>
      <ul class="wl-feats">
        <li class="glass"><span class="wl-ico wl-ghosts" aria-hidden="true">${ghosts}</span>
          <h2>Anche i volumi sparsi</h2><p>Tocchi i numeri che hai. Quelli che mancano restano dorsi vuoti sulla mensola, così sai cosa cercare in fumetteria.</p></li>
        <li class="glass"><span class="wl-ico mono" aria-hidden="true">IT</span>
          <h2>Pensato per l'edizione italiana</h2><p>Conta i volumi usciti in Italia e mostra la copertina di ogni volume, con le variant quando ci sono.</p></li>
        <li class="glass"><span class="wl-ico wl-medals" aria-hidden="true">${medalHTML('au')}${medalHTML('pt')}</span>
          <h2>Oro e platino</h2><p>La medaglia d'oro quando hai tutta la serie, il platino quando l'hai anche letta tutta. E ${ACHIEVEMENTS.length} obiettivi da sbloccare.</p></li>
        <li class="glass"><span class="wl-ico" aria-hidden="true">${ICON.device}</span>
          <h2>Sul telefono e sul computer</h2><p>Si installa sulla schermata Home come un'app e funziona anche offline. Su ogni dispositivo ritrovi la stessa libreria.</p></li>
      </ul>
      <div class="wl-end">
        <p>Gratis e senza pubblicità. Ti serve solo un'email o un account Google.</p>
        <a class="btn primary" href="#/accesso/nuovo">Crea un account</a>
      </div>
      <footer class="wl-foot">
        <p>Dati delle serie da AniList, Wikipedia e MangaDex. Cardinal non è collegato a nessun editore.</p>
        <a href="privacy.html">Privacy e condizioni</a>
      </footer>
    </section>`;
  const box = $('.wl-shelves', view);
  if (MOTION) { box.classList.add('enter'); setTimeout(() => box.classList.remove('enter'), 1700); }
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
    <p class="gate-lead">Ti abbiamo mandato un link a <b>${esc(email)}</b>. Aprilo per attivare l'account: appena lo fai, da qui entri in automatico.</p>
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
    <p class="gate-lead">Scrivi l'email del tuo account: ti mandiamo un link per sceglierne una nuova.</p>
    <form class="auth gate-form" id="forgot-form" aria-labelledby="forgot-title">
      <label>Email<input class="field" id="forgot-email" type="email" autocomplete="email" inputmode="email" required value="${esc(email)}"></label>
      <button class="btn primary gate-go" type="submit" id="forgot-go">Invia il link</button>
      <p class="status mono" id="forgot-msg" role="status"></p>
    </form>
    <div class="row"><button class="btn ghost" type="button" id="forgot-back">Torna all'accesso</button></div>
    <p class="hint">Entri con Google? Non ti serve: usa "Continua con Google".</p>`);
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
    <p class="gate-lead">Se <b>${esc(email)}</b> ha un account Cardinal, ti è arrivato un link. Aprilo per scegliere la nuova password: poi entri da solo.</p>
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
    <p class="gate-lead">Scegli la nuova password per <b>${esc(Sync.state.email || '')}</b>.</p>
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
      <p class="gate-lead">${used ? 'Il link di conferma è scaduto o è già stato usato.' : 'Il link di conferma non funziona.'} Se hai già confermato l'email, accedi normalmente. Altrimenti accedi con email e password: ti proporrò di mandarti una nuova mail.</p>
      <div class="row"><button class="btn primary" type="button" id="arr-go">Vai all'accesso</button></div>`);
    $('#arr-go').addEventListener('click', () => go('#/accesso'));
    return;
  }
  // Il conto alla rovescia è una mensola di 5 dorsi fantasma: ne arriva uno al secondo, a fila completa si entra.
  const SECS = 5;
  const email = signedIn() ? Sync.state.email : null;
  const where = () => (signedIn() ? 'Entri nella tua libreria' : "Ti porto all'accesso");
  const left = n => `${where()} tra ${n} ${n === 1 ? 'secondo' : 'secondi'}`;
  view.innerHTML = loginFrame(`<span>system call</span>\n<span>verifica email</span>\n<span class="ok">identità confermata</span>`, `
    <div class="ok-mark" aria-hidden="true">${ICON.check}</div>
    <h1 class="gate-title">Email confermata</h1>
    <p class="gate-lead">${email ? `L'account <b>${esc(email)}</b> è attivo.` : 'Il tuo account è attivo.'} Lo scaffale è pronto per i tuoi manga.</p>
    <div class="cd-shelf" aria-hidden="true">${Array.from({ length: SECS }, (_, i) => `<span class="cd-spine" style="--i:${i}"><i class="mono">${i + 1}</i></span>`).join('')}</div>
    <p class="hint mono cd-text" id="cd-text" role="status">${left(SECS)}</p>
    <div class="row"><button class="btn ghost" type="button" id="arr-go">Entra subito</button></div>`);
  let n = 0, gone = false;
  const next = () => {
    if (gone) return;
    gone = true; clearInterval(t);
    if (signedIn()) autoLogin();
    else { loginNotice = "Email confermata. Accedi con la tua password."; go('#/accesso'); }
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
    const b = $('#sync-now'); if (b) b.disabled = Sync.state.status === 'syncing';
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
