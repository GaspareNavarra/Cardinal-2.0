// Cardinal: statistiche del profilo.
import { $, $$, esc, MOTION } from './core.js';
import { titleOf, totalOf, volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { ICON, softDialog } from './ui.js';
import { GENRES } from './search.js';

/* ---------------- Statistiche (solo libreria normale, mai +18) ----------------
   Tutto calcolato dai dati che ci sono già. Le date di aggiunta esistono per serie, non per volume:
   per questo il grafico nel tempo conta le serie.
   Interattive (richiesta dell'utente): ogni dato si tocca e apre l'elenco delle serie che conta; il grafico della
   crescita si scorre col dito o col mouse (anche con le frecce) e dice il valore di ogni mese. Le barre crescono
   quando la scheda entra nello schermo. */
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const serieWord = n => (n === 1 ? 'serie' : 'serie');
const byTitle = (a, b) => titleOf(a.s).localeCompare(titleOf(b.s));

function readingStats() {
  const list = cleanList().filter(s => s.owned?.length);
  let owned = 0, readOwned = 0, gaps = 0;
  const genres = new Map(), authors = new Map(), near = [], complete = [], rest = [], read = [], toRead = [];
  const now = new Date(), months = Array.from({ length: 12 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + k, 1);
    return { y: d.getFullYear(), m: d.getMonth(), n: 0, list: [] };
  });
  const add = (map, k, s, n) => { const e = map.get(k) || { n: 0, list: [] }; e.n += n; e.list.push({ s, n }); map.set(k, e); };
  for (const s of list) {
    const o = s.owned, rd = new Set(s.read || []), r = o.filter(n => rd.has(n)).length;
    owned += o.length; readOwned += r;
    if (r) read.push({ s, n: r, of: o.length });
    if (o.length > r) toRead.push({ s, n: o.length - r });
    for (const g of s.genres || []) add(genres, g, s, o.length);
    for (const a of s.authors || []) add(authors, a, s, o.length);
    const t = totalOf(s);
    let miss = null;
    if (t) {
      const have = new Set(o); miss = [];
      for (let i = 1; i <= t; i++) if (!have.has(i)) miss.push(i);
    }
    if (miss && !miss.length) complete.push({ s, n: o.length });
    else if (miss && miss.length <= 3) near.push({ s, miss });
    else rest.push({ s, n: o.length, t, miss: miss?.length });
    const top = Math.max(...o); if (o.length < top) gaps++;
    if (s.addedAt) {
      const d = new Date(s.addedAt), b = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth());
      if (b) { b.n++; b.list.push({ s, at: s.addedAt }); }
    }
  }
  const it = new Map(GENRES);
  const top = (map, k, name = x => x) => [...map].sort((a, b) => b[1].n - a[1].n || String(a[0]).localeCompare(b[0])).slice(0, k)
    .map(([key, e]) => ({ name: name(key), n: e.n, list: e.list.sort((a, b) => b.n - a.n || byTitle(a, b)) }));
  near.sort((a, b) => a.miss.length - b.miss.length || byTitle(a, b));
  // quante serie c'erano in libreria alla fine di ogni mese (le serie senza data contano da sempre)
  const growth = months.map(b => { const end = new Date(b.y, b.m + 1, 1).getTime(); return { ...b, total: list.filter(s => !s.addedAt || s.addedAt < end).length }; });
  return {
    series: list.length, owned, readOwned, toRead: owned - readOwned, gaps, growth, months,
    read: read.sort((a, b) => b.n - a.n || byTitle(a, b)), toReadList: toRead.sort((a, b) => b.n - a.n || byTitle(a, b)),
    complete: complete.sort(byTitle), near, rest: rest.sort(byTitle),
    genres: top(genres, 6, g => it.get(g) || g), authors: top(authors, 5),
  };
}
const andList = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : String(a[0]));

/* Elenchi dietro ai dati: chiave del pulsante → titolo, riga di spiegazione, serie. Rifatti a ogni disegno. */
let drills = new Map();
const vols = n => `${n} ${volWord(n)}`;

