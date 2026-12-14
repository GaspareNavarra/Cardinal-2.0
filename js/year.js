// Cardinal: il visore di un riepilogo (js/wrapped.js prepara edizioni e dati): schede a tutto schermo da sfogliare
// (tocco a destra o a sinistra, frecce, scorrimento automatico che si ferma tenendo premuto). L'ultima scheda è la
// card verticale da condividere sui social (js/card.js, storyCard), con l'anteprima già disegnata.
import { $, $$, esc, MOTION } from './core.js';
import { volWord } from './util.js';
import { ICON, softDialog } from './ui.js';
import { MONTHS_LONG } from './wrapped.js';

const INIT = ['G', 'F', 'M', 'A', 'M', 'G', 'L', 'A', 'S', 'O', 'N', 'D'];
const STEP = 6500;
const TIER = ['', 'Comune', 'Non comune', 'Raro', 'Epico', 'Leggendario'];
const vols = n => `${n} ${volWord(n)}`;
const dayLong = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

const cover = (c, cls = '') => c.thumb
  ? `<img class="${cls}" src="${esc(c.thumb)}" alt="">`
  : `<i class="${cls}" style="--c:${esc(c.color || 'var(--accent)')}"></i>`;
const fan = list => `<div class="yr-covers" aria-hidden="true">${list.slice(0, 5).map((c, i) => c.thumb ? `<img src="${esc(c.thumb)}" alt="" style="--i:${i}">` : `<i style="--i:${i};--c:${esc(c.color || 'var(--accent)')}"></i>`).join('')}</div>`;
function bars(arr, best) {
  const mx = Math.max(...arr, 1);
  return `<ol class="yr-bars" style="--n:${arr.length}" aria-hidden="true">${arr.map((n, i) => `<li class="${i === best ? 'on' : ''}"><em>${n || ''}</em><i style="--h:${(n / mx).toFixed(3)};--i:${i}"></i><span>${INIT[i]}</span></li>`).join('')}</ol>`;
}

