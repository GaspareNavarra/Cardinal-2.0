// Cardinal: scheda di una serie.
import { $, $$, FORMAT, MOTION, STATUS, esc } from './core.js';
import { DB, bury, save, touch } from './state.js';
import { altTitleOf, baseVolumes, ownedOf, titleOf, totalOf, volWord } from './util.js';
import { NSFW, adultOf } from './nsfw.js';
import { Q_DETAIL, aniFresh, aniGet } from './anilist.js';
import { itFetch, itFresh, itOf } from './italia.js';
import { aniQuery, fromMedia, mdCover, mdLoad, mdOf, mdURL } from './mangadex.js';
import { ensureInLib, mergeInfo, parseRange, setVols } from './series.js';
import { ICON, scrollHint, toast, updateTopStat } from './ui.js';
import { afterPageChange, fadeIn, fadeNew, navCount, view } from './router.js';
import { RANK, medalLine, medalOf } from './library.js';
import { arrowScroller, searchState } from './search.js';
import { listsWith, openListDialog } from './lists.js';
import { announceMedal } from './profile.js';
import { eventText, rangeText, timeLabel, volHistory } from './history.js';

/* ============================================================
   DETTAGLIO
   ============================================================ */
export let detail = null; // { id, s, loading, error, expanded }
export function setDetail(v) { detail = v; }

export function renderDetail(id) {
  const saved = aniGet('detail', id);
  const base = DB.series[id] || searchState.results?.find(r => r.id === id) || null;
  const known = saved ? { ...fromMedia(saved.data.Media), ...(base || {}) } : base;
  const upToDate = aniFresh(saved);
  if (upToDate && DB.series[id]) mergeInfo(fromMedia(saved.data.Media));
  detail = { id, s: known ? { ...known } : null, loading: !upToDate, error: null, expanded: false };
  drawDetail();
  if (!itFresh(id)) {
    const before = JSON.stringify(itOf(id));
    itFetch(id).then(d => afterPageChange().then(() => { if (detail?.id === id && JSON.stringify(d) !== before) drawDetail(); }), () => {});
  }
  mdLoad(id, detail.s);
  if (upToDate) return; // scheda aggiornata da meno di 3 giorni: niente rete
  // i dati di AniList arrivano spesso a metà del cambio pagina: si ridisegna a animazione finita
  aniQuery('detail', id, Q_DETAIL, { id }).then(({ data: d }) => afterPageChange().then(() => {
    if (!detail || detail.id !== id) return;
    const fresh = fromMedia(d.Media);
    if (DB.series[id]) { mergeInfo(fresh); save(); }
    detail.s = { ...(detail.s || {}), ...fresh, owned: ownedOf(id), totalOverride: DB.series[id]?.totalOverride ?? null };
    detail.loading = false; drawDetail();
    mdLoad(id, detail.s);
  }), e => afterPageChange().then(() => {
    if (!detail || detail.id !== id) return;
    // con i dati già salvati (libreria o visita precedente) la scheda è completa: l'errore non serve mostrarlo
    detail.loading = false; detail.error = detail.s?.description ? null : e.message; drawDetail();
  }));
}

export function backButton() {
  const fromApp = navCount > 1 && history.length > 1;
  return `<a class="btn ghost back" href="#/" ${fromApp ? 'data-back' : ''}>${ICON.back}Indietro</a>`;
}

