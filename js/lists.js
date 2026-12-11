// Cardinal: liste e link pubblici.
import { $, $$, MOTION, esc } from './core.js';
import { DB, Sync, bury, buryList, save, signedIn, syncLoaded, touchList } from './state.js';
import { titleOf, totalOf, volWord } from './util.js';
import { NSFW, adultOf, cleanList, libList } from './nsfw.js';
import { ensureInLib, parseRange, setVols } from './series.js';
import { ICON, softDialog, toast } from './ui.js';
import { go, view } from './router.js';
import { RANK, faceHTML, medalHTML, medalOf, runStyle, spinesHTML } from './library.js';
import { announceMedal, profileOf } from './profile.js';

/* ============================================================
   LISTE (#/liste): volumi mancanti e liste con nome
   ============================================================
   "Volumi mancanti" si calcola dalla libreria (solo le serie con il totale noto).
   Le liste con nome (DB.lists) le crea l'utente: ogni voce è una serie, tutta o solo alcuni volumi, con titolo
   e copertina copiati dentro, così si vede anche una serie che non è in libreria. Si salvano online come le
   serie (tabella user_lists, vince la modifica più recente): ogni modifica passa da touchList(id), poi save(). */
const listId = () => { const b = new Uint8Array(8); crypto.getRandomValues(b); return [...b].map(x => x.toString(36).padStart(2, '0')).join(''); };

// [1,2,3,5,7,8] → "1–3, 5, 7, 8"
function fmtRanges(arr) {
  const v = [...new Set(arr)].filter(n => n > 0).sort((a, b) => a - b), out = [];
  for (let i = 0; i < v.length; i++) {
    let j = i; while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    out.push(j > i + 1 ? `${v[i]}–${v[j]}` : j === i + 1 ? `${v[i]}, ${v[j]}` : `${v[i]}`);
    i = j;
  }
  return out.join(', ');
}
const volsLabel = v => `${v.length === 1 ? 'Volume' : 'Volumi'} ${fmtRanges(v)}`;
const missingOf = s => { const t = totalOf(s); if (!t) return null; const own = new Set(s.owned || []), out = []; for (let i = 1; i <= t; i++) if (!own.has(i)) out.push(i); return out; };
function missingData(list = libList()) {
  const rows = [], unknown = [];
  for (const s of list) { const m = missingOf(s); if (m == null) unknown.push(s); else if (m.length) rows.push({ s, vols: m }); }
  const byTitle = (a, b) => titleOf(a).localeCompare(titleOf(b), 'it');
  rows.sort((a, b) => byTitle(a.s, b.s)); unknown.sort(byTitle);
  return { rows, unknown, vols: rows.reduce((n, r) => n + r.vols.length, 0) };
}

const itemSnap = s => ({ ...(adultOf(s) ? { adult: true } : {}), id: Number(s.id), titleRomaji: s.titleRomaji || null, titleEnglish: s.titleEnglish || null, titleNative: s.titleNative || null, thumb: s.thumb || s.cover || null, color: s.color || null });
// se la serie è in libreria, titoli e copertina vengono da lì (più aggiornati della copia nella voce)
const itemSeries = it => ({ ...it, ...(DB.series[it.id] ? itemSnap(DB.series[it.id]) : {}) });
const itemsNow = l => l.items.filter(it => NSFW || !adultOf(itemSeries(it)));
const itemVols = it => (it.vols?.length ? volsLabel(it.vols) : 'Tutta la serie');
export const listsWith = id => Object.values(DB.lists).filter(l => l.items.some(i => i.id === Number(id)));
const listsSorted = () => Object.values(DB.lists).filter(l => l.id !== BUY_ID).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
function countText(l) {
  const items = itemsNow(l);
  if (!items.length) return 'Vuota';
  const v = items.reduce((n, i) => n + (i.vols?.length || 0), 0);
  return `${items.length} serie${v ? `, ${v} ${volWord(v)} scelti` : ''}`;
}
// un campo della pagina è in uso: la sincronizzazione non ridisegna sopra quello che stai scrivendo
export const listEditing = () => !!document.activeElement?.matches?.('main#view input, dialog input');

/* testo da copiare o mandare (WhatsApp, note…) */
const listText = (title, rows) => [title, '', ...rows.map(r => `• ${r.t}: ${r.v}`)].join('\n');
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('Copiata'); return; } catch {}
  const ta = Object.assign(document.createElement('textarea'), { value: text });
  ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  toast(ok ? 'Copiata' : 'Il browser non mi lascia copiare il testo.');
}
// Copia = la lista come testo; Invia = il link pubblico (send riceve il pulsante toccato)
const textTools = () => `<button class="btn" type="button" id="lst-copy">${ICON.copy}Copia</button><button class="btn" type="button" id="lst-send">${ICON.share}Invia</button>`;
function bindTextTools(textOf, send) {
  $('#lst-copy', view)?.addEventListener('click', () => copyText(textOf()));
  $('#lst-send', view)?.addEventListener('click', e => send(e.currentTarget));
}

export function renderLists(b) {
  if (b === 'mancanti') renderMissing();
  else if (b === BUY_ID) renderBuy();
  else if (b) renderListPage(b);
  else renderListsHome();
}

const listBack = () => `<a class="btn ghost back" href="#/liste">${ICON.back}Liste</a>`;
const ghostIcon = () => [1, 2, 3, 4].map(i => `<span class="spine${i % 2 ? '' : ' ghost'}" style="--c:var(--accent);--h:${30 + i * 4}px;--w:9px"></span>`).join('');

