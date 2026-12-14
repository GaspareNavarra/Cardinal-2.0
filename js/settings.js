// Cardinal: pagina Sistema.
import { $, $$, DEFAULTS, PRESETS, esc } from './core.js';
import { DB, Sync, UID, bury, keyFor, save, settingsTouched, touch, touchList } from './state.js';
import { savedText } from './account.js';
import { NSFW, bindNsfwCard, nsfwCardHTML } from './nsfw.js';
import { ICON, applySettings, toast, updateTopStat } from './ui.js';
import { view } from './router.js';
import { checkUpdate, newsDate } from './updates.js';
import { NEWS } from '../news.js';

/* ============================================================
   SISTEMA (impostazioni)
   ============================================================ */
/* ---------------- Account (accesso, Google, uscita, eliminazione) ----------------
   Sta in Sistema: il profilo è solo il lettore. Il salvataggio online è automatico, non c'è un tasto. */
function accountHTML() {
  const ss = Sync?.state || {};
  if (!ss.uid) return '';
  const prov = ss.providers || [], hasGoogle = prov.includes('google'), hasEmail = prov.includes('email') || !prov.length;
  return `
      <section class="sys-sec" aria-labelledby="sys-acct">
        <div class="sec-head"><h2 class="h-sec" id="sys-acct">Account</h2></div>
        <div class="sys-grid">
      <div class="sys-card glass acct-main">
        <h3>Il tuo accesso</h3>
        <p>Sei dentro come <b>${esc(ss.email)}</b>. La libreria si salva online da sola.</p>
        <p class="status mono ${ss.status === 'error' ? 'err' : ''}" id="acct-status" role="status">${savedText(ss)}</p>
        <div class="row"><button class="btn danger" type="button" id="sign-out">Esci dall'account</button></div>
        <p class="hint">Esci solo da questo dispositivo. Rientrando, ritrovi tutto com'era.</p>
      </div>

      <div class="sys-card glass methods">
        <h3>Modi per entrare</h3>
        <ul class="method-list">
          ${hasEmail ? `<li><span class="m-ico">${ICON.user}</span><span>Email e password</span><span class="m-on mono">attivo</span></li>` : ''}
          <li><span class="m-ico">${ICON.google}</span><span>Google</span>${hasGoogle
            ? `<span class="m-on mono">collegato</span>${hasEmail ? '<button class="btn ghost danger m-act" type="button" id="g-unlink">Scollega</button>' : ''}`
            : '<button class="btn m-act" type="button" id="g-link">Collega Google</button>'}</li>
        </ul>
        <p class="status mono" id="g-msg" role="status"></p>
        <p class="hint">${hasGoogle ? 'Puoi entrare con Google o con la tua email: è sempre la stessa libreria.' : 'Collegando Google potrai entrare con un tocco, ritrovando questa libreria.'}</p>
      </div>

      <div class="sys-card glass acct-del">
        <h3>Elimina account</h3>
        <p>Cancella l'account e la libreria salvata online, su tutti i dispositivi. Se vuoi tenere i dati, prima esporta un backup da Dati, qui sopra.</p>
        <div class="row"><button class="btn danger" type="button" id="del-ask">Elimina account</button></div>
        <div class="del-confirm" id="del-confirm" hidden>
          <p><b>Non si può annullare.</b> Spariscono serie, volumi, profilo e obiettivi.</p>
          <label>Scrivi <span class="mono">elimina</span> per confermare<input class="field" id="del-word" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
          <div class="row">
            <button class="btn danger del-go" type="button" id="del-go" disabled>Elimina per sempre</button>
            <button class="btn ghost" type="button" id="del-no">Annulla</button>
          </div>
          <p class="status mono" id="del-msg" role="status"></p>
        </div>
      </div>
        </div>
      </section>`;
}