// ogni scheda: [variante dello sfondo, html]
function slides(e, d) {
  const out = [];
  const empty = !d.acq && !d.read && !d.fresh;
  out.push(['intro', `<span class="yr-ghost mono" aria-hidden="true">${e.Y}</span>
    <small>${esc(d.who)}</small><h2 class="yr-big yr-title">${esc(e.title)}</h2><p>${esc(e.period)}. ${empty ? 'Un periodo tranquillo sugli scaffali.' : 'Quello che è successo sui tuoi scaffali, in poche schede.'}</p>
    <p class="yr-hint">Tocca a destra per andare avanti, tieni premuto per fermarti.</p>`]);
  if (d.acq) out.push(['acq', `<small>Entrati in libreria</small><b class="yr-num mono">${d.acq}</b>
    <p>${volWord(d.acq)} in ${d.series} serie.${d.bestAcq >= 0 ? ` Il mese più ricco: <b>${MONTHS_LONG[d.bestAcq]}</b>, con ${d.acqM[d.bestAcq]}.` : ''}</p>
    ${bars(d.acqM, d.bestAcq)}
    ${d.first ? `<p class="yr-foot">Il primo è stato <b>${esc(d.first.title)} ${d.first.n}</b>, il ${dayLong(d.first.t)}.</p>` : ''}`]);
  out.push(['read', d.read
    ? `<small>Letti</small><b class="yr-num mono">${d.read}</b><p>${volWord(d.read)} segnati come letti.${d.bestRead >= 0 ? ` Il mese delle letture: <b>${MONTHS_LONG[d.bestRead]}</b>.` : ''}</p>${bars(d.rdM, d.bestRead)}`
    : `<small>Letti</small><h2 class="yr-big yr-mid">La pila aspetta</h2><p>In questo periodo nessun volume segnato come letto. Nella scheda di una serie, con «Letti», li segni con un tocco.</p>`]);
  if (d.fresh) out.push(['fresh', `<small>Serie nuove</small><b class="yr-num mono">${d.fresh}</b><p>${d.fresh === 1 ? 'serie è entrata' : 'serie sono entrate'} per la prima volta in libreria.</p>${fan(d.freshCovers)}`]);
  if (d.top[0]) {
    const t = d.top[0];
    out.push(['top', `<small>La tua serie</small>
      <div class="yr-hero">${cover(t, 'yr-hero-cv')}</div>
      <h2 class="yr-big yr-mid">${esc(t.title)}</h2>
      <p>${t.a ? `${vols(t.a)} in libreria` : ''}${t.a && t.r ? ' e ' : ''}${t.r ? `${vols(t.r)} letti` : ''} in questo periodo.</p>
      ${d.top.length > 1 ? `<ol class="yr-rank">${d.top.slice(1).map((c, i) => `<li><span class="mono">${i + 2}</span>${cover(c, 'yr-rank-cv')}<b>${esc(c.title)}</b></li>`).join('')}</ol>` : ''}`]);
  }
  if (d.genre || d.author) out.push(['taste', `<small>I tuoi gusti</small>
    ${d.genre ? `<div class="yr-taste"><span>Il genere</span><h2 class="yr-big yr-mid">${esc(d.genre.name)}</h2></div>` : ''}
    ${d.author ? `<div class="yr-taste"><span>L'autore</span><h2 class="yr-big yr-mid">${esc(d.author.name)}</h2></div>` : ''}
    ${d.nGenres > 1 ? `<p>${d.nGenres} generi diversi in tutto.</p>` : ''}`]);
  if (d.days) out.push(['streak', `<small>Costanza</small><b class="yr-num mono">${d.streak}</b><p>${d.streak === 1 ? 'giorno' : 'giorni di fila'} con un volume nuovo o letto: la tua serie più lunga.</p>
    <ul class="yr-facts"><li><b class="mono">${d.days}</b><span>${d.days === 1 ? 'giorno' : 'giorni'} con qualcosa di segnato</span></li>
    ${d.busy ? `<li><b class="mono">${d.busy.n}</b><span>il ${dayLong(d.busy.t)}, il giorno più pieno</span></li>` : ''}</ul>`]);
  if (d.nGold || d.nPlat || d.achv) out.push(['goals', `<small>Traguardi</small>
    <div class="yr-medals"><div><b class="mono">${d.nGold}</b><span>${d.nGold === 1 ? 'serie completata' : 'serie completate'}</span></div><div><b class="mono">${d.nPlat}</b><span>di platino</span></div></div>
    ${d.gold.length ? fan(d.gold) : ''}
    <p>${d.achv ? `${d.achv} ${d.achv === 1 ? 'obiettivo sbloccato' : 'obiettivi sbloccati'}, ${d.pts} punti.${d.rare ? ` Il più raro: <b>${esc(d.rare.name)}</b> (${TIER[d.rare.tier].toLowerCase()}).` : ''}` : 'Nessun obiettivo nuovo, ma le serie complete contano lo stesso.'}</p>`]);
  out.push(['persona', `<small>Che lettore sei stato</small><h2 class="yr-big yr-persona">${esc(d.persona.name)}</h2><p>${esc(d.persona.desc)}</p>
    <p class="yr-foot">Livello ${d.level.L}, ${esc(d.level.rank)}.</p>`]);
  out.push(['card', `<small>Condividi con chi vuoi!</small>
    <div class="yr-card"><div class="yr-card-wait" aria-hidden="true"></div><img id="yr-card-img" alt="La card del riepilogo: ${esc(e.mine)}" hidden></div>
    <div class="row yr-acts"><button class="btn primary" type="button" id="yr-share">${ICON.share}Condividi</button><button class="btn ghost" type="button" id="yr-again">Rivedi</button></div>`]);
  return out;
}

export function openYear(e, d, from) {
  const list = slides(e, d);
  const dlg = document.createElement('dialog');
  dlg.className = 'yr-dlg';
  dlg.setAttribute('aria-label', e.title);
  dlg.innerHTML = `
    <div class="yr-in">
      <div class="yr-prog" aria-hidden="true">${list.map(() => '<i><b></b></i>').join('')}</div>
      <button class="btn ghost dl-x yr-x" type="button" aria-label="Chiudi">${ICON.close}</button>
      ${list.map(([v, h], i) => `<section class="yr-slide" data-v="${v}" data-i="${i}" ${i ? 'hidden' : ''} aria-roledescription="scheda" aria-label="${i + 1} di ${list.length}"><span class="yr-orb a" aria-hidden="true"></span><span class="yr-orb b" aria-hidden="true"></span>${h}</section>`).join('')}
      <button class="yr-nav prev" type="button" aria-label="Scheda precedente"></button>
      <button class="yr-nav next" type="button" aria-label="Scheda successiva"></button>
    </div>`;
  document.body.append(dlg);
  let i = 0, timer = null, paused = false, t0 = 0, left = STEP;
  const bars = $$('.yr-prog b', dlg);
  // la card si disegna subito, mentre si sfogliano le schede
  let card = null, cardUrl = null;
  const cardP = import('./card.js').then(m => m.storyCard(e, d)).then(cv => {
    card = cv;
    return new Promise(r => cv.toBlob(r, 'image/png'));
  }).then(blob => {
    if (!blob || !dlg.isConnected) return;
    cardUrl = URL.createObjectURL(blob);
    const img = $('#yr-card-img', dlg);
    img.onload = () => { img.hidden = false; $('.yr-card-wait', dlg)?.remove(); };
    img.src = cardUrl;
  }).catch(() => {});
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
  dlg.addEventListener('pointerdown', ev => { if (ev.target.closest('.yr-nav')) { downAt = performance.now(); pause(); } });
  dlg.addEventListener('pointerup', () => { if (paused) setTimeout(resume, 0); });
  dlg.addEventListener('click', ev => { if (ev.target.closest('.yr-nav') && performance.now() - downAt > 350) ev.stopImmediatePropagation(); }, true);
  dlg.addEventListener('keydown', ev => {
    if (ev.key === 'ArrowRight') { ev.preventDefault(); show(i + 1); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); show(i - 1); }
  });
  dlg.addEventListener('click', async ev => {
    if (ev.target.closest('#yr-again')) show(0);
    const b = ev.target.closest('#yr-share');
    if (b) {
      b.disabled = true;
      await cardP;
      if (card) { const { shareCanvas } = await import('./card.js'); await shareCanvas(card, `cardinal-${e.id}.png`, `${e.mine} su Cardinal`); }
      b.disabled = false;
    }
  });
  dlg.addEventListener('close', () => { clearTimeout(timer); if (cardUrl) URL.revokeObjectURL(cardUrl); dlg.remove(); from?.isConnected && from.focus({ preventScroll: true }); });
  softDialog(dlg).showModal();
  show(0);
}