function renderListsHome() {
  const md = missingData(), lists = listsSorted(), none = !libList().length;
  view.innerHTML = `
    <section class="lists">
      <div class="lst-intro">
        <h1 class="h-title">Liste</h1>
        <p class="sub">I volumi mancanti e le liste con un nome, da tenere a portata di mano o da mandare a qualcuno.</p>
      </div>
      <a class="lst-card glass lst-auto" href="#/liste/mancanti">
        <span class="lst-ico" aria-hidden="true">${ghostIcon()}</span>
        <span class="lst-main"><b>Volumi mancanti</b><small>${md.vols ? `${md.vols} ${volWord(md.vols)} in ${md.rows.length} serie` : none ? 'La libreria è vuota' : 'Le serie sono tutte complete'}</small></span>
        <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
      </a>
      <a class="lst-card glass lst-auto lst-buy" href="#/liste/${BUY_ID}">
        <span class="lst-ico" aria-hidden="true">${ICON.cart}</span>
        <span class="lst-main"><b>Da comprare</b><small>${buyText(DB.lists[BUY_ID])}</small></span>
        <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
      </a>
      ${none ? '' : `<button class="lst-card glass lst-share" type="button" id="lst-lib">
        <span class="lst-ico" aria-hidden="true">${ICON.link}</span>
        <span class="lst-main"><b>Condividi la libreria</b><small>${libShareText()}</small></span>
        <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
      </button>`}
      <div class="lst-sec">
        <h2 class="h-sec">Le tue liste</h2>
        <button class="btn" type="button" id="lst-new" aria-expanded="false" aria-controls="lst-form">${ICON.plus}Nuova lista</button>
      </div>
      <form class="lst-form glass" id="lst-form" hidden>
        <input class="field" id="lst-name" maxlength="60" autocomplete="off" placeholder="Es. Da comprare a Lucca" aria-label="Nome della nuova lista" required>
        <button class="btn primary" type="submit">Crea</button>
      </form>
      ${lists.length
        ? `<div class="lst-grid">${lists.map(listCardHTML).join('')}</div>`
        : `<p class="sub lst-none">Non hai ancora liste. Creane una qui, oppure apri una serie e tocca «Aggiungi a una lista».</p>`}
    </section>`;
  $('#lst-lib')?.addEventListener('click', e => openShareDialog('library', null, 'Tutta la libreria', e.currentTarget));
  $('#lst-new').addEventListener('click', e => {
    const f = $('#lst-form'), open = f.hidden;
    f.hidden = !open; e.currentTarget.setAttribute('aria-expanded', String(open));
    if (open) $('#lst-name').focus();
  });
  $('#lst-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#lst-name').value.trim(); if (!name) return;
    const id = createList(name); save();
    go(`#/liste/${id}`);
  });
}
function createList(name) {
  const id = listId(), now = Date.now();
  DB.lists[id] = { id, name: name.slice(0, 60), items: [], createdAt: now, updatedAt: now };
  touchList(id);
  return id;
}
function listCardHTML(l) {
  const thumbs = itemsNow(l).slice(0, 4).map(itemSeries)
    .map(s => s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy" decoding="async">` : `<i style="--c:${esc(s.color || 'var(--accent)')}"></i>`).join('');
  return `<a class="lst-card glass" href="#/liste/${esc(l.id)}">
    <span class="lst-thumbs" aria-hidden="true">${thumbs || ghostIcon()}</span>
    <span class="lst-main"><b>${esc(l.name)}</b><small>${countText(l)}</small></span>
    <span class="lst-go" aria-hidden="true">${ICON.chev}</span>
  </a>`;
}
function itemRowHTML(s, volsText, n, extra = '') {
  const t = esc(titleOf(s));
  return `<li class="lst-item" style="--c:${esc(s.color || DB.settings.accent)}">
    <a class="lst-cv" href="#/manga/${s.id}" tabindex="-1" aria-hidden="true">${s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy" decoding="async">` : ''}</a>
    <div class="lst-txt"><a class="lst-t" href="#/manga/${s.id}">${t}</a><span class="lst-v">${esc(volsText)}</span></div>
    ${n != null ? `<span class="lst-n mono" aria-hidden="true">${n}</span>` : ''}${extra}
  </li>`;
}

function renderMissing() {
  const md = missingData(), title = 'Volumi mancanti';
  view.innerHTML = `
    ${listBack()}
    <section class="lists">
      <div class="lst-top">
        <div>
          <h1 class="h-title">${title}</h1>
          <p class="sub">${md.vols ? `${md.vols} ${volWord(md.vols)} in ${md.rows.length} serie. Si aggiorna da sola quando segni i volumi che hai.` : 'Hai tutti i volumi delle serie di cui si conosce il totale.'}</p>
        </div>
        ${md.vols ? `<div class="row lst-actions">${textTools()}</div>` : ''}
      </div>
      ${md.rows.length ? `<ul class="lst-items">${md.rows.map(r => itemRowHTML(r.s, volsLabel(r.vols), r.vols.length, buyBtnHTML(r.s, r.vols))).join('')}</ul>` : ''}
      ${md.unknown.length ? `<p class="hint lst-unknown">Non contate perché non si sa quanti volumi hanno: ${md.unknown.map(s => `<a href="#/manga/${s.id}">${esc(titleOf(s))}</a>`).join(', ')}. Il totale si può scrivere nella pagina della serie.</p>` : ''}
    </section>`;
  bindTextTools(() => listText(title, md.rows.map(r => ({ t: titleOf(r.s), v: fmtRanges(r.vols) }))), from => openShareDialog('missing', null, title, from));
  $$('[data-buy]', view).forEach(b => b.addEventListener('click', () => {
    const r = md.rows.find(x => String(x.s.id) === b.dataset.buy); if (!r) return;
    addToBuy(r.s, r.vols);
    b.outerHTML = buyBtnHTML(r.s, r.vols);
    toast(`In «Da comprare»: ${volsLabel(r.vols).toLowerCase()}`, { label: 'Apri', run: () => go(`#/liste/${BUY_ID}`) });
  }));
}

