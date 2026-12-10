// Cardinal: pagina Sistema.
import { $, $$, DEFAULTS, PRESETS, esc } from './core.js';
import { DB, bury, save, settingsTouched, touch, touchList } from './state.js';
import { NSFW, bindNsfwCard, nsfwCardHTML } from './nsfw.js';
import { applySettings, toast, updateTopStat } from './ui.js';
import { view } from './router.js';
import { checkUpdate, newsDate } from './updates.js';
import { NEWS } from '../news.js';

/* ============================================================
   SISTEMA (impostazioni)
   ============================================================ */
export function renderSettings() {
  const st = DB.settings;
  const custom = !PRESETS.some(p => p.hex.toLowerCase() === st.accent.toLowerCase());
  view.innerHTML = `
    <section class="sys">
      <div class="sys-head">
        <h1 class="h-title">Sistema</h1>
        <p class="sub">Colori, trasparenza e dati dell'archivio. Le modifiche si applicano subito.</p>
      </div>
      ${NSFW ? nsfwCardHTML() : ''}


      <div class="sys-card glass">
        <h2>Colore di sistema</h2>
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
        <h2>Vetro</h2>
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
        <h2>Atmosfera</h2>
        <div class="slider">
          <label for="s-depth">Biblioteca sullo sfondo</label><output id="o-depth" class="mono"></output>
          <input type="range" id="s-depth" min="0" max="1" step="0.05" value="${st.depth}">
        </div>
        <label class="switch"><span>Copertina in vetrina<small>La prima copertina di ogni serie sta di fronte sullo scaffale</small></span><input type="checkbox" id="s-face" ${st.faceOut ? 'checked' : ''}></label>
        <label class="switch"><span>Illustrazione sui dorsi<small>I dorsi in fila ricompongono la copertina. I volumi mancanti restano vuoti</small></span><input type="checkbox" id="s-art" ${st.spineArt ? 'checked' : ''}></label>
        <label class="switch"><span>Linee di scansione<small>Una trama leggera da monitor su tutta l'app</small></span><input type="checkbox" id="s-scan" ${st.scan ? 'checked' : ''}></label>
        <label class="switch"><span>Sequenza d'avvio<small>Il messaggio di sistema quando apri l'app</small></span><input type="checkbox" id="s-boot" ${st.boot ? 'checked' : ''}></label>
      </div>

      <div class="sys-card glass">
        <h2>Titoli</h2>
        <p>Quale titolo mostrare per primo, quando AniList li ha entrambi.</p>
        <div class="seg" role="group" aria-label="Lingua dei titoli">
          <button type="button" data-titles="english" aria-pressed="${st.titles === 'english'}">Inglese</button>
          <button type="button" data-titles="romaji" aria-pressed="${st.titles === 'romaji'}">Originale (romaji)</button>
        </div>
      </div>

      <div class="sys-card glass">
        <h2>Backup</h2>
        <p>Un file con tutta la libreria, da tenere da parte o da importare su un altro dispositivo.</p>
        <div class="row">
          <button class="btn primary" type="button" id="export">Esporta backup</button>
          <label class="btn" for="import-file">Importa backup</label>
          <input type="file" id="import-file" accept="application/json,.json" hidden>
          <button class="btn danger" type="button" id="wipe">Svuota libreria</button>
        </div>
        <p class="hint">Dati delle serie e trame da AniList.co, in inglese.</p>
      </div>

      <div class="sys-card glass">
        <h2>Novità</h2>
        <p>Stai usando Cardinal ${NEWS[0].v}, del ${newsDate(NEWS[0].date)}. Gli aggiornamenti arrivano da soli: quando ce n'è uno, Cardinal ti chiede di riavviarla.</p>
        <div class="row">
          <a class="btn primary" href="#/novita">Leggi le novità</a>
          <button class="btn" type="button" id="upd-check">Cerca aggiornamenti</button>
        </div>
      </div>
    </section>`;

  const setOut = () => {
    const pct = (el) => ((el.value - el.min) / (el.max - el.min)) * 100 + '%';
    [['glass', v => Math.round(v * 100) + '%'], ['blur', v => v + 'px'], ['depth', v => Math.round(v * 100) + '%']].forEach(([k, f]) => {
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
