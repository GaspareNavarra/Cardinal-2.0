// Cardinal: pagina Libreria e scaffali.
import { $, $$, MOTION, cssUrl, esc, hash } from './core.js';
import { DB, save, settingsTouched } from './state.js';
import { slotsOf, titleOf, totalOf, volWord } from './util.js';
import { NSFW, bindMerge, libList } from './nsfw.js';
import { ICON, softDialog, toast } from './ui.js';
import { fadeSwap, restoreLibrary, view } from './router.js';

/* ============================================================
   LIBRERIA
   ============================================================ */
// Il filtro per titolo vale solo finché resti in libreria; l'ordine (e il verso) si ricorda nelle impostazioni.
export let libUI = { filter: '' };
const SORTS = {
  recent: { name: 'Aggiunti di recente', top: 'Più recenti in alto', bottom: 'Più recenti in basso' },
  alpha: { name: 'Ordine alfabetico', top: 'Dalla A alla Z', bottom: 'Dalla Z alla A' },
  complete: { name: 'Più completi', top: 'Più completi in alto', bottom: 'Più completi in basso' },
  missing: { name: 'Più volumi mancanti', top: 'Più mancanti in alto', bottom: 'Più mancanti in basso' },
};
const sortKey = () => (SORTS[DB.settings.libSort] ? DB.settings.libSort : 'recent');
const dirLabel = () => SORTS[sortKey()][DB.settings.libFlip ? 'bottom' : 'top'];
// ordine diverso da quello di partenza: il pulsante dei filtri (telefono) mostra un pallino
const sortCustom = () => sortKey() !== 'recent' || !!DB.settings.libFlip;
let shelvesEntered = false;
export function setShelvesEntered(v) { shelvesEntered = v; }

/* ---------------- Medaglie per serie ---------------- */
// Oro: hai tutti i volumi pubblicati. Platino: li hai tutti e li hai letti tutti.
export const MEDAL = {
  au: { sym: 'Au', name: 'Oro', text: 'completata' },
  pt: { sym: 'Pt', name: 'Platino', text: 'serie completata e letta tutta' },
};
export const RANK = { au: 1, pt: 2 };
function covers(arr, t) { const st = new Set(arr || []); for (let i = 1; i <= t; i++) if (!st.has(i)) return false; return true; }
export function medalOf(s) {
  const t = s && totalOf(s);
  if (!t || !covers(s.owned, t)) return null;
  return covers(s.read, t) ? 'pt' : 'au';
}
export const medalHTML = (m, cls = '') => `<span class="medal ${m} ${cls}" aria-hidden="true"><i>${MEDAL[m].sym}</i></span>`;
const missingIn = (arr, t) => { const st = new Set(arr || []); let n = 0; for (let i = 1; i <= t; i++) if (!st.has(i)) n++; return n; };

export function medalLine(s) {
  const t = totalOf(s); if (!t) return '';
  const m = medalOf(s);
  if (m === 'pt') return `<div class="medal-line">${medalHTML('pt')}<p><b>Platino.</b> Serie completata e letta tutta.</p></div>`;
  if (m === 'au') { const n = missingIn(s.read, t); return `<div class="medal-line">${medalHTML('au')}<p><b>Oro.</b> Serie completata, ancora ${n} ${volWord(n)} da leggere per arrivare a Platino.</p></div>`; }
  const n = missingIn(s.owned, t);
  return `<div class="medal-line">${medalHTML('au', 'locked')}<p>${n === 1 ? 'Manca' : 'Mancano'} ${n} ${volWord(n)} per l'Oro.</p></div>`;
}

const spineH = s => 118 + (hash(s.id) % 6) * 8; // ogni serie ha la sua altezza, come i formati reali

// Dorsi illustrati: ogni dorso mostra la sua fetta della copertina, così la fila ricompone il disegno.
// Le posizioni sono in percentuale, quindi restano allineate anche quando i dorsi si stringono su mobile.
function sliceOf(n, w, h, i) {
  if (n * w * 1.5 >= h) return { size: `${n * 100}% auto`, x: n > 1 ? ((i - 1) / (n - 1)) * 100 : 50 };
  const imgW = h / 1.5;
  return { size: 'auto 100%', x: (((imgW - n * w) / 2 + (i - 1) * w) / (imgW - w)) * 100 };
}