function renderListPage(id) {
  const l = DB.lists[id];
  if (!l) {
    view.innerHTML = `${listBack()}<div class="empty glass"><h2>Lista non trovata</h2><p>Forse è stata eliminata, anche da un altro dispositivo.</p><a class="btn primary" href="#/liste">Torna alle liste</a></div>`;
    return;
  }
  const shownItems = itemsNow(l), items = shownItems.map(itemSeries);
  const tools = it => {
    const t = esc(titleOf(itemSeries(it)));
    return `<div class="lst-tools">
      ${shownItems.length > 1 ? `<button class="btn ghost lst-grip" type="button" data-grip="${it.id}" aria-label="Sposta ${t}: trascina, o usa le frecce su e giù" title="Trascina per spostare">${ICON.grip}</button>` : ''}
      <button class="btn ghost" type="button" data-edit="${it.id}" aria-label="Cambia i volumi di ${t}" title="Cambia i volumi">${ICON.edit}</button>
      <button class="btn ghost" type="button" data-drop="${it.id}" aria-label="Togli ${t} dalla lista" title="Togli dalla lista">${ICON.close}</button>
    </div>
    <form class="lst-edit" data-for="${it.id}" hidden>
      <input class="field mono" value="${esc(it.vols?.length ? fmtRanges(it.vols) : '')}" placeholder="Vuoto = tutta la serie" autocomplete="off" aria-label="Volumi di ${t}, ad esempio 3, 5-7. Vuoto per tutta la serie">
      <button class="btn primary" type="submit">Salva</button>
    </form>`;
  };
  view.innerHTML = `
    ${listBack()}
    <section class="lists">
      <div class="lst-top">
        <div class="lst-title">
          <h1 class="h-title" id="lst-h">${esc(l.name)}</h1>
          <form class="lst-rename" id="lst-rename" hidden>
            <input class="field" id="lst-rn" maxlength="60" value="${esc(l.name)}" autocomplete="off" aria-label="Nome della lista" required>
            <button class="btn primary" type="submit">Salva</button>
            <button class="btn ghost" type="button" id="lst-rn-x">Annulla</button>
          </form>
          <p class="sub">${countText(l)}</p>
        </div>
        <div class="row lst-actions">
          ${items.length ? textTools() : ''}
          <button class="btn ghost" type="button" id="lst-ren">${ICON.edit}Rinomina</button>
          <button class="btn danger" type="button" id="lst-del">Elimina lista</button>
        </div>
      </div>
      ${items.length
        ? `<ul class="lst-items">${shownItems.map((it, k) => itemRowHTML(items[k], itemVols(it), null, tools(it))).join('')}</ul>`
        : `<div class="empty glass lst-empty"><h2>La lista è vuota</h2><p>Apri una serie, dalla libreria o da Cerca, e tocca «Aggiungi a una lista».</p><a class="btn primary" href="#/cerca">Cerca un manga</a></div>`}
    </section>`;

  bindTextTools(() => listText(l.name, itemsNow(l).map(it => ({ t: titleOf(itemSeries(it)), v: it.vols?.length ? `${it.vols.length === 1 ? 'volume' : 'volumi'} ${fmtRanges(it.vols)}` : 'tutta la serie' }))), from => openShareDialog('list', id, l.name, from));
  const renaming = on => { $('#lst-h').hidden = on; $('#lst-rename').hidden = !on; $('#lst-ren').hidden = on; if (on) $('#lst-rn').select(); else $('#lst-ren').focus(); };
  $('#lst-ren').addEventListener('click', () => renaming(true));
  $('#lst-rn-x').addEventListener('click', () => renaming(false));
  $('#lst-rename').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#lst-rn').value.trim(); if (!name) return;
    l.name = name.slice(0, 60); touchList(id); save(); renderListPage(id);
  });
  $('#lst-del').addEventListener('click', () => {
    const backup = DB.lists[id];
    buryList(id); save(); go('#/liste');
    toast(`Lista «${backup.name}» eliminata`, { label: 'Annulla', run: () => { DB.lists[id] = backup; touchList(id); save(); if (location.hash === '#/liste') renderListsHome(); } });
  });
  $$('[data-edit]', view).forEach(b => b.addEventListener('click', () => {
    const f = $(`.lst-edit[data-for="${b.dataset.edit}"]`, view);
    f.hidden = !f.hidden; if (!f.hidden) f.querySelector('input').focus();
  }));
  $$('.lst-edit', view).forEach(f => f.addEventListener('submit', e => {
    e.preventDefault();
    const it = l.items.find(i => i.id === Number(f.dataset.for)); if (!it) return;
    const raw = f.querySelector('input').value.trim();
    const set = raw ? parseRange(raw) : null;
    if (raw && !set) { toast('Scrivi i volumi così: 3, 5-7'); return; }
    it.vols = set ? [...set].sort((a, b) => a - b) : null;
    touchList(id); save(); renderListPage(id);
  }));
  bindReorder($('.lst-items', view), l, id);
  $$('[data-drop]', view).forEach(b => b.addEventListener('click', () => {
    const k = l.items.findIndex(i => i.id === Number(b.dataset.drop)); if (k < 0) return;
    const [gone] = l.items.splice(k, 1);
    touchList(id); save(); renderListPage(id);
    toast(`${titleOf(itemSeries(gone))} tolta dalla lista`, { label: 'Annulla', run: () => {
      const cur = DB.lists[id]; if (!cur || cur.items.some(i => i.id === gone.id)) return;
      cur.items.splice(Math.min(k, cur.items.length), 0, gone); touchList(id); save();
      if (location.hash === `#/liste/${id}`) renderListPage(id);
    } });
  }));
}

/* Riordinare una lista trascinando la maniglia (richiesta dell'utente), o con le frecce su/giù sulla maniglia.
   Le voci nascoste (+18 fuori dalla modalità +18) restano ai loro posti: si riordinano solo quelle che vedi. */
function bindReorder(ul, l, id) {
  if (!ul) return;
  const rows = () => $$(':scope > .lst-item', ul);
  const idOf = li => Number(li.querySelector('[data-grip]').dataset.grip);
  const commitOrder = (ids, focusId) => {
    const shown = new Set(ids), byId = new Map(l.items.map(i => [i.id, i]));
    const rest = l.items.filter(i => !shown.has(i.id));
    let k = 0, r = 0;
    l.items = l.items.map(i => (shown.has(i.id) ? byId.get(ids[k++]) : rest[r++]));
    touchList(id); save(); renderListPage(id);
    if (focusId != null) $(`[data-grip="${focusId}"]`, view)?.focus();
  };
  ul.addEventListener('keydown', e => {
    const g = e.target.closest('[data-grip]'); if (!g || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const ids = rows().map(idOf), from = ids.indexOf(Number(g.dataset.grip)), to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= ids.length) return;
    const [m] = ids.splice(from, 1); ids.splice(to, 0, m);
    commitOrder(ids, m);
  });
  ul.addEventListener('pointerdown', e => {
    const g = e.target.closest('[data-grip]'); if (!g || e.button > 0) return;
    e.preventDefault();
    const list = rows(), li = g.closest('.lst-item'), from = list.indexOf(li);
    if (list.length < 2) return;
    const rects = list.map(x => x.getBoundingClientRect());
    const gap = list.length > 1 ? Math.max(0, rects[1].top - rects[0].bottom) : 0, step = rects[from].height + gap;
    const y0 = e.clientY;
    let to = from;
    g.setPointerCapture(e.pointerId);
    li.classList.add('dragging'); ul.classList.add('sorting');
    navigator.vibrate?.(10);
    const move = ev => {
      const dy = Math.max(rects[0].top - rects[from].top, Math.min(rects.at(-1).bottom - rects[from].bottom, ev.clientY - y0));
      li.style.transform = `translateY(${dy}px)`;
      const c = rects[from].top + rects[from].height / 2 + dy;
      const nTo = list.filter((x, i) => i !== from && rects[i].top + rects[i].height / 2 <= c).length;
      if (nTo !== to) navigator.vibrate?.(4);
      to = nTo;
      list.forEach((x, i) => {
        if (i === from) return;
        const s = from < to && i > from && i <= to ? -step : from > to && i >= to && i < from ? step : 0;
        x.style.transform = s ? `translateY(${s}px)` : '';
      });
    };
    const up = () => {
      g.removeEventListener('pointermove', move); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up);
      ul.classList.remove('sorting'); li.classList.remove('dragging');
      if (to === from) { list.forEach(x => (x.style.transform = '')); return; }
      const ids = list.map(idOf); const [m] = ids.splice(from, 1); ids.splice(to, 0, m);
      commitOrder(ids);
    };
    g.addEventListener('pointermove', move); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
  });
}