function bindAccount() {
  if (!$('#sign-out')) return;
  const delBox = $('#del-confirm');
  $('#del-ask').addEventListener('click', () => { delBox.hidden = false; $('#del-ask').hidden = true; $('#del-word').focus(); });
  $('#del-no').addEventListener('click', () => { delBox.hidden = true; $('#del-ask').hidden = false; $('#del-word').value = ''; $('#del-go').disabled = true; });
  $('#del-word').addEventListener('input', e => { $('#del-go').disabled = e.target.value.trim().toLowerCase() !== 'elimina'; });
  $('#del-go').addEventListener('click', async () => {
    const msg = $('#del-msg'), uid = UID;
    $$('#del-confirm button').forEach(b => (b.disabled = true));
    msg.classList.remove('err'); msg.innerHTML = '<span class="cur">elimino l\'account</span>';
    try {
      await Sync.deleteAccount();
      try { localStorage.removeItem(keyFor(uid)); } catch {}
      toast('Account eliminato. Grazie di aver usato Cardinal');
    } catch (err) {
      msg.classList.add('err'); msg.textContent = err.message;
      $('#del-no').disabled = false; $('#del-go').disabled = false;
    }
  });
  $('#sign-out').addEventListener('click', async () => { await Sync.signOut(); toast('Sei uscito dall\'account'); });
  const gAct = async (btn, fn) => {
    const msg = $('#g-msg');
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">attendo Google</span>';
    try { await fn(); } catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  };
  $('#g-link')?.addEventListener('click', e => gAct(e.currentTarget, () => Sync.linkGoogle()));
  $('#g-unlink')?.addEventListener('click', e => gAct(e.currentTarget, async () => {
    await Sync.unlinkGoogle(); toast('Google scollegato: entri con email e password'); renderSettings();
  }));
}

