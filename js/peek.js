// Cardinal: sbirciare una serie dallo scaffale (richiesta dell'utente).
// Tenendo premuta una serie in libreria (o col tasto destro del mouse) la fila si stacca e si apre un pannello con
// i volumi, la medaglia, il prossimo da leggere e quelli che mancano, senza aprire la scheda. "Segna letto"
// segna il prossimo volume da leggere al volo.
import { $, esc, MOTION } from './core.js';
import { DB } from './state.js';
import { altTitleOf, titleOf, totalOf, volWord } from './util.js';
import { ICON, softDialog } from './ui.js';
import { MEDAL, RANK, drawShelves, medalHTML, medalOf } from './library.js';
import { setVols } from './series.js';
import { announceMedal } from './profile.js';

const HOLD = 450;
let press = null, skip = false;

function peekHTML(s) {
  const t = totalOf(s), own = new Set(s.owned || []), rd = new Set(s.read || []);
  const next = (s.owned || []).find(n => !rd.has(n));
  const miss = t ? Array.from({ length: t }, (_, i) => i + 1).filter(n => !own.has(n)) : [];
  const m = medalOf(s), alt = altTitleOf(s), readOwned = (s.owned || []).filter(n => rd.has(n)).length;
  const slots = Math.max(t || 0, ...own, 0);
  const strip = slots && slots <= 120 ? `<div class="pk-strip" aria-hidden="true">${Array.from({ length: slots }, (_, i) => `<i class="${own.has(i + 1) ? 'on' : ''} ${rd.has(i + 1) ? 'rd' : ''}"></i>`).join('')}</div>` : '';
  const missTxt = miss.length ? (miss.length <= 8 ? `Mancano i volumi <b class="mono">${miss.join(', ')}</b>.` : `Mancano ${miss.length} volumi.`) : t ? 'Hai tutti i volumi usciti.' : 'Totale dei volumi non ancora noto.';
  return `
    <div class="dl-head"><h2 id="pk-h">${esc(titleOf(s))}</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
    <div class="pk-body">
      ${s.cover || s.thumb ? `<img class="pk-cv" src="${esc(s.thumb || s.cover)}" alt="" referrerpolicy="no-referrer">` : `<span class="pk-cv" style="--c:${esc(s.color || 'var(--accent)')}"></span>`}
      <div class="pk-t">
        ${alt && alt !== titleOf(s) ? `<small>${esc(alt)}</small>` : ''}
        <p class="pk-n"><b class="mono">${own.size}</b>${t ? ` di ${t}` : ''} ${volWord(own.size)}, <b class="mono">${readOwned}</b> ${readOwned === 1 ? 'letto' : 'letti'}</p>
        ${m ? `<p class="pk-medal">${medalHTML(m)}<span>${MEDAL[m].name}</span></p>` : ''}
        <p class="pk-miss">${missTxt}</p>
      </div>
    </div>
    ${strip}
    <div class="row sh-acts">
      <a class="btn primary" href="#/manga/${s.id}">Apri la scheda</a>
      ${next ? `<button class="btn" type="button" id="pk-read">Segna letto il ${next}</button>` : (s.owned || []).length ? '<span class="pk-done">Letti tutti quelli che hai</span>' : ''}
    </div>`;
}

export function openPeek(id, run) {
  const s = DB.series[id]; if (!s) return;
  let dirty = false;
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg peek-dlg';
  dlg.setAttribute('aria-labelledby', 'pk-h');
  dlg.innerHTML = `<form class="dl-in glass" method="dialog"></form>`;
  const form = $('form', dlg);
  const draw = () => {
    form.innerHTML = peekHTML(DB.series[id]);
    $('#pk-read', form)?.addEventListener('click', () => {
      const cur = DB.series[id], rd = new Set(cur.read || []), n = cur.owned.find(x => !rd.has(x));
      const before = medalOf(cur);
      setVols(id, 'read', [...rd, n]); dirty = true;
      const after = medalOf(DB.series[id]);
      if (after && (RANK[after] || 0) > (RANK[before] || 0)) announceMedal(DB.series[id], after);
      draw();
      $('#pk-read', form)?.focus();
    });
  };
  draw();
  document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target.closest('a')) dlg.close(); });
  dlg.addEventListener('close', () => {
    dlg.remove(); run?.classList.remove('peeked');
    if (dirty && $('#shelves')) drawShelves();
    else if (run?.isConnected) run.focus({ preventScroll: true });
  });
  run?.classList.add('peeked');
  softDialog(dlg).showModal();
}

const runOf = e => e.target.closest?.('#shelves a.run[data-id]');
const cancel = () => { if (!press) return; clearTimeout(press.t); press.run.classList.remove('arming'); press = null; };
document.addEventListener('pointerdown', e => {
  const run = runOf(e); if (!run || e.button > 0) return;
  cancel();
  press = { run, x: e.clientX, y: e.clientY, t: setTimeout(() => {
    const r = press?.run; cancel(); if (!r?.isConnected) return;
    skip = true; setTimeout(() => { skip = false; }, 600);
    navigator.vibrate?.(15);
    openPeek(Number(r.dataset.id), r);
  }, HOLD) };
  if (MOTION) run.classList.add('arming');
});
document.addEventListener('pointermove', e => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 10) cancel(); }, { passive: true });
['pointerup', 'pointercancel', 'scroll'].forEach(ev => addEventListener(ev, cancel, { passive: true, capture: true }));
// dopo la pressione lunga la serie non si apre; col mouse il tasto destro fa lo stesso
document.addEventListener('click', e => { if (skip && runOf(e)) { e.preventDefault(); e.stopPropagation(); skip = false; } }, true);
document.addEventListener('contextmenu', e => {
  const run = runOf(e); if (!run) return;
  e.preventDefault();
  if (!press && e.pointerType !== 'touch' && e.pointerType !== 'pen') openPeek(Number(run.dataset.id), run);
});