/* "Aggiungi a una lista" dalla scheda di una serie: tutta la serie o alcuni volumi (se la serie è in libreria
   sono già scritti quelli che mancano), poi si tocca la lista, o se ne crea una nuova al volo. */
export function openListDialog(s, from) {
  const lib = DB.series[s.id], miss = lib ? missingOf(lib) : null;
  let mode = miss?.length ? 'some' : 'all';
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg';
  dlg.setAttribute('aria-labelledby', 'dl-h');
  const lists = listsSorted();
  const inList = l => l.items.find(i => i.id === Number(s.id));
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="dl-h">Aggiungi a una lista</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <p class="dl-t">${esc(titleOf(s))}</p>
      <div class="seg dl-mode" role="group" aria-label="Cosa mettere in lista">
        <button type="button" data-dm="all">Tutta la serie</button>
        <button type="button" data-dm="some">Alcuni volumi</button>
      </div>
      <div class="dl-vols">
        <input class="field mono" id="dl-v" autocomplete="off" placeholder="Es. 3, 5-7" value="${miss?.length ? fmtRanges(miss) : ''}" aria-label="Volumi da mettere in lista" aria-describedby="dl-vh">
        <p class="hint" id="dl-vh">${miss?.length ? 'Ci sono già i volumi che ti mancano: cambiali come vuoi.' : 'Numeri separati da virgole, col trattino per gli intervalli.'}</p>
      </div>
      <p class="dl-lab">In quale lista?</p>
      <ul class="dl-lists">${buyPickHTML(s)}${lists.map(l => { const it = inList(l); return `<li><button type="button" class="dl-pick" data-list="${esc(l.id)}"><span>${esc(l.name)}</span><small>${it ? `C'è già: ${esc(itemVols(it).toLowerCase())}` : countText(l)}</small></button></li>`; }).join('')}</ul>
      <div class="dl-new">
        <input class="field" id="dl-name" maxlength="60" autocomplete="off" placeholder="${lists.length ? 'Oppure una lista nuova' : 'Nome della lista, es. Regali'}" aria-label="Nome di una nuova lista">
        <button class="btn${lists.length ? '' : ' primary'}" type="button" id="dl-create">${ICON.plus}Crea${lists.length ? '' : ' e aggiungi'}</button>
      </div>
      <p class="dl-err" id="dl-err" role="alert"></p>
    </form>`;
  document.body.append(dlg);
  const err = msg => { $('#dl-err', dlg).textContent = msg || ''; };
  const setMode = m => {
    mode = m;
    $$('[data-dm]', dlg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dm === m)));
    $('.dl-vols', dlg).hidden = m !== 'some'; err();
  };
  setMode(mode);
  $$('[data-dm]', dlg).forEach(b => b.addEventListener('click', () => { setMode(b.dataset.dm); if (mode === 'some') $('#dl-v', dlg).focus(); }));
  const put = listIdTo => {
    let vols = null;
    if (mode === 'some') {
      const set = parseRange($('#dl-v', dlg).value);
      if (!set) { err('Scrivi i volumi così: 3, 5-7'); $('#dl-v', dlg).focus(); return; }
      vols = [...set].sort((a, b) => a - b);
    }
    if (listIdTo === BUY_ID) {
      // da comprare servono volumi precisi: "tutta la serie" = quelli che mancano
      const all = mode === 'all' ? (miss?.length ? miss : null) : vols;
      if (!all?.length) { setMode('some'); err('Per «Da comprare» scrivi quali volumi.'); $('#dl-v', dlg).focus(); return; }
      addToBuy(lib || s, all);
      dlg.close();
      const btn = $('#to-list', view); if (btn) btn.innerHTML = `${ICON.list}Nelle liste`;
      toast(`In «Da comprare»: ${volsLabel(all).toLowerCase()}`, { label: 'Apri', run: () => go(`#/liste/${BUY_ID}`) });
      return;
    }
    const l = DB.lists[listIdTo]; if (!l) return;
    const old = inList(l), item = { ...itemSnap(lib || s), vols, addedAt: old?.addedAt || Date.now() };
    if (old) l.items[l.items.indexOf(old)] = item; else l.items.push(item);
    touchList(l.id); save();
    dlg.close();
    const btn = $('#to-list', view); if (btn) btn.innerHTML = `${ICON.list}Nelle liste`;
    toast(`${old ? 'Aggiornata in' : 'Aggiunta a'} «${l.name}»`, { label: 'Apri', run: () => go(`#/liste/${l.id}`) });
  };
  $$('.dl-pick', dlg).forEach(b => b.addEventListener('click', () => put(b.dataset.list)));
  const create = () => {
    const name = $('#dl-name', dlg).value.trim();
    if (!name) { err('Scrivi il nome della lista nuova.'); $('#dl-name', dlg).focus(); return; }
    if (mode === 'some' && !parseRange($('#dl-v', dlg).value)) { err('Scrivi i volumi così: 3, 5-7'); $('#dl-v', dlg).focus(); return; }
    put(createList(name));
  };
  $('#dl-create', dlg).addEventListener('click', create);
  $('#dl-name', dlg).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); create(); } });
  $('#dl-v', dlg).addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); // tocco fuori dal riquadro
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus(); });
  softDialog(dlg).showModal();
  (lists.length ? $('.dl-pick', dlg) : $('#dl-name', dlg))?.focus();
}