const spineW = n => (n <= 12 ? 28 : n <= 24 ? 22 : n <= 48 ? 14 : n <= 90 ? 9 : 6);
export function spinesHTML(s) {
  const owned = new Set(s.owned || []), read = new Set(s.read || []);
  const n = slotsOf(s);
  const w = spineW(n);
  const cls = w < 20 ? (w < 12 ? ' thin hair' : ' thin') : '';
  const art = DB.settings.spineArt && s.cover;
  const title = esc(titleOf(s));
  const h = spineH(s);
  let html = '';
  for (let i = 1; i <= n; i++) {
    const on = owned.has(i);
    let st = `--w:${w}px;--i:${i - 1}`;
    if (on && art) { const sl = sliceOf(n, w, h, i); st += `;--bgs:${sl.size};--x:${sl.x.toFixed(2)}%`; }
    html += `<span class="spine${on ? (art ? ' art' : '') : ' ghost'}${read.has(i) ? ' read' : ''}${cls}" style="${st}">${on && !cls && !art ? `<b class="sp-t">${title}</b>` : ''}<i class="sp-n">${i}</i></span>`;
  }
  return html;
}

export function faceHTML(s) {
  if (!DB.settings.faceOut || !(s.thumb || s.cover)) return '';
  return `<span class="face" aria-hidden="true"><img src="${esc(s.thumb || s.cover)}" alt="" loading="lazy" decoding="async"></span>`;
}

export function runStyle(s, k) {
  const n = slotsOf(s);
  return `--c:${esc(s.color || DB.settings.accent)};--h:${spineH(s)}px;--g:${n > 60 ? 1 : 2}px;--cover:${esc(cssUrl(s.thumb || s.cover))};--art:${esc(cssUrl(s.cover || s.thumb))};--k:${k}`;
}

/* ---------------- Scaffali a contenitori dinamici ----------------
   Ogni serie sullo scaffale è un guscio leggero (link, titolo, conteggio) largo quanto lo sarebbe con i dorsi dentro:
   la larghezza si calcola qui (runInner), senza misurare la pagina. I dorsi e la copertina in vetrina (centinaia di
   elementi) entrano solo quando la serie si avvicina allo schermo e si tolgono quando si allontana, come in una lista
   che ricicla le righe: con centinaia di serie la libreria si apre e si ridisegna subito e scorre leggera.
   Le mensole del primo schermo si riempiono subito, così non si vedono mai vuote. */
let measureCtx = null;
const textW = (t, font) => { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = font; return measureCtx.measureText(t).width; };
function runInner(s, count, medal) {
  const n = slotsOf(s);
  const g = n > 60 ? 1 : 2; // spazio tra i dorsi (anche tra copertina in vetrina e primo dorso)
  const spines = n ? n * spineW(n) + (n - 1) * g : 22;
  const face = DB.settings.faceOut && (s.thumb || s.cover) ? spineH(s) * 2 / 3 + 10 + g : 0;
  // etichetta: titolo intero (.tag-t, .78rem) + medaglia + conteggio (.tag-n, 11px), con i loro spazi; rem come in styles.css.
  // 4 px in più: la misura del canvas può stare un pelo sotto quella della pagina (meglio un filo d'aria che il titolo tagliato)
  const rem = Math.min(18, Math.max(16, innerWidth * .0025 + 12.5));
  const tag = 8 + textW(titleOf(s), `500 ${rem * .78}px "Chakra Petch", system-ui, sans-serif`) + 8 + (medal ? 26 : 0) + textW(count, '11px "JetBrains Mono", ui-monospace, monospace');
  return Math.ceil(Math.max(spines + face, tag));
}
function fillRun(el) {
  if (el.dataset.full) return;
  const s = DB.series[el.dataset.id]; if (!s) return;
  el.firstElementChild.innerHTML = faceHTML(s) + (spinesHTML(s) || '<span class="spine ghost" style="--w:22px"><i class="sp-n">?</i></span>');
  el.dataset.full = '1';
}
function emptyRun(el) {
  if (!el.dataset.full) return;
  el.firstElementChild.textContent = '';
  delete el.dataset.full;
}
let shelfIO = null;
function watchRuns(box, widths) {
  shelfIO?.disconnect();
  // il primo schermo subito: righe che ci stanno in altezza (+2) per la larghezza della finestra (stima per eccesso)
  const budget = innerWidth * (Math.ceil(innerHeight / 180) + 2);
  let used = 0;
  for (const [k, el] of [...box.children].entries()) { if (used > budget) break; fillRun(el); used += widths[k] + 28; }
  shelfIO = new IntersectionObserver(entries => {
    for (const e of entries) {
      // la libreria tenuta da parte (main.kept) risulta invisibile: non va svuotata, al ritorno deve essere com'era
      if (e.target.closest('.kept')) continue;
      if (e.isIntersecting) fillRun(e.target); else emptyRun(e.target);
    }
  }, { rootMargin: '900px 0px' });
  for (const el of box.children) shelfIO.observe(el);
}

