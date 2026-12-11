// Cardinal: "Il tuo anno" (richiesta dell'utente): il riepilogo dell'anno a schede animate, da sfogliare
// (tocco a destra o a sinistra, frecce, scorrimento automatico che si ferma tenendo premuto) e da condividere
// come immagine. Le date esistono per serie (addedAt) e per obiettivo, non per volume: le schede "dell'anno"
// contano le serie entrate in libreria e gli obiettivi sbloccati; il resto è la libreria com'è oggi.
import { $, $$, esc, MOTION } from './core.js';
import { DB } from './state.js';
import { titleOf, volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { ICON, softDialog } from './ui.js';
import { GENRES } from './search.js';
import { ACHIEVEMENTS, libStats, pointsOf, readerLevel } from './achievements.js';
import { profileOf } from './profile.js';

const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const MONTHS = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'];
const STEP = 6500;

export const yearNow = () => new Date().getFullYear();

function yearData(Y = yearNow()) {
  const all = cleanList().filter(s => s.owned?.length);
  const added = all.filter(s => s.addedAt && new Date(s.addedAt).getFullYear() === Y).sort((a, b) => b.owned.length - a.owned.length);
  const months = Array(12).fill(0); added.forEach(s => months[new Date(s.addedAt).getMonth()]++);
  const top = (list, key) => { const m = new Map(); list.forEach(s => (s[key] || []).forEach(x => m.set(x, (m.get(x) || 0) + s.owned.length))); return [...m].sort((a, b) => b[1] - a[1])[0] || null; };
  const src = added.length ? added : all;
  const g = top(src, 'genres'), a = top(src, 'authors');
  const got = DB.settings.achievements || {};
  const achv = ACHIEVEMENTS.filter(x => got[x.id] && new Date(got[x.id]).getFullYear() === Y);
  const st = libStats();
  return {
    Y, added, months, best: months.indexOf(Math.max(...months)), addedVols: added.reduce((n, s) => n + s.owned.length, 0),
    genre: g && [new Map(GENRES).get(g[0]) || g[0], g[1]], author: a, fromYear: !!added.length,
    achv, pts: achv.reduce((n, x) => n + pointsOf(x), 0), rare: achv.reduce((r, x) => (!r || x.tier > r.tier ? x : r), null),
    st, pct: st.vols ? Math.round(st.readOwned / st.vols * 100) : 0, lv: readerLevel(), who: profileOf().name,
  };
}

const covers = list => `<div class="yr-covers" aria-hidden="true">${list.slice(0, 5).map((s, i) => s.thumb ? `<img src="${esc(s.thumb)}" alt="" style="--i:${i}">` : `<i style="--i:${i};--c:${esc(s.color || 'var(--accent)')}"></i>`).join('')}</div>`;
function slides(d) {
  const out = [];
  out.push(`<small>${esc(d.who)}</small><h2 class="yr-big">Il tuo ${d.Y}</h2><p>Un anno di scaffali, in poche schede.</p><p class="yr-hint">Tocca a destra per andare avanti.</p>`);
  if (d.added.length) {
    out.push(`<small>Quest'anno sono entrate in libreria</small><b class="yr-num mono">${d.added.length}</b><p>${d.added.length === 1 ? 'serie nuova' : 'serie nuove'}, con ${d.addedVols} ${volWord(d.addedVols)}.</p>${covers(d.added)}`);
    const mx = Math.max(...d.months, 1);
    out.push(`<small>Il mese più ricco</small><h2 class="yr-big">${MONTHS_LONG[d.best]}</h2><p>${d.months[d.best]} ${d.months[d.best] === 1 ? 'serie nuova' : 'serie nuove'}.</p>
      <ol class="yr-bars" aria-hidden="true">${d.months.map((n, i) => `<li class="${i === d.best ? 'on' : ''}"><i style="--h:${(n / mx).toFixed(3)};--i:${i}"></i><span>${MONTHS[i]}</span></li>`).join('')}</ol>`);
  } else {
    out.push(`<small>La tua libreria oggi</small><b class="yr-num mono">${d.st.series}</b><p>serie, con ${d.st.vols} ${volWord(d.st.vols)}. Quest'anno nessuna serie nuova: l'anno prossimo si ricomincia.</p>`);
  }
  if (d.genre) out.push(`<small>${d.fromYear ? 'Il genere del tuo anno' : 'Il tuo genere'}</small><h2 class="yr-big">${esc(d.genre[0])}</h2><p>${d.genre[1]} ${volWord(d.genre[1])} ${d.fromYear ? 'tra le serie nuove' : 'in libreria'}.</p>`);
  if (d.author) out.push(`<small>${d.fromYear ? 'L\'autore del tuo anno' : 'Il tuo autore'}</small><h2 class="yr-big yr-mid">${esc(d.author[0])}</h2><p>${d.author[1]} ${volWord(d.author[1])}.</p>`);
  out.push(`<small>Le letture, oggi</small><b class="yr-num mono">${d.pct}%</b><p>dei volumi che hai è letto: ${d.st.readOwned} su ${d.st.vols}.</p><div class="yr-ring" aria-hidden="true" style="--p:${d.pct}"></div>`);
  out.push(`<small>La tua bacheca</small><div class="yr-medals"><div><b class="mono">${d.st.complete - d.st.plat}</b><span>serie d'oro</span></div><div><b class="mono">${d.st.plat}</b><span>serie di platino</span></div></div><p>Tutti i volumi usciti, e per il platino anche letti.</p>`);
  out.push(d.achv.length
    ? `<small>Obiettivi sbloccati nel ${d.Y}</small><b class="yr-num mono">${d.achv.length}</b><p>per ${d.pts} punti.${d.rare ? ` Il più raro: <b>${esc(d.rare.name)}</b>.` : ''}</p>`
    : `<small>Obiettivi</small><h2 class="yr-big yr-mid">Tutti da scoprire</h2><p>Quest'anno nessun obiettivo nuovo: il profilo ti dice quali sono i più vicini.</p>`);
  out.push(`<small>Il tuo livello</small><b class="yr-num mono">${d.lv.L}</b><p>${esc(d.lv.rank)}, ${d.lv.points} punti.</p>`);
  out.push(`<small>Il tuo ${d.Y} in breve</small><ul class="yr-sum">
      <li><b class="mono">${d.added.length}</b><span>serie nuove</span></li><li><b class="mono">${d.pct}%</b><span>letto</span></li>
      <li><b class="mono">${d.achv.length}</b><span>obiettivi</span></li><li><b class="mono">${d.lv.L}</b><span>livello</span></li></ul>
    <div class="row yr-acts"><button class="btn primary" type="button" id="yr-share">${ICON.share}Condividi</button><button class="btn ghost" type="button" id="yr-again">Rivedi</button></div>`);
  return out;
}

export function openYear(from) {
  const d = yearData(), list = slides(d);
  const dlg = document.createElement('dialog');
  dlg.className = 'yr-dlg';
  dlg.setAttribute('aria-label', `Il tuo ${d.Y}`);
  dlg.innerHTML = `
    <div class="yr-in">
      <div class="yr-prog" aria-hidden="true">${list.map(() => '<i><b></b></i>').join('')}</div>
      <button class="btn ghost dl-x yr-x" type="button" aria-label="Chiudi">${ICON.close}</button>
      ${list.map((h, i) => `<section class="yr-slide" data-i="${i}" ${i ? 'hidden' : ''} aria-roledescription="scheda" aria-label="${i + 1} di ${list.length}">${h}</section>`).join('')}
      <button class="yr-nav prev" type="button" aria-label="Scheda precedente"></button>
      <button class="yr-nav next" type="button" aria-label="Scheda successiva"></button>
    </div>`;
  document.body.append(dlg);
  let i = 0, timer = null, paused = false, t0 = 0, left = STEP;
  const bars = $$('.yr-prog b', dlg);
  const show = k => {
    if (k < 0) k = 0;
    if (k >= list.length) return;
    i = k;
    $$('.yr-slide', dlg).forEach(s => { const on = Number(s.dataset.i) === i; s.hidden = !on; s.classList.toggle('in', on); });
    bars.forEach((b, n) => { b.getAnimations().forEach(a => a.cancel()); b.style.transform = n < i ? 'scaleX(1)' : 'scaleX(0)'; });
    dlg.querySelector('.yr-nav.next').hidden = i === list.length - 1;
    run(STEP);
  };
  const run = ms => {
    clearTimeout(timer); left = ms; t0 = performance.now();
    if (i >= list.length - 1) { bars[i].style.transform = 'scaleX(1)'; return; }
    if (MOTION) bars[i].animate([{ transform: `scaleX(${1 - ms / STEP})` }, { transform: 'scaleX(1)' }], { duration: ms, easing: 'linear', fill: 'forwards' });
    else bars[i].style.transform = 'scaleX(1)';
    timer = setTimeout(() => show(i + 1), ms);
  };
  const pause = () => { if (paused) return; paused = true; clearTimeout(timer); left -= performance.now() - t0; bars[i].getAnimations().forEach(a => a.pause()); };
  const resume = () => { if (!paused) return; paused = false; bars[i].getAnimations().forEach(a => a.cancel()); run(Math.max(200, left)); };
  $('.yr-nav.next', dlg).addEventListener('click', () => show(i + 1));
  $('.yr-nav.prev', dlg).addEventListener('click', () => show(i - 1));
  $('.yr-x', dlg).addEventListener('click', () => dlg.close());
  // tenendo premuto la scheda si ferma
  let downAt = 0;
  dlg.addEventListener('pointerdown', e => { if (e.target.closest('.yr-nav')) { downAt = performance.now(); pause(); } });
  dlg.addEventListener('pointerup', () => { if (paused) setTimeout(resume, 0); });
  dlg.addEventListener('click', e => { if (e.target.closest('.yr-nav') && performance.now() - downAt > 350) { e.stopImmediatePropagation(); } }, true);
  dlg.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1); }
  });
  dlg.addEventListener('click', async e => {
    if (e.target.closest('#yr-again')) show(0);
    if (e.target.closest('#yr-share')) {
      const b = e.target.closest('#yr-share'); b.disabled = true;
      const { yearCard, shareCanvas } = await import('./card.js');
      const cv = await yearCard({ year: d.Y, who: d.who, rows: [
        [String(d.added.length), d.added.length === 1 ? 'serie nuova' : 'serie nuove'],
        ...(d.genre ? [[d.genre[0], 'il genere dell\'anno']] : []),
        [`${d.pct}%`, 'dei volumi letti'],
        [String(d.achv.length), 'obiettivi sbloccati'],
        [`${d.lv.L}`, `livello, ${d.lv.rank}`],
      ] });
      await shareCanvas(cv, `cardinal-${d.Y}.png`, `Il mio ${d.Y} su Cardinal`);
      b.disabled = false;
    }
  });
  dlg.addEventListener('close', () => { clearTimeout(timer); dlg.remove(); from?.isConnected && from.focus({ preventScroll: true }); });
  softDialog(dlg).showModal();
  show(0);
}