export function renderSettings() {
  const st = DB.settings;
  const custom = !PRESETS.some(p => p.hex.toLowerCase() === st.accent.toLowerCase());
  view.innerHTML = `
    <section class="sys">
      <div class="sys-head">
        <h1 class="h-title">Sistema</h1>
        <p class="sub">Come appare Cardinal, i tuoi dati e il tuo account. Le modifiche si applicano subito.</p>
      </div>
      ${NSFW ? nsfwCardHTML() : ''}

      <section class="sys-sec" aria-labelledby="sys-look">
        <div class="sec-head"><h2 class="h-sec" id="sys-look">Personalizza</h2></div>
        <div class="sys-grid">
      <div class="sys-card glass">
        <h3>Colore di sistema</h3>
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
        <h3>Vetro</h3>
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
        <h3>Titoli</h3>
        <p>Quale titolo mostrare per primo, quando AniList li ha entrambi.</p>
        <div class="seg" role="group" aria-label="Lingua dei titoli">
          <button type="button" data-titles="english" aria-pressed="${st.titles === 'english'}">Inglese</button>
          <button type="button" data-titles="romaji" aria-pressed="${st.titles === 'romaji'}">Originale (romaji)</button>
        </div>
      </div>

      <div class="sys-card glass">
        <h3>Atmosfera</h3>
        <div class="slider">
          <label for="s-depth">Biblioteca sullo sfondo</label><output id="o-depth" class="mono"></output>
          <input type="range" id="s-depth" min="0" max="1" step="0.05" value="${st.depth}">
        </div>
        <label class="switch"><span>Copertina in vetrina<small>La prima copertina di ogni serie sta di fronte sullo scaffale</small></span><input type="checkbox" id="s-face" ${st.faceOut ? 'checked' : ''}></label>
        <label class="switch"><span>Illustrazione sui dorsi<small>I dorsi in fila ricompongono la copertina. I volumi mancanti restano vuoti</small></span><input type="checkbox" id="s-art" ${st.spineArt ? 'checked' : ''}></label>
        <label class="switch"><span>Linee di scansione<small>Una trama leggera da monitor su tutta l'app</small></span><input type="checkbox" id="s-scan" ${st.scan ? 'checked' : ''}></label>
        <label class="switch"><span>Sequenza d'avvio<small>Il messaggio di sistema quando apri l'app</small></span><input type="checkbox" id="s-boot" ${st.boot ? 'checked' : ''}></label>
      </div>

        </div>
      </section>

      <section class="sys-sec" aria-labelledby="sys-data">
        <div class="sec-head"><h2 class="h-sec" id="sys-data">Dati</h2></div>
        <div class="sys-grid">
      <div class="sys-card glass">
        <h3>Backup</h3>
        <p>Un file con tutta la libreria, da tenere da parte o da importare su un altro dispositivo.</p>
        <div class="row">
          <button class="btn primary" type="button" id="export">Esporta backup</button>
          <label class="btn" for="import-file">Importa backup</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
        </div>
      </div>

      <div class="sys-card glass">
        <h3>Svuota libreria</h3>
        <p>Toglie tutte le serie e i volumi segnati. Liste, profilo e obiettivi restano.</p>
        <div class="row"><button class="btn danger" type="button" id="wipe">Svuota libreria</button></div>
      </div>
        </div>
      </section>

      ${accountHTML()}

      <section class="sys-sec" aria-labelledby="sys-app">
        <div class="sec-head"><h2 class="h-sec" id="sys-app">Cardinal</h2></div>
        <div class="sys-grid">
      <div class="sys-card glass">
        <h3>Novità</h3>
        <p>Stai usando Cardinal ${NEWS[0].v}, del ${newsDate(NEWS[0].date)}. Gli aggiornamenti arrivano da soli: quando ce n'è uno, Cardinal ti chiede di riavviarla.</p>
        <div class="row">
          <a class="btn primary" href="#/novita">Leggi le novità</a>
          <button class="btn" type="button" id="upd-check">Cerca aggiornamenti</button>
        </div>
      </div>

      <div class="sys-card glass">
        <h3>Crediti</h3>
        <p>Dati delle serie e trame da AniList.co, in inglese.</p>
        <p class="hint acct-legal"><a href="privacy.html">Privacy e condizioni d'uso</a></p>
      </div>
        </div>
      </section>
    </section>`;

  const setOut = () => {
    const pct = (el) => ((el.value - el.min) / (el.max - el.min)) * 100 + '%';
    /** @type {[string, (v: number) => string][]} */ ([['glass', v => Math.round(v * 100) + '%'], ['blur', v => v + 'px'], ['depth', v => Math.round(v * 100) + '%']]).forEach(([k, f]) => {
      const el = $('#s-' + k); el.style.setProperty('--p', pct(el)); $('#o-' + k).textContent = f(+el.value);
    });
  };
  setOut();
  const commitSetting = (k, v, redraw) => { DB.settings[k] = v; settingsTouched(); save(); applySettings(); if (redraw) renderSettings(); else setOut(); };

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
  bindNsfwCard();
  bindAccount();
  $('#s-art').addEventListener('change', e => commitSetting('spineArt', e.target.checked));
  $('#s-scan').addEventListener('change', e => commitSetting('scan', e.target.checked));
  $('#s-boot').addEventListener('change', e => commitSetting('boot', e.target.checked));
  $('#upd-check').addEventListener('click', e => {
    const b = e.currentTarget; b.disabled = true;
    checkUpdate(true).then(r => {
      b.disabled = false;
      toast(r === null ? 'Non riesco a controllare: sei offline?' : r ? "C'è un aggiornamento: lo sto scaricando" : "Hai già l'ultima versione");
    });
  });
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
      const now = Date.now();
      for (const id of Object.keys(DB.series)) if (!d.series[id]) DB.deleted[id] = now;
      DB.series = d.series;
      for (const id of Object.keys(DB.series)) touch(id);
      DB.settings = { ...DEFAULTS, ...d.settings }; settingsTouched();
      if (d.lists && typeof d.lists === 'object') for (const l of Object.values(d.lists)) if (l?.id && Array.isArray(l.items)) { DB.lists[l.id] = l; touchList(l.id); }
      save(); applySettings(); updateTopStat(); renderSettings();
      toast(`Backup importato: ${n} serie`);
    } catch { toast('Questo file non è un backup di Cardinal.'); }
    e.target.value = '';
  });
  $('#wipe').addEventListener('click', () => {
    const n = Object.keys(DB.series).length;
    if (!n) { toast('La libreria è già vuota'); return; }
    if (!confirm(`Svuotare la libreria? Togli ${n} serie e tutti i volumi segnati.`)) return;
    const backup = { ...DB.series };
    for (const id of Object.keys(backup)) bury(id);
    save(); updateTopStat();
    toast('Libreria svuotata', { label: 'Annulla', run: () => { DB.series = backup; for (const id of Object.keys(backup)) touch(id); save(); updateTopStat(); } });
  });
}