export function renderLibrary() {
  if (restoreLibrary()) return; // tornando da una scheda: la libreria era solo nascosta
  const all = libList();
  const libName = NSFW ? 'Libreria +18' : 'Libreria';
  const mergeBtn = NSFW ? `<button class="btn ghost nsfw-merge" type="button" id="nsfw-merge" aria-pressed="${!!DB.settings.nsfwMerge}">${DB.settings.nsfwMerge ? 'Librerie unite' : 'Unisci le librerie'}</button>` : '';
  const vols = all.reduce((n, s) => n + s.owned.length, 0);

  if (!all.length) {
    view.innerHTML = `
      <section class="lib">
        <div class="lib-head"><div><h1 class="h-title">${libName}</h1>${mergeBtn}</div></div>
        <div class="empty glass">
          <div class="ghost-row" aria-hidden="true">${[1, 2, 3, 4, 5].map(i => `<span class="spine ghost" style="--h:${70 + i * 9}px;--w:24px"><i class="sp-n">${i}</i></span>`).join('')}</div>
          <h2>${NSFW ? 'La libreria +18 è vuota' : 'Gli scaffali sono vuoti'}</h2>
          <p>${NSFW ? 'Qui stanno solo i manga per adulti, separati dalla libreria principale. Quello che aggiungi da Cerca in questa modalità finisce qui.' : "Cerca un manga e segna i volumi che hai già, anche se sono sparsi: l'1, il 2, l'8 e il 12 vanno benissimo."}</p>
          <a class="btn primary" href="#/cerca">Cerca un manga</a>
        </div>
      </section>`;
    bindMerge();
    return;
  }

  view.innerHTML = `
    <section class="lib">
      <div class="lib-head">
        <div>
          <h1 class="h-title">${libName}</h1>${mergeBtn}
          <p class="sub">${all.length} serie e ${vols} ${volWord(vols)} sugli scaffali</p>
        </div>
        <div class="lib-view seg glass" role="group" aria-label="Aspetto dello scaffale">
          <button type="button" data-look="art" aria-pressed="${DB.settings.faceOut && DB.settings.spineArt}">Con copertine</button>
          <button type="button" data-look="plain" aria-pressed="${!DB.settings.faceOut && !DB.settings.spineArt}">Solo dorsi</button>
        </div>
        <div class="lib-tools glass" role="search">
          <input class="field" id="lib-filter" type="search" autocomplete="off" placeholder="Filtra per titolo" value="${esc(libUI.filter)}" aria-label="Filtra la libreria per titolo">
          <select class="field" id="lib-sort" aria-label="Ordina">
            ${Object.entries(SORTS).map(([k, o]) => `<option value="${k}">${o.name}</option>`).join('')}
          </select>
          <button class="btn sort-dir" type="button" id="lib-dir" aria-pressed="${!!DB.settings.libFlip}" aria-label="${dirLabel()}" title="${dirLabel()}">${ICON.dir}</button>
          <button class="btn lib-opts" type="button" id="lib-opts" aria-haspopup="dialog" aria-label="Ordina la libreria" title="Ordina la libreria">${ICON.filters}<i class="lib-dot"${sortCustom() ? '' : ' hidden'}></i></button>
        </div>
      </div>
      <div class="shelves" id="shelves"></div>
    </section>`;
  $('#lib-sort').value = sortKey();
  $('#lib-filter').addEventListener('input', e => { libUI.filter = e.target.value; drawShelves(); });
  $('#lib-sort').addEventListener('change', e => setSort(e.target.value));
  $('#lib-dir').addEventListener('click', () => { setSort(sortKey(), !DB.settings.libFlip); toast(dirLabel()); });
  $('#lib-opts').addEventListener('click', openSortPanel);
  $$('[data-look]').forEach(b => b.addEventListener('click', () => {
    const on = b.dataset.look === 'art';
    DB.settings.faceOut = on; DB.settings.spineArt = on; settingsTouched(); save();
    $$('[data-look]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    fadeSwap($('#shelves', view), drawShelves);
  }));
  bindMerge();
  drawShelves();
}

// Cambia ordine e verso, aggiorna i comandi (barra su computer, pallino su telefono) e ridisegna gli scaffali.
function setSort(key, flip = !!DB.settings.libFlip) {
  DB.settings.libSort = key; DB.settings.libFlip = flip; settingsTouched(); save();
  const sel = $('#lib-sort'); if (sel) sel.value = key;
  const b = $('#lib-dir');
  if (b) { b.setAttribute('aria-pressed', String(flip)); b.setAttribute('aria-label', dirLabel()); b.title = dirLabel(); }
  const dot = $('#lib-opts .lib-dot'); if (dot) dot.hidden = !sortCustom();
  fadeSwap($('#shelves', view), drawShelves);
}

// Telefono: al posto di menu e freccia c'è un'icona che apre questo pannello. Le scelte valgono subito.
function openSortPanel() {
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg sort-dlg';
  dlg.setAttribute('aria-labelledby', 'so-h');
  const draw = () => {
    const k = sortKey(), o = SORTS[k];
    dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="so-h">Ordina la libreria</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <div class="so-list" role="group" aria-label="Ordine">
        ${Object.entries(SORTS).map(([key, s]) => `<button type="button" class="so-pick" data-sort="${key}" aria-pressed="${key === k}">${s.name}${key === k ? ICON.check : ''}</button>`).join('')}
      </div>
      <p class="dl-lab">Verso</p>
      <div class="seg so-dir" role="group" aria-label="Verso">
        <button type="button" data-flip="0" aria-pressed="${!DB.settings.libFlip}">${o.top}</button>
        <button type="button" data-flip="1" aria-pressed="${!!DB.settings.libFlip}">${o.bottom}</button>
      </div>
      <div class="row sh-acts"><button class="btn primary" value="x">Fatto</button></div>
    </form>`;
    $$('[data-sort]', dlg).forEach(b => b.addEventListener('click', () => { setSort(b.dataset.sort); draw(); $(`[data-sort="${b.dataset.sort}"]`, dlg).focus(); }));
    $$('[data-flip]', dlg).forEach(b => b.addEventListener('click', () => { setSort(sortKey(), b.dataset.flip === '1'); draw(); $(`[data-flip="${b.dataset.flip}"]`, dlg).focus(); }));
  };
  draw();
  document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  softDialog(dlg).showModal();
}

export function drawShelves() {
  const q = libUI.filter.trim().toLowerCase();
  let list = libList().filter(s => !q || [s.titleEnglish, s.titleRomaji, s.titleNative].some(t => t && t.toLowerCase().includes(q)));
  const ratio = s => s.owned.length / (slotsOf(s) || 1);
  const sorters = {
    recent: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    alpha: (a, b) => titleOf(a).localeCompare(titleOf(b), 'it'),
    complete: (a, b) => ratio(b) - ratio(a) || b.owned.length - a.owned.length,
    missing: (a, b) => (slotsOf(b) - b.owned.length) - (slotsOf(a) - a.owned.length),
  };
  list.sort(sorters[sortKey()]);
  if (DB.settings.libFlip) list.reverse();

  const box = $('#shelves');
  if (!list.length) {
    box.innerHTML = `<p class="sub" style="padding:20px 0">Nessuna serie contiene “${esc(libUI.filter)}”.</p>`;
    return;
  }
  const widths = [];
  box.innerHTML = list.map((s, k) => {
    const total = totalOf(s);
    const count = total ? `${s.owned.length}/${total}` : `${s.owned.length}`;
    const medal = medalOf(s);
    const label = `${titleOf(s)}: ${s.owned.length} ${volWord(s.owned.length)}${total ? ` su ${total}` : ''}${medal ? `, medaglia ${MEDAL[medal].name}` : ''}`;
    const rw = widths[k] = runInner(s, count, medal);
    // guscio: i dorsi li mette fillRun quando la serie è vicina allo schermo
    return `<a class="run" href="#/manga/${s.id}" data-id="${s.id}" style="${runStyle(s, k)};--rw:${rw}px" aria-label="${esc(label)}" title="${esc(titleOf(s))}">
      <span class="spines"></span>
      <span class="tag"><span class="tag-t">${esc(titleOf(s))}</span>${medal ? medalHTML(medal, 'mini') : ''}<span class="tag-n mono">${count}</span></span>
    </a>`;
  }).join('');
  watchRuns(box, widths);
  if (!shelvesEntered && MOTION) {
    box.classList.add('enter');
    setTimeout(() => box.classList.remove('enter'), 1500 + Math.min(list.length, 12) * 60);
  }
  shelvesEntered = true;
}