/* ---------------- Da comprare: lista speciale, con i prezzi ----------------
   Una lista con id fisso (BUY_ID), salvata online come le altre (user_lists), fuori da "Le tue liste".
   Ogni voce ha volumi precisi (mai "tutta la serie") e un prezzo a volume facoltativo, in centesimi (price).
   Toccando un volume lo si segna preso: entra in libreria ed esce dalla lista. I volumi che intanto sono entrati
   in libreria in altro modo (scheda, fotocamera, altro dispositivo) escono da soli quando la pagina si apre. */
export const BUY_ID = 'dacomprare';
const BUY_SHOW = 12; // volumi mostrati per serie; gli altri dietro "Altri N"
function buyList(create) {
  if (!DB.lists[BUY_ID] && create) {
    const now = Date.now();
    DB.lists[BUY_ID] = { id: BUY_ID, name: 'Da comprare', kind: 'buy', items: [], createdAt: now, updatedAt: now };
    touchList(BUY_ID);
  }
  return DB.lists[BUY_ID] || null;
}
const euro = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' });
const euroField = c => (c == null ? '' : (c / 100).toFixed(2).replace('.', ','));
// "5,90", "5.9", "6", "6 €" → centesimi; vuoto → null; altro → undefined (non valido)
const parseEuro = v => {
  const t = String(v).replace(/[\s€]/g, ''); if (!t) return null;
  const m = t.match(/^(\d{1,4})(?:[.,](\d{1,2}))?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0')) : undefined;
};
function buySum(l) {
  let vols = 0, cents = 0, noPrice = 0;
  for (const it of l ? itemsNow(l) : []) { const n = it.vols?.length || 0; vols += n; if (it.price != null) cents += it.price * n; else noPrice += n; }
  return { vols, cents, noPrice };
}
const buyText = l => { const x = buySum(l); return x.vols ? `${x.vols} ${volWord(x.vols)}${x.cents ? `, ${euro(x.cents)}` : ''}` : 'Vuota'; };
function sumText(x) {
  if (!x.vols) return 'La lista è vuota.';
  const head = `${x.vols} ${volWord(x.vols)} da comprare.`;
  if (!x.cents) return `${head} Scrivi il prezzo per vedere il totale.`;
  return `${head} Totale: <b class="mono">${euro(x.cents)}</b>${x.noPrice ? `, più ${x.noPrice} ${volWord(x.noPrice)} senza prezzo` : ''}.`;
}
const buyOf = id => DB.lists[BUY_ID]?.items.find(i => i.id === Number(id)) || null;
export function addToBuy(s, vols) {
  const l = buyList(true), it = l.items.find(i => i.id === Number(s.id)), own = new Set(DB.series[s.id]?.owned || []);
  const add = vols.filter(n => !own.has(n));
  if (it) Object.assign(it, itemSnap(DB.series[s.id] || s), { vols: [...new Set([...(it.vols || []), ...add])].sort((a, b) => a - b) });
  else if (add.length) l.items.push({ ...itemSnap(DB.series[s.id] || s), vols: [...add].sort((a, b) => a - b), price: null, addedAt: Date.now() });
  touchList(BUY_ID); save();
}
function buyClean(l) {
  let changed = false;
  l.items = l.items.filter(it => {
    const own = new Set(DB.series[it.id]?.owned || []), v = (it.vols || []).filter(n => !own.has(n));
    if (v.length !== (it.vols || []).length) { it.vols = v; changed = true; }
    if (v.length) return true;
    changed = true; return false;
  });
  if (changed) { touchList(l.id); save(); }
}
// pulsante "Da comprare" accanto a una serie dei mancanti: diventa una spunta quando i volumi sono già tutti in lista
function buyBtnHTML(s, vols) {
  const it = buyOf(s.id), all = it && vols.every(n => it.vols?.includes(n)), t = esc(titleOf(s));
  return `<div class="lst-tools"><button class="btn ghost${all ? ' on' : ''}" type="button" data-buy="${s.id}" aria-label="${all ? `I volumi di ${t} sono già in Da comprare` : `Metti i volumi mancanti di ${t} in Da comprare`}" title="${all ? 'Già in Da comprare' : 'Metti in Da comprare'}">${all ? ICON.check : ICON.cart}</button></div>`;
}
function buyPickHTML(s) {
  const it = buyOf(s.id);
  return `<li><button type="button" class="dl-pick dl-buy" data-list="${BUY_ID}"><span>Da comprare</span><small>${it ? `C'è già: ${esc(volsLabel(it.vols).toLowerCase())}` : 'Con i prezzi e il totale'}</small></button></li>`;
}
function buyRowHTML(it) {
  const s = itemSeries(it), t = esc(titleOf(s));
  return `<li class="lst-item buy-item" style="--c:${esc(s.color || DB.settings.accent)}">
    <a class="lst-cv" href="#/manga/${s.id}" tabindex="-1" aria-hidden="true">${s.thumb ? `<img src="${esc(s.thumb)}" alt="" loading="lazy" decoding="async">` : ''}</a>
    <div class="lst-txt">
      <a class="lst-t" href="#/manga/${s.id}">${t}</a>
      <div class="buy-vols" role="group" aria-label="Volumi di ${t} da comprare">${it.vols.map((n, k) => `<button type="button" class="buy-v mono" data-got="${it.id}" data-n="${n}" title="Segna come preso" aria-label="Volume ${n}: segna come preso"${k >= BUY_SHOW ? ' hidden' : ''}>${n}</button>`).join('')}${it.vols.length > BUY_SHOW ? `<button type="button" class="buy-more" data-more>Altri ${it.vols.length - BUY_SHOW}</button>` : ''}</div>
    </div>
    <div class="lst-tools"><button class="btn ghost" type="button" data-drop="${it.id}" aria-label="Togli ${t} da Da comprare" title="Togli dalla lista">${ICON.close}</button></div>
    <div class="buy-price">
      <label>Prezzo a volume<span class="buy-in"><input class="field mono" data-price="${it.id}" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${euroField(it.price)}"><span aria-hidden="true">€</span></span></label>
      <span class="buy-sub mono" data-sub="${it.id}">${it.price != null ? euro(it.price * it.vols.length) : ''}</span>
    </div>
  </li>`;
}
function renderBuy() {
  const l = buyList(false);
  if (l) buyClean(l);
  const items = l ? itemsNow(l) : [];
  view.innerHTML = `
    ${listBack()}
    <section class="lists buy">
      <div class="lst-top">
        <div class="lst-title">
          <h1 class="h-title">Da comprare</h1>
          <p class="sub" id="buy-sum">${sumText(buySum(l))}</p>
        </div>
        ${items.length ? `<div class="row lst-actions">${textTools()}</div>` : ''}
      </div>
      ${items.length
        ? `<p class="hint buy-how">Tocca il numero di un volume quando l'hai preso: entra in libreria ed esce da qui.</p>
           <ul class="lst-items">${items.map(buyRowHTML).join('')}</ul>`
        : `<div class="empty glass lst-empty"><h2>Niente da comprare</h2><p>Aggiungi i volumi dalla pagina di una serie, con «Aggiungi a una lista», oppure dai volumi mancanti.</p><a class="btn primary" href="#/liste/mancanti">Volumi mancanti</a></div>`}
    </section>`;
  if (!l) return;
  bindTextTools(() => {
    const rows = itemsNow(l).map(it => ({ t: titleOf(itemSeries(it)), v: `${it.vols.length === 1 ? 'volume' : 'volumi'} ${fmtRanges(it.vols)}${it.price != null ? ` (${euro(it.price)} l'uno)` : ''}` }));
    const x = buySum(l);
    return listText('Da comprare', rows) + (x.cents ? `\n\nTotale: ${euro(x.cents)}${x.noPrice ? ` (più ${x.noPrice} ${volWord(x.noPrice)} senza prezzo)` : ''}` : '');
  }, from => openShareDialog('list', BUY_ID, 'Da comprare', from));
  // prezzo: il subtotale si aggiorna scrivendo, si salva uscendo dal campo
  $$('[data-price]', view).forEach(inp => {
    const it = () => l.items.find(i => i.id === Number(inp.dataset.price));
    inp.addEventListener('input', () => {
      const c = parseEuro(inp.value), cur = it(); if (!cur) return;
      $(`[data-sub="${cur.id}"]`, view).textContent = c ? euro(c * cur.vols.length) : '';
      inp.classList.toggle('bad', c === undefined);
    });
    inp.addEventListener('change', () => {
      const c = parseEuro(inp.value), cur = it(); if (!cur) return;
      if (c === undefined) { toast('Scrivi il prezzo così: 5,90'); return; }
      cur.price = c; inp.value = euroField(c); inp.classList.remove('bad');
      touchList(BUY_ID); save();
      $('#buy-sum', view).innerHTML = sumText(buySum(l));
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
  });
  $$('[data-more]', view).forEach(b => b.addEventListener('click', () => { $$('.buy-v[hidden]', b.parentElement).forEach(x => (x.hidden = false)); b.remove(); }));
  $$('[data-got]', view).forEach(b => b.addEventListener('click', () => gotVolume(Number(b.dataset.got), Number(b.dataset.n))));
  $$('[data-drop]', view).forEach(b => b.addEventListener('click', () => {
    const k = l.items.findIndex(i => i.id === Number(b.dataset.drop)); if (k < 0) return;
    const [gone] = l.items.splice(k, 1);
    touchList(BUY_ID); save(); renderBuy();
    toast(`${titleOf(itemSeries(gone))} tolta da Da comprare`, { label: 'Annulla', run: () => {
      const cur = buyList(true); if (cur.items.some(i => i.id === gone.id)) return;
      cur.items.splice(Math.min(k, cur.items.length), 0, gone); touchList(BUY_ID); save();
      if (location.hash === `#/liste/${BUY_ID}`) renderBuy();
    } });
  }));
}
// volume preso: in libreria (la serie entra se non c'era) e fuori dalla lista; "Annulla" rimette tutto com'era
function gotVolume(id, n) {
  const l = buyList(false), it = l?.items.find(i => i.id === id); if (!it) return;
  const snap = { ...it }, k = l.items.indexOf(it), s0 = itemSeries(it);
  const wasIn = !!DB.series[id];
  if (!wasIn) ensureInLib({ id, titleRomaji: s0.titleRomaji, titleEnglish: s0.titleEnglish, titleNative: s0.titleNative, thumb: s0.thumb, cover: s0.thumb, color: s0.color, ...(s0.adult ? { ani18: true } : {}) });
  const before = medalOf(DB.series[id]);
  setVols(id, 'owned', [...(DB.series[id].owned || []), n]);
  it.vols = it.vols.filter(x => x !== n);
  if (!it.vols.length) l.items.splice(k, 1);
  touchList(BUY_ID); save();
  renderBuy();
  const after = medalOf(DB.series[id]);
  if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal(DB.series[id], after);
  toast(`Volume ${n} di ${titleOf(s0)} in libreria`, { label: 'Annulla', run: () => {
    const s = DB.series[id];
    if (s) {
      if (!wasIn && (s.owned || []).length <= 1 && !(s.read || []).length) bury(id);
      else setVols(id, 'owned', (s.owned || []).filter(x => x !== n));
    }
    const cur = buyList(true), now = cur.items.find(i => i.id === id);
    if (now) now.vols = [...new Set([...now.vols, n])].sort((a, b) => a - b);
    else cur.items.splice(Math.min(k, cur.items.length), 0, { ...snap, vols: [n, ...(snap.vols || []).filter(x => x !== n)].sort((a, b) => a - b) });
    touchList(BUY_ID); save();
    if (location.hash === `#/liste/${BUY_ID}`) renderBuy();
  } });
}

/* ---------------- Link pubblici in sola lettura ----------------
   Volumi mancanti, una lista o la libreria intera: chi ha il link (#/s/<codice>) vede una copia, anche senza account.
   La copia (shareData) la carica sync.js e la rifà a ogni salvataggio online se è cambiata. Dentro ci sono
   titoli, copertine, volumi e nome utente, tag e immagine di chi condivide: mai l'email.
   Revocare cancella la riga sul server; eliminando una lista il suo link smette subito di funzionare. */
const shareOf = (kind, listId) => DB.shares?.[kind === 'list' ? `list:${listId}` : kind] || null;
const shareURL = token => `${location.origin}${location.pathname}#/s/${token}`;
const SHARE_WHAT = { missing: 'i volumi che ti mancano', library: 'tutta la libreria, volume per volume', list: 'questa lista' };
const libShareText = () => (shareOf('library') ? 'Link attivo: chi lo apre vede i tuoi scaffali' : 'Un link per mostrare gli scaffali a chi vuoi');

// la copia che vede chi apre il link (null = non c'è più niente da mostrare)
export function shareData(kind, listId) {
  const p = profileOf();
  const owner = { name: p.name, tag: p.tag || null, avatar: p.avatar || null };
  const row = s => ({ id: Number(s.id), t: titleOf(s), th: s.thumb || s.cover || null, c: s.color || null });
  if (kind === 'missing') return { owner, rows: missingData(cleanList()).rows.map(r => ({ ...row(r.s), v: r.vols })) };
  if (kind === 'library') {
    const all = cleanList().sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'it'));
    return { owner, rows: all.map(s => ({ ...row(s), n: totalOf(s) || null, o: s.owned || [], r: s.read || [] })) };
  }
  const l = DB.lists[listId]; if (!l) return null;
  return { owner, name: l.name, rows: l.items.filter(it => !adultOf(itemSeries(it))).map(it => ({ ...row(itemSeries(it)), v: it.vols?.length ? it.vols : null })) };
}

function openShareDialog(kind, listId, title, from) {
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg';
  dlg.setAttribute('aria-labelledby', 'sh-h');
  document.body.append(dlg);
  let sure = false, making = false, revoked = false;
  const draw = (msg = '') => {
    const sh = shareOf(kind, listId);
    dlg.innerHTML = `
      <form class="dl-in glass" method="dialog">
        <div class="dl-head"><h2 id="sh-h">Link pubblico</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
        <p class="dl-t">${esc(title)}</p>
        ${sh ? `
          <input class="field mono sh-url" id="sh-url" readonly value="${esc(shareURL(sh.token))}" aria-label="Indirizzo del link">
          <div class="row sh-acts">
            <button class="btn primary" type="button" id="sh-copy">${ICON.copy}Copia link</button>
            ${navigator.share ? `<button class="btn" type="button" id="sh-send">${ICON.share}Invia</button>` : ''}
            <a class="btn ghost" href="#/s/${esc(sh.token)}" id="sh-open">Apri</a>
          </div>
          <p class="hint">Chi apre il link vede ${SHARE_WHAT[kind]}, anche senza account, ma non può cambiare niente. Vede anche il tuo nome utente, il tag e l'immagine del profilo, mai l'email. Si aggiorna da solo quando salvi le modifiche.</p>
          <button class="btn danger sh-off" type="button" id="sh-off">${sure ? 'Tocca di nuovo per revocarlo' : 'Revoca il link'}</button>`
        : making ? `<p class="sub sh-wait"><span class="cur">preparo il link</span></p>`
        : `
          ${revoked ? '<p class="sh-lead">Link revocato: chi lo apre non vede più niente.</p>' : ''}
          <button class="btn primary sh-make" type="button" id="sh-make">${ICON.link}${revoked ? 'Crea un link nuovo' : 'Riprova'}</button>`}
        <p class="dl-err" id="sh-err" role="alert">${esc(msg)}</p>
      </form>`;
    const busy = on => $$('button:not(.dl-x)', dlg).forEach(b => (b.disabled = on));
    $('#sh-make', dlg)?.addEventListener('click', make);
    $('#sh-copy', dlg)?.addEventListener('click', async () => {
      const url = $('#sh-url', dlg).value;
      try { await navigator.clipboard.writeText(url); toast('Link copiato'); return; } catch {}
      $('#sh-url', dlg).select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {}
      toast(ok ? 'Link copiato' : 'Il browser non mi lascia copiare: tieni premuto sul link e copialo.');
    });
    $('#sh-send', dlg)?.addEventListener('click', async () => {
      const url = $('#sh-url', dlg).value;
      try { await navigator.share({ title: `${title} su Cardinal`, url }); } catch (e) { if (e?.name !== 'AbortError') toast('Non si è aperta la condivisione: usa Copia link.'); }
    });
    $('#sh-url', dlg)?.addEventListener('focus', e => e.target.select());
    $('#sh-open', dlg)?.addEventListener('click', () => dlg.close());
    $('#sh-off', dlg)?.addEventListener('click', async e => {
      if (!sure) { sure = true; e.currentTarget.textContent = 'Tocca di nuovo per revocarlo'; return; }
      busy(true);
      try { await Sync.deleteShare(sh.token); sure = false; revoked = true; draw(); labels(); toast('Link revocato: chi lo apre non vede più niente'); $('#sh-make', dlg)?.focus(); }
      catch (err) { sure = false; draw(err.message); }
    });
  };
  // il pulsante che ha aperto la finestra dice se il link c'è
  const labels = () => {
    const lib = $('#lst-lib small', view); if (lib) lib.textContent = libShareText();
  };
  // Invia: se il link non c'è ancora si crea subito, senza chiedere
  async function make() {
    if (!Sync?.ready() || !signedIn()) { draw('Serve la connessione al servizio degli account. Riprova tra poco.'); return; }
    const data = shareData(kind, listId); if (!data) { dlg.close(); return; }
    making = true; revoked = false; draw();
    try { await Sync.createShare(kind, listId, data); making = false; draw(); labels(); }
    catch (err) { making = false; draw(err.message); }
    if (dlg.open) ($('#sh-copy', dlg) || $('#sh-make', dlg))?.focus();
  }
  draw();
  if (!shareOf(kind, listId)) make();
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus(); });
  softDialog(dlg).showModal();
  ($('#sh-copy', dlg) || $('#sh-make', dlg))?.focus();
}

/* Pagina del link (#/s/<codice>): si vede anche senza account, solo da leggere */
let sharedSeq = 0;
export async function renderShared(token) {
  const seq = ++sharedSeq, guest = !signedIn();
  const head = guest ? `<header class="wl-top">
      <a class="gate-brand" href="#/benvenuto">${$('.brand-mark').outerHTML}<span class="brand-word">Cardinal</span></a>
      <a class="btn wl-in" href="#/accesso">Accedi</a>
    </header>` : '';
  const frame = inner => `<section class="shared${guest ? ' guest' : ''}">${head}${inner}</section>`;
  view.innerHTML = frame(`<p class="sub sh-wait"><span class="cur">apro il link</span></p>`);
  let res = null, err = null;
  if (/^[A-Za-z0-9_-]{20,64}$/.test(token || '')) {
    try {
      await syncLoaded;
      if (!Sync?.ready()) throw new Error('Non riesco a raggiungere Cardinal. Controlla la connessione e riprova.');
      res = await Sync.getShared(token);
    } catch (e) { err = e.message; }
  }
  if (seq !== sharedSeq || !location.hash.startsWith(`#/s/${token}`)) return; // nel frattempo sei andato altrove

  if (!res?.data) {
    view.innerHTML = frame(`<div class="empty glass">
      <h2>${err ? 'Link non raggiungibile' : 'Link non valido'}</h2>
      <p>${err ? esc(err) : "Forse chi l'ha creato l'ha revocato, oppure l'indirizzo è incompleto."}</p>
      ${err ? '<button class="btn primary" type="button" onclick="location.reload()">Riprova</button>' : `<a class="btn primary" href="${guest ? '#/benvenuto' : '#/'}">${guest ? "Cos'è Cardinal" : 'Torna alla libreria'}</a>`}
    </div>`);
    return;
  }

  const { kind, data: d } = res, o = d.owner || {}, rows = Array.isArray(d.rows) ? d.rows : [];
  const name = String(o.name || 'Qualcuno');
  const title = kind === 'list' ? String(d.name || 'Lista') : kind === 'missing' ? 'Volumi mancanti' : 'Libreria';
  const when = new Date(Number(res.updated_at) || Date.now()).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
  const av = /^(https:|data:image\/)/.test(o.avatar || '') ? `<img src="${esc(o.avatar)}" alt="" referrerpolicy="no-referrer">` : esc((name[0] || '?').toUpperCase());
  const nums = a => (Array.isArray(a) ? a.map(Number).filter(n => n > 0 && n < 10000) : []);
  let body, sub, text;

  if (kind === 'library') {
    const series = rows.map(r => ({ id: Number(r.id) || 0, titleRomaji: r.t, titleEnglish: r.t, thumb: r.th, cover: r.th, color: r.c, totalOverride: Number(r.n) || null, owned: nums(r.o), read: nums(r.r) }));
    const vols = series.reduce((n, s) => n + s.owned.length, 0);
    sub = `${series.length} serie e ${vols} ${volWord(vols)} sugli scaffali.`;
    body = series.length ? `<div class="shelves sh-shelves">${series.map((s, k) => {
      const t = totalOf(s), m = medalOf(s), tt = esc(titleOf(s));
      const inner = `<span class="spines">${faceHTML(s)}${spinesHTML(s) || `<span class="spine ghost" style="--w:22px"><i class="sp-n">?</i></span>`}</span>
        <span class="tag"><span class="tag-t">${tt}</span>${m ? medalHTML(m, 'mini') : ''}<span class="tag-n mono">${t ? `${s.owned.length}/${t}` : s.owned.length}</span></span>`;
      return guest ? `<div class="run" style="${runStyle(s, k)}" title="${tt}">${inner}</div>` : `<a class="run" href="#/manga/${s.id}" style="${runStyle(s, k)}" title="${tt}">${inner}</a>`;
    }).join('')}</div>` : '<p class="sub">La libreria è vuota.</p>';
    text = () => listText(`La libreria di ${name}`, series.map(s => ({ t: titleOf(s), v: `${s.owned.length}${totalOf(s) ? `/${totalOf(s)}` : ''} ${volWord(s.owned.length)}` })));
  } else {
    const items = rows.map(r => ({ id: Number(r.id) || 0, titleRomaji: r.t, titleEnglish: r.t, thumb: r.th, color: r.c, vols: r.v == null ? null : nums(r.v) }));
    const vols = items.reduce((n, i) => n + (i.vols?.length || 0), 0);
    sub = kind === 'missing' ? `${vols} ${volWord(vols)} in ${items.length} serie.` : `${items.length} serie${vols ? `, ${vols} ${volWord(vols)} scelti` : ''}.`;
    const vText = it => (it.vols?.length ? volsLabel(it.vols) : 'Tutta la serie');
    body = items.length ? `<ul class="lst-items">${items.map(it => guest
      ? `<li class="lst-item" style="--c:${esc(it.color || DB.settings.accent)}">
          <span class="lst-cv">${it.thumb ? `<img src="${esc(it.thumb)}" alt="" loading="lazy" decoding="async">` : ''}</span>
          <div class="lst-txt"><span class="lst-t">${esc(titleOf(it))}</span><span class="lst-v">${esc(vText(it))}</span></div>
          ${kind === 'missing' ? `<span class="lst-n mono" aria-hidden="true">${it.vols?.length || ''}</span>` : ''}
        </li>`
      : itemRowHTML(it, vText(it), kind === 'missing' ? it.vols?.length : null)).join('')}</ul>`
      : `<p class="sub">${kind === 'missing' ? 'Non manca nessun volume.' : 'La lista è vuota.'}</p>`;
    text = () => listText(title, items.map(it => ({ t: titleOf(it), v: kind === 'missing' ? fmtRanges(it.vols || []) : it.vols?.length ? `${it.vols.length === 1 ? 'volume' : 'volumi'} ${fmtRanges(it.vols)}` : 'tutta la serie' })));
  }

  const lead = kind === 'library' ? 'La libreria di' : kind === 'missing' ? 'I volumi che mancano a' : 'Una lista di';
  view.innerHTML = frame(`
    <div class="lst-top sh-top${kind === 'library' ? ' wide' : ''}">
      <div class="sh-head">
        <div class="sh-who"><span class="sh-av" aria-hidden="true">${av}</span><span><small>${lead}</small><b>${esc(name)}${o.tag ? `<span class="mono">#${esc(o.tag)}</span>` : ''}</b></span></div>
        <h1 class="h-title">${esc(title)}</h1>
        <p class="sub">${sub} Aggiornata il ${when}.</p>
      </div>
      ${rows.length ? `<div class="row lst-actions">${textTools()}</div>` : ''}
    </div>
    <div class="sh-body${kind === 'library' ? ' wide' : ''}">${body}</div>
    ${guest ? `<div class="sh-cta glass">
      <p>Su Cardinal segni i manga che hai, volume per volume, e vedi a colpo d'occhio cosa ti manca. Gratis e senza pubblicità.</p>
      <div class="row"><a class="btn primary" href="#/accesso/nuovo">Crea un account</a><a class="btn" href="#/benvenuto">Cos'è Cardinal</a></div>
    </div>` : ''}`);
  bindTextTools(text, async () => {
    const url = location.href;
    if (navigator.share) { try { await navigator.share({ title: `${title} su Cardinal`, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); toast('Link copiato'); } catch { toast("Copia l'indirizzo dalla barra del browser."); }
  });
  const box = $('.sh-shelves', view);
  if (box && MOTION) { box.classList.add('enter'); setTimeout(() => box.classList.remove('enter'), 1700); }
}