export function drawDetail() {
  fadeNew(view, ['.detail', '#desc', '.holo img', '.it-st'], drawDetailNow);
}
function drawDetailNow() {
  const { s, loading, error, id } = detail;
  if (!NSFW && (adultOf(DB.series[id]) || adultOf(s))) {
    view.innerHTML = `${backButton()}
      <div class="empty glass"><h2>Contenuto non disponibile</h2><p>Questa serie non si può aprire da qui.</p><a class="btn primary" href="#/">Vai alla libreria</a></div>`;
    bindBack(); return;
  }
  if (!s) {
    view.innerHTML = `${backButton()}
      <div class="d-hero"><div class="holo"><div class="skeleton" style="aspect-ratio:2/3;border-radius:2px"></div></div>
      <div class="d-info"><p class="status mono ${error ? 'err' : ''}">${error ? esc(error) : '<span class="cur">recupero la scheda della serie</span>'}</p></div></div>`;
    bindBack(); return;
  }
  const lib = DB.series[id];
  const cur = lib ? { ...s, ...lib } : s;
  const alt = altTitleOf(cur);
  const years = cur.year ? (cur.endYear && cur.endYear !== cur.year ? `${cur.year}–${cur.endYear}` : cur.status === 'RELEASING' ? `dal ${cur.year}` : `${cur.year}`) : '—';
  const total = totalOf(cur);
  const desc = cur.description;
  const it = itOf(id);
  const itHouse = it && [it.label, it.house && it.house !== it.label ? it.house : null].filter(Boolean).join(', ');

  view.innerHTML = `
    ${backButton()}
    <article class="detail" style="--c:${esc(cur.color || DB.settings.accent)}">
      <div class="d-hero">
        <figure class="holo">
          <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
          ${cur.cover ? `<img src="${esc(cur.cover)}" alt="Copertina di ${esc(titleOf(cur))}">` : '<div class="skeleton" style="aspect-ratio:2/3"></div>'}
        </figure>
        <div class="d-info">
          <h1>${esc(titleOf(cur))}</h1>
          ${alt || cur.titleNative ? `<p class="alt-t">${esc([alt, cur.titleNative].filter(Boolean).join('  /  '))}</p>` : ''}
          <dl class="facts">
            ${it?.vols
              ? `<div><dt>Volumi in Italia</dt><dd class="mono">${it.vols}${it.total > it.vols ? ` di ${it.total}` : ''}</dd></div>
                 ${cur.apiVolumes ? `<div><dt>In Giappone</dt><dd class="mono">${cur.apiVolumes}</dd></div>` : ''}`
              : `<div><dt>Volumi pubblicati</dt><dd class="mono">${total ?? 'non noti'}</dd></div>`}
            <div><dt>Stato</dt><dd>${esc(STATUS[cur.status] || '—')}${it?.status ? `<small class="it-st">in Italia ${esc(it.status)}</small>` : ''}</dd></div>
            ${itHouse ? `<div><dt>Edizione italiana</dt><dd>${esc(itHouse)}</dd></div>` : ''}
            <div><dt>Anni</dt><dd class="mono">${esc(years)}</dd></div>
            ${cur.authors?.length ? `<div><dt>${cur.authors.length > 1 ? 'Autori' : 'Autore'}</dt><dd>${esc(cur.authors.join(', '))}</dd></div>` : ''}
            ${cur.format && cur.format !== 'MANGA' ? `<div><dt>Formato</dt><dd>${esc(FORMAT[cur.format] || cur.format)}</dd></div>` : ''}
          </dl>
          ${cur.genres?.length ? `<ul class="genres">${cur.genres.map(g => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
          <div class="d-actions">
            ${lib
              ? `<span class="btn" aria-disabled="true">${ICON.check}In libreria</span><button class="btn danger" type="button" id="remove">Rimuovi dalla libreria</button>`
              : `<button class="btn primary" type="button" id="add">${ICON.plus}Aggiungi alla libreria</button>`}
            <button class="btn" type="button" id="to-list">${ICON.list}${listsWith(id).length ? 'Nelle liste' : 'Aggiungi a una lista'}</button>
            ${NSFW && lib && !cur.ani18 ? `<button class="btn ghost" type="button" id="move18">${lib.adult ? 'Sposta nella libreria normale' : 'Sposta nella libreria +18'}</button>` : ''}
          </div>
          <section class="plot">
            <h2>Trama</h2>
            ${desc
              ? `<p class="desc ${detail.expanded ? '' : 'clamp'}" id="desc">${esc(desc)}</p>
                 <div class="plot-tools">
                   ${desc.length > 420 ? `<button class="btn ghost" type="button" id="more">${detail.expanded ? 'Mostra meno' : 'Leggi tutto'}</button>` : ''}
                   <a class="btn ghost" target="_blank" rel="noopener" href="https://translate.google.com/?sl=auto&tl=it&op=translate&text=${encodeURIComponent(desc.slice(0, 4500))}">Traduci in italiano ${ICON.ext}</a>
                   ${cur.url ? `<a class="btn ghost" target="_blank" rel="noopener" href="${esc(cur.url)}">Apri su AniList ${ICON.ext}</a>` : ''}
                   ${it?.page ? `<a class="btn ghost" target="_blank" rel="noopener" href="https://it.wikipedia.org/wiki/${encodeURIComponent(it.page.replace(/ /g, '_'))}">Apri su Wikipedia ${ICON.ext}</a>` : ''}
                 </div>`
              : `<p class="status mono ${error ? 'err' : ''}">${loading ? '<span class="cur">recupero la trama</span>' : error ? esc(error) : 'AniList non ha una trama per questa serie.'}</p>`}
          </section>
        </div>
      </div>
      <section class="vol-panel glass" id="vol-panel" aria-labelledby="vol-h"></section>
      <section class="cv-shelf" id="cv-shelf" aria-labelledby="cv-h" hidden></section>
    </article>`;
  bindBack();
  $('#add')?.addEventListener('click', () => { ensureInLib(cur); save(); updateTopStat(); drawDetail(); toast('Aggiunto alla libreria'); });
  $('#remove')?.addEventListener('click', () => {
    const backup = DB.series[id];
    bury(id); save(); updateTopStat(); drawDetail();
    toast('Rimosso dalla libreria', { label: 'Annulla', run: () => { DB.series[id] = backup; touch(id); save(); updateTopStat(); if (detail?.id === id) drawDetail(); } });
  });
  $('#more')?.addEventListener('click', () => { detail.expanded = !detail.expanded; drawDetail(); });
  $('#move18')?.addEventListener('click', () => {
    const it = DB.series[id]; if (!it) return;
    if (it.adult) delete it.adult; else it.adult = true;
    touch(id); save(); updateTopStat(); drawDetail();
    toast(it.adult ? 'Spostata nella libreria +18' : 'Spostata nella libreria normale');
  });
  $('#to-list').addEventListener('click', e => openListDialog(cur, e.currentTarget));
  drawVolumes();
  drawCovers();
}

/* ---------------- Copertine dei volumi nella scheda ----------------
   Una fila di copertine (quelle che hai accese, le altre spente) e, toccandone una, il visore a tutto schermo.
   Una copertina per volume: l'edizione italiana se c'è, altrimenti la giapponese. Le varianti sono le copertine
   alternative della stessa edizione (non la stessa copertina in un'altra lingua): compaiono solo se esistono. */
const LOCALE_NAMES = (() => { try { return new Intl.DisplayNames(['it'], { type: 'language' }); } catch { return null; } })();
const localeName = l => {
  const fixed = { it: 'italiana', ja: 'giapponese', en: 'inglese', fr: 'francese', es: 'spagnola', 'es-la': 'latinoamericana', de: 'tedesca', 'pt-br': 'brasiliana', zh: 'cinese', 'zh-hk': 'di Hong Kong', ko: 'coreana' };
  if (fixed[l]) return `Edizione ${fixed[l]}`;
  const n = l && LOCALE_NAMES?.of(l);
  return n ? `Edizione in ${n}` : 'Edizione';
};
const mdVariants = (d, n) => {
  if (!d?.covers?.[n]) return [];
  const l = d.locales?.[n] || '';
  const same = (d.variants?.[n] || []).filter(x => x.l === l);
  return same.length ? same : [{ f: d.covers[n], l }];
};

export function drawCovers() {
  const box = $('#cv-shelf'); if (!box || !detail) return;
  const id = detail.id, d = mdOf(id);
  const nums = d ? Object.keys(d.covers || {}).map(Number).sort((a, b) => a - b) : [];
  box.hidden = !nums.length;
  if (!nums.length) { box.innerHTML = ''; return; }
  const fresh = !box.childElementCount;
  const owned = new Set(DB.series[id]?.owned || []);
  const extra = nums.reduce((k, n) => k + Math.max(0, mdVariants(d, n).length - 1), 0);
  box.innerHTML = `
    <div class="cv-head">
      <h2 class="h-sec" id="cv-h">Copertine</h2>
      <p class="hint">${nums.length} ${volWord(nums.length)}${extra ? `, ${extra} ${extra === 1 ? 'variante' : 'varianti'}` : ''}. Copertine da <a href="https://mangadex.org/title/${d.id}" target="_blank" rel="noopener">MangaDex</a>.</p>
    </div>
    <div class="cv-row" role="list">
      ${nums.map(n => {
        const k = mdVariants(d, n).length;
        return `<button type="button" role="listitem" class="cv-it${owned.has(n) ? ' on' : ''}" data-cv="${n}" aria-label="Volume ${n}${owned.has(n) ? ', lo hai' : ''}${k > 1 ? `, ${k} copertine` : ''}: vedi la copertina">
          <img src="${mdCover(id, n)}" alt="" loading="lazy" decoding="async" width="128" height="192">
          <span class="cv-n mono">${n}</span>${k > 1 ? `<span class="cv-k">${k}</span>` : ''}
        </button>`;
      }).join('')}
    </div>`;
  $$('[data-cv]', box).forEach(b => b.addEventListener('click', () => openCoverViewer(Number(b.dataset.cv), 0, b)));
  if (fresh) fadeIn(box);
  arrowScroller($('.cv-row', box));
}

// visore: volume n, variante v. Frecce (anche da tastiera) per i volumi, miniature per le varianti, Esc per chiudere.
function openCoverViewer(n, v, from) {
  const id = detail?.id, d = mdOf(id); if (!d) return;
  const nums = Object.keys(d.covers).map(Number).sort((a, b) => a - b);
  let ov = $('.cv-view');
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'cv-view';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    document.body.append(ov);
    requestAnimationFrame(() => ov.classList.add('on'));
    const close = () => {
      removeEventListener('keydown', onKey);
      ov.classList.remove('on');
      setTimeout(() => ov.remove(), MOTION ? 220 : 0);
      ov.__from?.focus({ preventScroll: true });
    };
    const onKey = e => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowLeft') ov.querySelector('.cv-prev')?.click();
      else if (e.key === 'ArrowRight') ov.querySelector('.cv-next')?.click();
    };
    addEventListener('keydown', onKey);
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('.cv-x')) close(); });
    ov.__from = from;
  }
  const list = mdVariants(d, n), cur = list[v] || list[0];
  const i = nums.indexOf(n), prev = nums[i - 1], next = nums[i + 1];
  const has = (DB.series[id]?.owned || []).includes(n);
  ov.setAttribute('aria-label', `Copertina del volume ${n}`);
  ov.innerHTML = `
    <button type="button" class="cv-x" aria-label="Chiudi">${ICON.close}</button>
    <figure class="cv-big">
      <img src="${mdURL(d, cur.f, true)}" alt="Copertina del volume ${n}, ${esc(localeName(cur.l).toLowerCase())}">
      <figcaption><b>Volume ${n}</b><span>${esc(localeName(cur.l))}${list.length > 1 ? `, ${v + 1} di ${list.length}` : ''}${has ? ', lo hai' : ''}</span></figcaption>
    </figure>
    ${prev != null ? `<button type="button" class="cv-prev" aria-label="Volume ${prev}">${ICON.back}</button>` : ''}
    ${next != null ? `<button type="button" class="cv-next" aria-label="Volume ${next}">${ICON.back}</button>` : ''}
    ${list.length > 1 ? `<div class="cv-vars" role="group" aria-label="Varianti del volume ${n}">${list.map((x, k) => `
      <button type="button" data-var="${k}" aria-pressed="${k === v}" aria-label="${esc(localeName(x.l))}"><img src="${mdURL(d, x.f)}" alt="" loading="lazy" decoding="async"><span>${esc(x.l || '?')}</span></button>`).join('')}</div>` : ''}`;
  ov.querySelector('.cv-prev')?.addEventListener('click', () => openCoverViewer(prev, 0));
  ov.querySelector('.cv-next')?.addEventListener('click', () => openCoverViewer(next, 0));
  scrollHint(ov.querySelector('.cv-vars'));
  $$('[data-var]', ov).forEach(b => b.addEventListener('click', () => openCoverViewer(n, Number(b.dataset.var))));
  (ov.querySelector('[aria-pressed="true"]') || ov.querySelector('.cv-x')).focus({ preventScroll: true });
}

export function bindBack() {
  $('[data-back]')?.addEventListener('click', e => { e.preventDefault(); history.back(); });
}

let histOpen = false; // lo storico resta aperto mentre segni i volumi (drawVolumes ridisegna il pannello)

// Storico dei volumi (history.js): chiuso di base, per giorno, dal più recente
function histHTML(lib) {
  if (!lib) return '';
  const h = volHistory(lib), b = h.before;
  if (!h.count && !b.owned.length && !b.read.length) return '';
  const days = h.days.map(d => `<li><h3 class="vh-day">${d.label}</h3><ul>${d.events.map(e => `<li class="vh-ev ${e.field === 'read' ? 'rd' : 'own'}${e.add ? '' : ' off'}"><span>${eventText(e)}</span><time class="mono">${timeLabel(e.ts)}</time></li>`).join('')}</ul></li>`).join('');
  const old = b.owned.length || b.read.length
    ? `<p class="vh-before"><b>Prima dello storico</b>${b.owned.length ? `Avevi già ${b.owned.length === 1 ? 'il volume' : 'i volumi'} ${rangeText(b.owned)}` : ''}${b.owned.length && b.read.length ? '; ' : ''}${b.read.length ? `${b.owned.length ? 'letti' : 'Avevi già letto'} ${rangeText(b.read)}` : ''}.</p>` : '';
  return `<details class="vol-hist" id="vol-hist"${histOpen ? ' open' : ''}><summary><span>Storico</span>${h.count ? `<span class="mono vh-n">${h.count}</span>` : ''}</summary>${days ? `<ol class="vh-days">${days}</ol>` : ''}${old}</details>`;
}

let volMode = 'own'; // 'own' = tocchi per segnare i volumi che hai, 'read' = quelli letti

export function drawVolumes(focusN, popN) {
  const panel = $('#vol-panel'); if (!panel) return;
  const id = detail.id;
  const lib = DB.series[id];
  const cur = { ...detail.s, ...(lib || {}) };
  const owned = new Set(lib?.owned || []), read = new Set(lib?.read || []);
  const reading = volMode === 'read';
  const field = reading ? 'read' : 'owned';
  const set = reading ? read : owned;
  const total = totalOf(cur);
  const slots = Math.max(total || 0, ...(owned.size ? owned : [0]), ...(read.size ? read : [0]));
  const base = baseVolumes(cur), baseIt = itOf(id)?.vols != null;
  const fromApi = cur.totalOverride == null && base != null;

  let note = '';
  if (!total && !detail.loading) {
    note = cur.status === 'RELEASING' || cur.status === 'HIATUS'
      ? 'AniList non indica quanti volumi sono usciti per le serie in corso. Scrivi i numeri qui sotto, oppure segna direttamente i volumi che hai.'
      : 'AniList non indica il numero di volumi di questa serie. Scrivi quanti sono, oppure segna direttamente i volumi che hai.';
  }

  let tiles = '';
  for (let i = 1; i <= slots; i++) {
    const on = owned.has(i), rd = read.has(i);
    const cv = mdCover(id, i);
    tiles += `<button type="button" class="vt${on ? ' on' : ''}${rd ? ' read' : ''}${cv ? ' cv' : ''}${popN === i ? ' pop' : ''}"${cv ? ` style="--vc:url('${cv}')"` : ''} data-n="${i}" aria-pressed="${set.has(i)}" aria-label="Volume ${i}: ${on ? 'lo hai' : 'non lo hai'}${rd ? ', letto' : ''}">${i}</button>`;
  }
  // "−" toglie l'ultimo posto, solo se è vuoto (né posseduto né letto): per chi ne ha aggiunto uno di troppo
  if (!reading && (slots > 1 || (slots && base == null)) && !owned.has(slots) && !read.has(slots)) tiles += `<button type="button" class="vt add" id="vol-less" aria-label="Togli il volume ${slots} dalla serie" title="Togli il volume ${slots}">−</button>`;
  if (!reading) tiles += `<button type="button" class="vt add" id="vol-more" aria-label="Aggiungi il volume ${slots + 1} alla serie" title="Aggiungi il volume ${slots + 1}">+</button>`;

  const meter = (src, cls) => slots && slots <= 200 ? `<div class="meter ${cls}" aria-hidden="true">${Array.from({ length: slots }, (_, k) => `<i class="${src.has(k + 1) ? 'on' : ''}"></i>`).join('')}</div>` : '';

  panel.innerHTML = `
    <div class="vol-head">
      <h2 class="h-sec" id="vol-h">I tuoi volumi</h2>
      <div class="seg vol-mode" role="group" aria-label="Cosa segni toccando un volume">
        <button type="button" data-vm="own" aria-pressed="${!reading}">Li ho</button>
        <button type="button" data-vm="read" aria-pressed="${reading}">Letti</button>
      </div>
    </div>
    <p class="vol-count"><b class="mono">${owned.size}</b> ${total ? `di ${total} ` : ''}${owned.size === 1 ? 'posseduto' : 'posseduti'}, <b class="mono">${read.size}</b> ${read.size === 1 ? 'letto' : 'letti'}</p>
    ${meter(owned, 'own')}${meter(read, 'read')}
    ${medalLine(cur)}
    ${note ? `<p class="vol-note">${note}</p>` : ''}
    <div class="vol-grid ${reading ? 'mode-read' : ''}" role="group" aria-label="${reading ? 'Tocca i volumi che hai letto' : 'Tocca i volumi che hai'}">${tiles}</div>
    ${slots > 1 ? `<p class="hint vol-drag">Tieni premuto un volume e scorri per ${reading ? 'segnarne tanti come letti' : 'segnarne tanti'} in un colpo.</p>` : ''}
    <div class="vol-tools">
      <form id="range-form">
        <label for="range">${reading ? 'Segna più volumi letti insieme' : 'Segna più volumi insieme'}</label>
        <div class="row">
          <input class="field range-in" id="range" placeholder="1-5, 8, 12" inputmode="numeric" autocomplete="off">
          <button class="btn primary" type="submit" data-mode="add">Segna</button>
          <button class="btn" type="submit" data-mode="del">Togli</button>
        </div>
        <p class="hint">Numeri singoli o intervalli, separati da virgola.</p>
      </form>
      <div>
        <label for="total">Volumi pubblicati</label>
        <div class="row">
          <input class="field total-in" id="total" type="number" min="0" max="999" inputmode="numeric" value="${total ?? ''}" placeholder="?">
          ${cur.totalOverride != null && base != null ? `<button class="btn ghost" type="button" id="total-reset">${baseIt ? 'Usa i volumi italiani' : 'Usa AniList'} (${base})</button>` : ''}
        </div>
        <p class="hint">${fromApi ? (baseIt ? 'Volumi usciti in Italia secondo Wikipedia. Cambialo se la tua edizione ne ha di più o di meno.' : 'Dato di AniList. Cambialo se la tua edizione ne ha di più o di meno.') : cur.totalOverride != null ? 'Numero impostato da te.' : 'Puoi impostarlo tu.'}</p>
      </div>
      <div class="row" style="grid-column:1/-1">
        ${slots ? `<button class="btn" type="button" id="all">${reading ? `Tutti letti (${slots})` : `Segna tutti i ${slots}`}</button>` : ''}
        ${set.size ? `<button class="btn ghost" type="button" id="none">${reading ? 'Nessuno letto' : 'Togli tutti'}</button>` : ''}
      </div>
    </div>
    ${histHTML(lib)}`;
  $('#vol-hist', panel)?.addEventListener('toggle', e => { histOpen = e.target.open; });

  // ogni modifica: salva, ridisegna e, se la serie sale di medaglia, lo annuncia
  const commit = (list, msg, n, pop) => {
    // la medaglia si annuncia prima degli obiettivi che sblocca (quelli arrivano dal salvataggio)
    const before = medalOf(DB.series[id]);
    const after = medalOf({ ...cur, ...(DB.series[id] || {}), [field]: list });
    if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal({ ...cur, ...(DB.series[id] || {}) }, after);
    const added = ensureInLib(cur);
    setVols(id, field, list);
    if (added) { drawDetail(); toast('Aggiunto alla libreria'); }
    else drawVolumes(n, pop);
    if (msg && !added) toast(msg);
  };
  // la fila delle copertine segue quello che hai
  $$('#cv-shelf [data-cv]').forEach(b => b.classList.toggle('on', owned.has(Number(b.dataset.cv))));
  const word = reading ? ['letto', 'letti'] : ['segnato', 'segnati'];

  $$('[data-vm]', panel).forEach(b => b.addEventListener('click', () => { volMode = b.dataset.vm; drawVolumes(); }));
  $$('.vt[data-n]', panel).forEach(b => b.addEventListener('click', () => {
    const n = Number(b.dataset.n);
    const has = set.has(n);
    commit(has ? [...set].filter(x => x !== n) : [...set, n], null, n, has ? null : n);
  }));
  /* Segnare tanti volumi trascinando (richiesta dell'utente): col mouse basta trascinare da un volume all'altro,
     col dito si tiene premuto un attimo e poi si scorre (così lo scorrimento della pagina resta libero).
     Si segna tutto l'intervallo dal primo volume a quello sotto il dito; il primo decide se si segna o si toglie. */
  const grid = panel.querySelector('.vol-grid');
  /** @type {any} */ let drag = null; let skipClick = false;
  const tileAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('.vol-grid .vt[data-n]');
  const paint = to => {
    drag.cur = to;
    const a = Math.min(drag.start, to), b = Math.max(drag.start, to);
    $$('.vt[data-n]', grid).forEach(t => { const n = +t.dataset.n; t.classList.toggle('paint', n >= a && n <= b); });
    grid.classList.add('painting'); grid.classList.toggle('paint-del', !drag.val);
  };
  const endDrag = ok => {
    if (!drag) return;
    clearTimeout(drag.hold);
    const d = drag; drag = null;
    if (!d.on) return;
    skipClick = true; setTimeout(() => { skipClick = false; }, 400);
    grid.classList.remove('painting', 'paint-del');
    if (!ok) { $$('.vt.paint', grid).forEach(t => t.classList.remove('paint')); return; }
    const a = Math.min(d.start, d.cur), b = Math.max(d.start, d.cur), k = b - a + 1;
    const span = Array.from({ length: k }, (_, i) => a + i);
    const list = d.val ? [...set, ...span] : [...set].filter(x => x < a || x > b);
    commit(list, k > 1 ? `${k} ${volWord(k)} ${d.val ? word[1] : (reading ? 'non più letti' : 'tolti')}` : null, d.val ? d.cur : null, d.val && k === 1 ? d.cur : null);
  };
  grid.addEventListener('pointerdown', e => {
    const t = e.target.closest('.vt[data-n]'); if (!t || e.button > 0) return;
    const n = +t.dataset.n;
    drag = { start: n, cur: n, val: !set.has(n), on: false, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse', id: e.pointerId };
    if (drag.touch) drag.hold = setTimeout(() => { if (!drag) return; drag.on = true; navigator.vibrate?.(12); paint(n); }, 300);
  });
  grid.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      if (drag.touch) { if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) { clearTimeout(drag.hold); drag = null; } return; }
      const t = tileAt(e.clientX, e.clientY);
      if (!t || +t.dataset.n === drag.start) return;
      drag.on = true; grid.setPointerCapture?.(e.pointerId); paint(drag.start);
    }
    const t = tileAt(e.clientX, e.clientY);
    if (t && +t.dataset.n !== drag.cur) { paint(+t.dataset.n); navigator.vibrate?.(4); }
  });
  grid.addEventListener('touchmove', e => { if (drag?.on) e.preventDefault(); }, { passive: false });
  grid.addEventListener('pointerup', () => endDrag(true));
  grid.addEventListener('pointercancel', () => endDrag(false));
  grid.addEventListener('lostpointercapture', () => endDrag(true));
  grid.addEventListener('contextmenu', e => { if (drag || skipClick) e.preventDefault(); });
  grid.addEventListener('click', e => { if (skipClick) { e.preventDefault(); e.stopPropagation(); skipClick = false; } }, true);
  $('#vol-more')?.addEventListener('click', () => {
    const added = ensureInLib(cur);
    DB.series[id].totalOverride = slots + 1;
    touch(id); save(); updateTopStat();
    if (added) drawDetail(); else drawVolumes();
    $('#vol-more')?.focus();
  });
  $('#vol-less')?.addEventListener('click', () => {
    const added = ensureInLib(cur);
    const s = DB.series[id], v = slots - 1;
    s.totalOverride = v > 0 && v !== baseVolumes(s) ? v : null;
    touch(id); save(); updateTopStat();
    if (added) drawDetail(); else drawVolumes();
    ($('#vol-less') || $('#vol-more'))?.focus();
  });
  $('#range-form').addEventListener('submit', e => {
    e.preventDefault();
    const mode = e.submitter?.dataset.mode || 'add';
    const r = parseRange($('#range').value);
    if (!r) { toast('Scrivi i volumi così: 1-5, 8, 12'); $('#range').focus(); return; }
    const list = mode === 'add' ? [...set, ...r] : [...set].filter(x => !r.has(x));
    commit(list, mode === 'add' ? `${r.size} ${volWord(r.size)} ${r.size === 1 ? word[0] : word[1]}` : `${r.size} ${volWord(r.size)} ${r.size === 1 ? 'tolto' : 'tolti'}`);
  });
  $('#total').addEventListener('change', e => {
    const v = parseInt(e.target.value, 10);
    const before = medalOf(DB.series[id]);
    ensureInLib(cur);
    const s = DB.series[id];
    s.totalOverride = Number.isFinite(v) && v > 0 ? (v === baseVolumes(s) ? null : Math.min(v, 999)) : null;
    touch(id); save(); drawDetail();
    const after = medalOf(s);
    if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal(s, after);
  });
  $('#total-reset')?.addEventListener('click', () => { DB.series[id].totalOverride = null; touch(id); save(); drawDetail(); });
  $('#all')?.addEventListener('click', () => commit(Array.from({ length: slots }, (_, k) => k + 1), reading ? `Tutti i ${slots} volumi letti` : `Tutti i ${slots} volumi segnati`));
  $('#none')?.addEventListener('click', () => {
    const prev = [...set];
    setVols(id, field, []); drawVolumes();
    toast(reading ? 'Letture tolte' : 'Volumi tolti', { label: 'Annulla', run: () => { setVols(id, field, prev); if (detail?.id === id) drawVolumes(); } });
  });

  if (focusN) panel.querySelector(`.vt[data-n="${focusN}"]`)?.focus();
}