// barre orizzontali di una sola serie di dati: nome a sinistra, valore scritto a destra (niente legenda, il colore è uno)
const barsHTML = (rows, key) => {
  const max = Math.max(...rows.map(r => r.n), 1);
  return `<ul class="st-bars">${rows.map((r, i) => `<li><button type="button" class="st-k st-bar" data-k="${key}:${i}" aria-label="${esc(r.name)}: ${vols(r.n)}. Vedi le serie">
    <span class="st-bn">${esc(r.name)}</span><span class="st-bv mono">${r.n}</span>
    <span class="st-track" aria-hidden="true"><i style="width:${Math.max(r.n / max * 100, 2)}%;--i:${i}"></i></span></button></li>`).join('')}</ul>`;
};
// anello della lettura: la parte letta col colore di sistema, la percentuale al centro
const ringHTML = pct => {
  const C = 2 * Math.PI * 42;
  return `<div class="st-ring" role="img" aria-label="${pct}% letto">
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="st-ring-bg" cx="50" cy="50" r="42"/><circle class="st-ring-fg" cx="50" cy="50" r="42" stroke-dasharray="${(pct / 100 * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
    <span class="st-hero" aria-hidden="true"><b class="mono">${pct}%</b><small>letto</small></span>
  </div>`;
};
// crescita: linea con l'area sotto, una sola serie di dati; primo e ultimo valore scritti accanto alla linea.
// Si scorre: un punto segue il mese più vicino e una nota dice quante serie c'erano.
function growthHTML(g) {
  const max = Math.max(...g.map(b => b.total), 1), min = Math.min(...g.map(b => b.total));
  const lo = Math.max(0, min - Math.ceil((max - min) * 0.25) - 1);
  const X = i => (i / (g.length - 1)) * 100, Y = v => 94 - ((v - lo) / (max - lo || 1)) * 80;
  const pts = g.map((b, i) => `${X(i).toFixed(2)},${Y(b.total).toFixed(2)}`).join(' ');
  const first = g[0], last = g.at(-1);
  const data = g.map(b => [+Y(b.total).toFixed(2), b.total, `${MONTHS_LONG[b.m]} ${b.y}`]);
  return `<div class="st-line" tabindex="0" role="slider" aria-label="Serie in libreria, mese per mese" aria-valuemin="0" aria-valuemax="${g.length - 1}" aria-valuenow="${g.length - 1}"
      aria-valuetext="${MONTHS_LONG[last.m]} ${last.y}: ${last.total} ${serieWord(last.total)}" data-g='${esc(JSON.stringify(data))}'>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon class="st-area" points="0,100 ${pts} 100,100"/>
      <polyline class="st-stroke" points="${pts}"/>
    </svg>
    <span class="st-dot" style="top:${Y(last.total).toFixed(2)}%" aria-hidden="true"></span>
    <span class="st-lv end mono" style="top:${Y(last.total).toFixed(2)}%" aria-hidden="true">${last.total}</span>
    <span class="st-lv start mono" style="top:${Y(first.total).toFixed(2)}%" aria-hidden="true">${first.total}</span>
    <span class="st-guide" aria-hidden="true"></span><span class="st-pin" aria-hidden="true"></span><span class="st-tip" aria-hidden="true"></span>
  </div>
  <ol class="st-axis" aria-hidden="true">${g.map(b => `<li>${MONTHS[b.m]}</li>`).join('')}</ol>
  <table class="sr-only"><caption>Serie in libreria alla fine del mese</caption><tbody>${g.map(b => `<tr><th>${MONTHS_LONG[b.m]} ${b.y}</th><td>${b.total}</td></tr>`).join('')}</tbody></table>`;
}
// barra divisa in parti, stessa tinta a intensità diverse; i nomi stanno nei riquadri sotto
const splitHTML = parts => `<div class="st-split" aria-hidden="true">${parts.filter(p => p.n).map((p, i) => `<i class="${p.cls}" style="flex-grow:${p.n};--i:${i}"></i>`).join('')}</div>`;
// riquadro toccabile: nome sopra, numero grande sotto; dietro si riempie per la sua parte del totale
const tileHTML = (k, cls, name, n, of, label) => `<li><button type="button" class="st-k st-tile ${cls}" data-k="${k}" ${n ? '' : 'disabled'} aria-label="${label}">
  <i class="st-fill" aria-hidden="true" style="--f:${of ? (n / of).toFixed(3) : 0}"></i><span class="st-tn">${name}</span><b class="mono">${n}</b></button></li>`;

export function statsHTML(numbers) {
  const x = readingStats();
  const head = `<div class="sec-head"><h2 class="h-sec" id="num-h">Statistiche</h2><p class="sub">${x.series ? 'La libreria in numeri. Tocca un dato per vedere le serie.' : 'La libreria in numeri'}</p></div>`;
  drills = new Map();
  if (!x.series) return `<section class="prof-num" aria-labelledby="num-h">${head}${numbers}<p class="st-note">Grafici e classifiche compaiono quando aggiungi la prima serie.</p></section>`;
  const pct = x.owned ? Math.round(x.readOwned / x.owned * 100) : 0;
  const mMax = Math.max(...x.months.map(b => b.n), 1), added = x.months.reduce((a, b) => a + b.n, 0);
  const grew = x.growth.at(-1).total - x.growth[0].total;
  const fmtDay = ts => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });

  drills.set('read', { title: 'Letti', sub: `${vols(x.readOwned)} letti, in ${x.read.length} ${serieWord(x.read.length)}.`, items: x.read.map(({ s, n, of }) => ({ s, info: `${n} su ${of}` })) });
  drills.set('toread', { title: 'Da leggere', sub: `${vols(x.toRead)} da leggere, in ${x.toReadList.length} ${serieWord(x.toReadList.length)}. Prima quelle con più volumi.`, items: x.toReadList.map(({ s, n }) => ({ s, info: vols(n) })) });
  drills.set('complete', { title: 'Complete', sub: 'Hai tutti i volumi usciti.', items: x.complete.map(({ s, n }) => ({ s, info: vols(n) })) });
  drills.set('near', { title: 'A un passo', sub: 'Mancano al massimo 3 volumi.', items: x.near.map(({ s, miss }) => ({ s, info: `${miss.length === 1 ? 'manca il' : 'mancano i'} <b class="mono">${andList(miss)}</b>` })) });
  drills.set('rest', { title: 'Le altre', sub: 'Mancano più di 3 volumi, o il totale non si conosce.', items: x.rest.map(({ s, n, t, miss }) => ({ s, info: t ? `${n} su ${t}${miss ? `, ne mancano ${miss}` : ''}` : vols(n) })) });
  x.genres.forEach((g, i) => drills.set(`g:${i}`, { title: g.name, sub: `${vols(g.n)} in ${g.list.length} ${serieWord(g.list.length)}.`, items: g.list.map(({ s, n }) => ({ s, info: vols(n) })) }));
  x.authors.forEach((a, i) => drills.set(`a:${i}`, { title: a.name, sub: `${vols(a.n)} in ${a.list.length} ${serieWord(a.list.length)}.`, items: a.list.map(({ s, n }) => ({ s, info: vols(n) })) }));
  x.months.forEach((b, i) => b.n && drills.set(`m:${i}`, { title: `Aggiunte a ${MONTHS_LONG[b.m]} ${b.y}`, sub: `${b.n} ${b.n === 1 ? 'serie entrata' : 'serie entrate'} in libreria.`, items: b.list.sort((p, q) => p.at - q.at).map(({ s, at }) => ({ s, info: fmtDay(at) })) }));

  return `
    <section class="prof-num" aria-labelledby="num-h">
      ${head}
      ${numbers}
      <button type="button" class="yr-open glass" id="yr-open"><span class="yr-o-n mono" aria-hidden="true">${new Date().getFullYear()}</span><span><b>Il tuo ${new Date().getFullYear()}</b><small>L'anno della tua libreria, in poche schede da sfogliare e condividere.</small></span><span class="yr-o-go" aria-hidden="true">${ICON.chev}</span></button>
      <div class="st-grid">
        <article class="st-card glass">
          <h3 class="h-sub">Lettura</h3>
          <div class="st-read">
            ${ringHTML(pct)}
            <ul class="st-legend">
              ${tileHTML('read', 'p1', 'Letti', x.readOwned, x.owned, `Letti: ${vols(x.readOwned)}. Vedi le serie`)}
              ${tileHTML('toread', 'p3', 'Da leggere', x.toRead, x.owned, `Da leggere: ${vols(x.toRead)}. Vedi le serie`)}
            </ul>
          </div>
          <p class="st-note">Sui ${x.owned} ${volWord(x.owned)} che hai.</p>
        </article>
        <article class="st-card glass">
          <h3 class="h-sub">Serie</h3>
          ${splitHTML([{ n: x.complete.length, cls: 'p1' }, { n: x.near.length, cls: 'p2' }, { n: x.rest.length, cls: 'p3' }])}
          <ul class="st-dl">
            ${tileHTML('complete', 'p1', 'Complete', x.complete.length, x.series, `Complete: ${x.complete.length}. Vedi le serie`)}
            ${tileHTML('near', 'p2', 'A un passo', x.near.length, x.series, `A un passo: ${x.near.length}. Vedi le serie`)}
            ${tileHTML('rest', 'p3', 'Le altre', x.rest.length, x.series, `Le altre: ${x.rest.length}. Vedi le serie`)}
          </ul>
          <p class="st-note">A un passo: mancano al massimo 3 volumi.${x.gaps ? ` <b>${x.gaps === 1 ? 'Una serie ha' : `${x.gaps} serie hanno`} dei buchi</b>: manca qualche volume prima dell'ultimo che hai.` : ''}</p>
        </article>
        ${x.near.length ? `<article class="st-card glass st-wide">
          <h3 class="h-sub">Quasi complete</h3>
          <ul class="st-near">${x.near.slice(0, 6).map(({ s, miss }) => `<li><a href="#/manga/${s.id}">${esc(titleOf(s))}</a><span>${miss.length === 1 ? 'manca il volume' : 'mancano i volumi'} <b class="mono">${andList(miss)}</b></span></li>`).join('')}</ul>
        </article>` : ''}
        ${x.genres.length ? `<article class="st-card glass">
          <h3 class="h-sub">Generi più presenti</h3>
          ${barsHTML(x.genres, 'g')}
          <p class="st-note">Volumi che hai, per genere. Una serie può avere più generi.</p>
        </article>` : ''}
        ${x.authors.length ? `<article class="st-card glass">
          <h3 class="h-sub">Autori più collezionati</h3>
          ${barsHTML(x.authors, 'a')}
          <p class="st-note">Volumi che hai, per autore.</p>
        </article>` : ''}
        <article class="st-card glass st-half">
          <h3 class="h-sub">La libreria nell'ultimo anno</h3>
          ${growthHTML(x.growth)}
          <p class="st-note">Serie in libreria alla fine di ogni mese: ${grew > 0 ? `${grew} in più in un anno` : 'nessuna in più in un anno'}.</p>
        </article>
        ${added ? `<article class="st-card glass st-half">
          <h3 class="h-sub">Serie aggiunte negli ultimi 12 mesi</h3>
          <ol class="st-cols">${x.months.map((b, i) => `<li><button type="button" class="st-k st-colb" data-k="m:${i}" ${b.n ? '' : 'disabled'} aria-label="${MONTHS_LONG[b.m]} ${b.y}: ${b.n} ${serieWord(b.n)}${b.n ? '. Vedi le serie' : ''}">
            <span class="st-col"><span class="st-cv mono">${b.n || ''}</span><i aria-hidden="true" style="height:${b.n ? Math.max(b.n / mMax * 100, 4) : 0}%;--i:${i}"></i></span>
            <span class="st-cm">${MONTHS[b.m]}</span></button></li>`).join('')}</ol>
          <p class="st-note">${added} ${added === 1 ? 'serie aggiunta' : 'serie aggiunte'} in un anno. Conta il giorno in cui la serie è entrata in libreria.</p>
        </article>` : ''}
      </div>
    </section>`;
}

// pannello con le serie dietro a un dato; toccandone una si apre la scheda
function openDrill(k, from) {
  const d = drills.get(k); if (!d) return;
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg st-dlg';
  dlg.setAttribute('aria-labelledby', 'sd-h');
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="sd-h">${esc(d.title)}</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <p class="dl-t">${d.sub}</p>
      <ul class="st-near st-dlist">${d.items.map(({ s, info }) => `<li><a href="#/manga/${s.id}">${esc(titleOf(s))}</a><span>${info}</span></li>`).join('')}</ul>
    </form>`;
  document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target.closest('a')) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus({ preventScroll: true }); });
  softDialog(dlg).showModal();
}

// crescita: il punto segue il mese più vicino al dito o al mouse; frecce, Inizio e Fine da tastiera
function bindLine(el) {
  const g = JSON.parse(el.dataset.g), last = g.length - 1;
  const pin = $('.st-pin', el), tip = $('.st-tip', el), guide = $('.st-guide', el);
  let i = last;
  const show = k => {
    i = Math.max(0, Math.min(last, k));
    const [y, n, label] = g[i], x = (i / last) * 100;
    pin.style.left = guide.style.left = tip.style.left = `${x}%`;
    pin.style.top = tip.style.top = `${y}%`;
    tip.innerHTML = `<span><b class="mono">${n}</b> ${serieWord(n)}</span><small>${label}</small>`;
    tip.classList.toggle('below', y < 45); // in alto la nota va sotto il punto, per non coprire il titolo
    tip.dataset.side = x < 18 ? 'l' : x > 82 ? 'r' : '';
    el.classList.add('scrub');
    el.setAttribute('aria-valuenow', i); el.setAttribute('aria-valuetext', `${label}: ${n} ${serieWord(n)}`);
  };
  const hide = () => el.classList.remove('scrub');
  const at = e => { const r = el.getBoundingClientRect(); show(Math.round(((e.clientX - r.left) / r.width) * last)); };
  el.addEventListener('pointerdown', at);
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) at(e); });
  el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
  el.addEventListener('focus', () => show(i));
  el.addEventListener('blur', hide);
  el.addEventListener('keydown', e => {
    const k = { ArrowLeft: i - 1, ArrowDown: i - 1, ArrowRight: i + 1, ArrowUp: i + 1, Home: 0, End: last }[e.key];
    if (k === undefined) return;
    e.preventDefault(); show(k);
  });
  // al telefono: un tocco fuori dal grafico toglie il punto
  document.addEventListener('pointerdown', e => { if (el.isConnected && !el.contains(e.target) && document.activeElement !== el) hide(); });
}

let seen = null;
export function bindStats(root) {
  $('#yr-open', root)?.addEventListener('click', e => { const b = e.currentTarget; import('./year.js').then(m => m.openYear(b)); });
  const grid = $('.st-grid', root); if (!grid) return;
  $$('.st-k[data-k]', grid).forEach(b => b.addEventListener('click', () => openDrill(b.dataset.k, b)));
  const line = $('.st-line', grid); if (line) bindLine(line);
  // le barre crescono quando la scheda entra nello schermo; quelle già visibili sono subito al loro posto
  // (niente animazioni dentro la pagina che sta entrando: su iPhone bloccavano il disegno)
  const cards = $$('.st-card', grid);
  if (!MOTION || !('IntersectionObserver' in window)) { cards.forEach(c => c.classList.add('st-on')); return; }
  cards.forEach(c => { const r = c.getBoundingClientRect(); if (r.top < innerHeight && r.bottom > 0) c.classList.add('st-on'); });
  grid.classList.add('st-anim');
  seen?.disconnect();
  seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('st-on'); seen.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  cards.forEach(c => { if (!c.classList.contains('st-on')) seen.observe(c); });
}
