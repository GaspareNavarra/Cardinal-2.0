// Cardinal: i riepiloghi del lettore (richiesta dell'utente, "come il wrapped di Spotify").
// Due edizioni l'anno, che escono da sole: l'estate (gennaio-giugno) il primo lunedì di luglio, l'anno intero
// il primo lunedì di dicembre. Ogni anno ricompaiono aggiornate, senza toccare il codice.
// I numeri vengono dallo storico dei volumi: `vt` di ogni serie (js/merge.js) ha l'ora in cui un volume è entrato
// in libreria e in cui è stato segnato letto. I volumi segnati prima che esistesse lo storico (dicembre 2026)
// hanno l'ora dell'ultima modifica della loro serie: per quel periodo i mesi sono approssimati.
// Finito il periodo, il riepilogo si ferma: si salva in DB.settings.wrapped (va online con le impostazioni), così
// togliere una serie più avanti non cambia un riepilogo già uscito.
// Nel profilo: gli ultimi 3 usciti; gli altri da "Tutti i riepiloghi", con la ricerca per periodo.
import { $, $$, esc } from './core.js';
import { DB, UID, save, settingsTouched } from './state.js';
import { titleOf, totalOf } from './util.js';
import { cleanList, NSFW } from './nsfw.js';
import { ICON, softDialog, toast } from './ui.js';
import { GENRES } from './search.js';
import { ACHIEVEMENTS, pointsOf, readerLevel } from './achievements.js';
import { medalOf } from './library.js';
import { profileOf } from './profile.js';

export const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const DAY = 864e5;

/* ---------------- Edizioni e date di uscita ---------------- */
// il primo lunedì del mese (m da 0), a mezzanotte dell'ora locale
export function firstMonday(Y, m) {
  const d = new Date(Y, m, 1);
  return new Date(Y, m, 1 + ((8 - d.getDay()) % 7));
}
export function edition(Y, kind) {
  const year = kind === 'anno';
  return {
    id: `${Y}-${kind}`, Y, kind,
    from: new Date(Y, 0, 1).getTime(),
    to: (year ? new Date(Y + 1, 0, 1) : new Date(Y, 6, 1)).getTime() - 1,
    pub: firstMonday(Y, year ? 11 : 6).getTime(),
    title: year ? `Il tuo ${Y}` : `La tua estate ${Y}`,
    mine: year ? `Il mio ${Y}` : `La mia estate ${Y}`,
    short: year ? String(Y) : `Estate ${Y}`,
    period: year ? `Gennaio – dicembre ${Y}` : `Gennaio – giugno ${Y}`,
    months: year ? 12 : 6,
  };
}

// tutte le edizioni uscite fino a `now`, dalla più recente, solo quelle con qualcosa dentro
export function editions(now = Date.now()) {
  const first = firstActivity();
  if (!first) return [];
  const out = [];
  for (let Y = new Date(now).getFullYear(); Y >= new Date(first).getFullYear(); Y--) {
    for (const kind of ['anno', 'estate']) {
      const e = edition(Y, kind);
      if (e.pub > now || e.to < first) continue;
      if (DB.settings.wrapped?.[e.id] || hasActivity(e, now)) out.push(e);
    }
  }
  return out;
}
// la prossima edizione che uscirà
export function nextEdition(now = Date.now()) {
  const Y = new Date(now).getFullYear();
  return [edition(Y, 'estate'), edition(Y, 'anno'), edition(Y + 1, 'estate')].find(e => e.pub > now);
}

/* ---------------- Storico dei volumi ---------------- */
// eventi: { s, n, t } per ogni volume entrato in libreria (owned) o segnato letto (read)
function events(s, field) {
  const m = s.vt?.[field] || {}, out = [];
  for (const n of s[field] || []) {
    const t = m[n] > 0 ? m[n] : (s.updatedAt || s.addedAt || 0);
    if (t) out.push({ s, n, t });
  }
  return out;
}
function firstActivity() {
  let t = Infinity;
  for (const s of cleanList()) {
    if (s.addedAt) t = Math.min(t, s.addedAt);
    for (const f of ['owned', 'read']) for (const e of events(s, f)) t = Math.min(t, e.t);
  }
  for (const v of Object.values(DB.settings.achievements || {})) t = Math.min(t, v);
  for (const k of Object.keys(DB.settings.wrapped || {})) t = Math.min(t, edition(+k.slice(0, 4), 'anno').from);
  return t < Infinity ? t : 0;
}
function hasActivity(e, now) {
  const end = Math.min(e.to, now), inP = t => t >= e.from && t <= end;
  return cleanList().some(s => inP(s.addedAt) || events(s, 'owned').some(x => inP(x.t)) || events(s, 'read').some(x => inP(x.t)));
}

/* ---------------- Dati di un riepilogo ---------------- */
// Restituisce solo dati semplici (niente oggetti della libreria), così si possono salvare e rileggere così come sono.
const pick = s => ({ id: s.id, title: titleOf(s), thumb: s.thumb || s.cover || null, color: s.color || null });
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };

export function computeWrapped(e, now = Date.now()) {
  const end = Math.min(e.to, now), inP = t => t >= e.from && t <= end;
  const list = cleanList();
  const acq = [], rd = [], fresh = [], score = new Map();
  const gold = [], plat = [];
  for (const s of list) {
    const a = events(s, 'owned').filter(x => inP(x.t)), r = events(s, 'read').filter(x => inP(x.t));
    acq.push(...a); rd.push(...r);
    if (inP(s.addedAt)) fresh.push(s);
    if (a.length || r.length) score.set(s, { a: a.length, r: r.length });
    // serie completate nel periodo: l'ultimo volume che mancava è arrivato (o è stato letto) nel periodo
    const m = medalOf(s);
    if (m) {
      const all = events(s, 'owned'), at = Math.max(0, ...all.map(x => x.t));
      if (inP(at)) gold.push({ ...pick(s), at, n: totalOf(s) });
      if (m === 'pt') { const pt = Math.max(at, ...events(s, 'read').map(x => x.t)); if (inP(pt)) plat.push({ ...pick(s), at: pt, n: totalOf(s) }); }
    }
  }
  const mIdx = t => new Date(t).getMonth();
  const byMonth = arr => { const out = Array(e.months).fill(0); arr.forEach(x => { const i = mIdx(x.t); if (i < e.months) out[i]++; }); return out; };
  const acqM = byMonth(acq), rdM = byMonth(rd);
  const best = arr => (Math.max(...arr) ? arr.indexOf(Math.max(...arr)) : -1);
  // la serie del periodo: più volumi entrati e letti
  const top = [...score].sort((x, y) => (y[1].a + y[1].r) - (x[1].a + x[1].r) || y[1].a - x[1].a).slice(0, 5)
    .map(([s, v]) => ({ ...pick(s), a: v.a, r: v.r }));
  // genere e autore, pesati per volumi entrati e letti nel periodo
  const weigh = key => {
    const m = new Map();
    for (const [s, v] of score) for (const x of s[key] || []) m.set(x, (m.get(x) || 0) + v.a + v.r);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const genres = weigh('genres'), authors = weigh('authors');
  const gName = g => new Map(GENRES).get(g) || g;
  // costanza: giorni con almeno un volume segnato, la serie di giorni di fila più lunga, il giorno più pieno
  const days = new Map();
  for (const x of [...acq, ...rd]) { const k = dayKey(x.t); days.set(k, (days.get(k) || 0) + 1); }
  const sortedDays = [...new Set([...acq, ...rd].map(x => new Date(new Date(x.t).toDateString()).getTime()))].sort((a, b) => a - b);
  let streak = sortedDays.length ? 1 : 0, cur = 1;
  for (let i = 1; i < sortedDays.length; i++) { cur = Math.round((sortedDays[i] - sortedDays[i - 1]) / DAY) === 1 ? cur + 1 : 1; streak = Math.max(streak, cur); }
  const busy = [...[...acq, ...rd].reduce((m, x) => { const d = new Date(new Date(x.t).toDateString()).getTime(); m.set(d, (m.get(d) || 0) + 1); return m; }, new Map())].sort((a, b) => b[1] - a[1])[0] || null;
  // obiettivi del periodo
  const got = DB.settings.achievements || {};
  const achv = ACHIEVEMENTS.filter(x => got[x.id] && inP(got[x.id]));
  const rare = achv.reduce((r, x) => (!r || x.tier > r.tier ? x : r), null);
  const firstVol = acq.length ? acq.reduce((a, b) => (b.t < a.t ? b : a)) : null;
  const lv = readerLevel();
  const d = {
    id: e.id, at: now, who: profileOf().name,
    acq: acq.length, read: rd.length, acqM, rdM, bestAcq: best(acqM), bestRead: best(rdM),
    fresh: fresh.length, freshCovers: fresh.sort((a, b) => (b.owned?.length || 0) - (a.owned?.length || 0)).slice(0, 5).map(pick),
    series: score.size, top,
    genre: genres[0] ? { name: gName(genres[0][0]), n: genres[0][1] } : null, nGenres: genres.length,
    author: authors[0] ? { name: authors[0][0], n: authors[0][1] } : null,
    days: days.size, streak, busy: busy ? { t: busy[0], n: busy[1] } : null,
    gold: gold.sort((a, b) => a.at - b.at).slice(0, 6), nGold: gold.length, nPlat: plat.length,
    achv: achv.length, pts: achv.reduce((n, x) => n + pointsOf(x), 0), rare: rare ? { name: rare.name, tier: rare.tier } : null,
    first: firstVol ? { ...pick(firstVol.s), n: firstVol.n, t: firstVol.t } : null,
    level: { L: lv.L, rank: lv.rank, points: lv.points },
  };
  d.persona = persona(d);
  return d;
}

// il tipo di lettore del periodo (l'ultima scheda prima della card): la prima regola che vale
const PERSONAS = [
  { id: 'divoratore', name: 'Il divoratore', test: d => d.read >= 10 && d.read >= d.acq * 1.2, desc: d => `Hai letto più di quanto sia entrato in libreria: ${d.read} volumi, uno dopo l'altro.` },
  { id: 'completista', name: 'Il completista', test: d => d.nGold >= 3, desc: d => `${d.nGold} serie portate fino all'ultimo volume. Gli scaffali a metà non fanno per te.` },
  { id: 'fedele', name: 'Il fedele', test: d => d.top[0] && d.acq + d.read >= 8 && (d.top[0].a + d.top[0].r) / (d.acq + d.read) >= .4, desc: d => `Una serie su tutte: ${d.top[0].title} ha avuto quasi tutta la tua attenzione.` },
  { id: 'esploratore', name: 'L\'esploratore', test: d => d.nGenres >= 6, desc: d => `${d.nGenres} generi diversi: non ti fermi mai allo stesso scaffale.` },
  { id: 'collezionista', name: 'Il collezionista', test: d => d.acq >= 25, desc: d => `${d.acq} volumi entrati in libreria: lo spazio sugli scaffali comincia a finire.` },
  { id: 'costante', name: 'Il costante', test: d => d.streak >= 4, desc: d => `${d.streak} giorni di fila con un volume nuovo o letto. Un passo alla volta.` },
  { id: 'esordiente', name: 'L\'esordiente', test: () => true, desc: () => 'La biblioteca è appena aperta: il bello deve ancora venire.' },
];
function persona(d) { const p = PERSONAS.find(x => x.test(d)); return { id: p.id, name: p.name, desc: p.desc(d) }; }

// i dati di un'edizione: quella salvata se il periodo è finito, altrimenti calcolata adesso (e salvata se è finito)
export function wrappedData(e, now = Date.now()) {
  const kept = DB.settings.wrapped?.[e.id];
  if (kept?.d) return kept.d;
  const d = computeWrapped(e, now);
  if (now > e.to) {
    DB.settings.wrapped = { ...(DB.settings.wrapped || {}), [e.id]: { at: now, d } };
    settingsTouched(); save();
  }
  return d;
}

/* ---------------- Visti (per "Nuovo"), per dispositivo ---------------- */
const seenKey = () => `cardinal-wrapped-seen:${UID}`;
const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(seenKey()) || '[]')); } catch { return new Set(); } };
export function markSeen(id) { const s = seenSet(); s.add(id); try { localStorage.setItem(seenKey(), JSON.stringify([...s])); } catch {} }

/* ---------------- Nel profilo ---------------- */
const tileHTML = (e, seen, small = false) => {
  const d = DB.settings.wrapped?.[e.id]?.d || computeWrapped(e);
  const covers = (d.top || []).slice(0, 3);
  return `<button type="button" class="wr-tile glass ${small ? 'small' : ''}" data-wr="${e.id}" data-kind="${e.kind}" aria-label="${esc(e.title)}, ${esc(e.period)}">
    <span class="wr-holo" aria-hidden="true"></span>
    <span class="wr-y mono" aria-hidden="true">${e.kind === 'anno' ? e.Y : `${e.Y}`}</span>
    <span class="wr-t"><b>${esc(e.title)}</b><small>${esc(e.period)}</small></span>
    ${covers.length ? `<span class="wr-cv" aria-hidden="true">${covers.map((c, i) => c.thumb ? `<img src="${esc(c.thumb)}" alt="" style="--i:${i}">` : `<i style="--i:${i};--c:${esc(c.color || 'var(--accent)')}"></i>`).join('')}</span>` : ''}
    ${seen.has(e.id) ? '' : '<span class="achv-new wr-new">Nuovo</span>'}
  </button>`;
};
// In cima al profilo (richiesta dell'utente: in primo piano). L'ultimo uscito sta "in evidenza" (grande, con le
// copertine che fluttuano) finché non lo apri e comunque per 30 giorni dall'uscita; gli altri, fino a 3 in tutto,
// in una striscia che scorre di lato, come le storie. Oltre 3, l'archivio con la ricerca per periodo.
const coversOf = e => (DB.settings.wrapped?.[e.id]?.d || computeWrapped(e)).top || [];
const cvHTML = (list, n) => list.slice(0, n).map((c, i) => c.thumb ? `<img src="${esc(c.thumb)}" alt="" style="--i:${i}">` : `<i style="--i:${i};--c:${esc(c.color || 'var(--accent)')}"></i>`).join('');
const storyHTML = (e, seen) => `<button type="button" class="wr-story" data-wr="${e.id}" data-kind="${e.kind}" aria-label="${esc(e.title)}, ${esc(e.period)}${seen.has(e.id) ? '' : ', nuovo'}">
    <span class="wr-holo" aria-hidden="true"></span>
    <span class="wr-y mono" aria-hidden="true">${e.Y}</span>
    <span class="wr-cv" aria-hidden="true">${cvHTML(coversOf(e), 3)}</span>
    <span class="wr-t"><b>${esc(e.kind === 'anno' ? `Il tuo ${e.Y}` : `Estate ${e.Y}`)}</b><small>${esc(e.kind === 'anno' ? 'Tutto l\'anno' : 'Gennaio – giugno')}</small></span>
    ${seen.has(e.id) ? '' : '<span class="achv-new wr-new">Nuovo</span>'}
  </button>`;
export function wrappedHTML(now = Date.now()) {
  const eds = editions(now), seen = seenSet(), next = nextEdition(now);
  const latest = eds[0];
  const hero = latest && (!seen.has(latest.id) || now - latest.pub < 30 * DAY) ? latest : null;
  const rest = eds.filter(e => e !== hero).slice(0, hero ? 2 : 3);
  const more = eds.length > 3;
  return `
    <section class="prof-wr" aria-labelledby="wr-h">
      <div class="sec-head"><h2 class="h-sec" id="wr-h">Riepiloghi</h2>${more ? `<button class="btn ghost wr-all" type="button" id="wr-all">Tutti i riepiloghi (${eds.length})</button>` : ''}</div>
      ${hero ? `<button type="button" class="wr-hero glass" data-wr="${hero.id}" data-kind="${hero.kind}" aria-label="${esc(hero.title)}, ${esc(hero.period)}: apri">
        <span class="wr-hero-bg" aria-hidden="true"></span><span class="wr-holo" aria-hidden="true"></span>
        <span class="wr-hero-y mono" aria-hidden="true">${hero.Y}</span>
        <span class="wr-hero-t"><small>${seen.has(hero.id) ? 'Il tuo ultimo riepilogo' : 'È pronto'}</small><b>${esc(hero.title)}</b><span>I tuoi scaffali raccontati in poche schede, da sfogliare e condividere.</span><span class="btn primary">Apri</span></span>
        <span class="wr-hero-cv" aria-hidden="true">${cvHTML(coversOf(hero), 3)}</span>
      </button>` : ''}
      ${rest.length || !hero ? `<div class="wr-strip">
        ${rest.map(e => storyHTML(e, seen)).join('')}
        ${next && !hero && rest.length < 3 ? `<div class="wr-story wr-next" aria-label="Prossimo riepilogo: ${esc(next.title)}"><span class="wr-y mono" aria-hidden="true">${next.Y}</span><span class="wr-t"><b>${esc(next.kind === 'anno' ? `Il tuo ${next.Y}` : `Estate ${next.Y}`)}</b><small>In arrivo</small></span></div>` : ''}
      </div>` : ''}
    </section>`;
}
export function bindWrapped(root) {
  if (!root) return;
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-wr]');
    if (t && root.contains(t)) { openEdition(t.dataset.wr, t); return; }
    if (e.target.closest('#wr-all')) openArchive(e.target.closest('#wr-all'));
  });
  const strip = $('.wr-strip', root);
  if (strip) import('./search.js').then(m => m.arrowScroller(strip));
}
export function openEdition(id, from) {
  const [Y, kind] = id.split('-');
  const e = edition(+Y, kind);
  markSeen(id);
  from?.querySelector?.('.wr-new')?.remove();
  import('./year.js').then(m => m.openYear(e, wrappedData(e), from));
}

/* ---------------- Tutti i riepiloghi: ricerca per periodo ---------------- */
export function openArchive(from) {
  const eds = editions();
  if (!eds.length) return;
  const years = [...new Set(eds.map(e => e.Y))].sort((a, b) => a - b);
  const opt = (sel) => years.map(y => `<option value="${y}" ${y === sel ? 'selected' : ''}>${y}</option>`).join('');
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg wr-dlg';
  dlg.setAttribute('aria-labelledby', 'wa-h');
  dlg.innerHTML = `
    <div class="dl-in glass">
    <div class="dl-head"><h2 id="wa-h">Tutti i riepiloghi</h2><button class="btn ghost dl-x" type="button" aria-label="Chiudi">${ICON.close}</button></div>
    <p class="dl-t">Scegli il periodo: compaiono tutti i riepiloghi usciti in quegli anni.</p>
    <form class="wa-form" id="wa-form">
      <label>Dal <select id="wa-from" class="field">${opt(years[0])}</select></label>
      <label>al <select id="wa-to" class="field">${opt(years[years.length - 1])}</select></label>
      <div class="seg" role="group" aria-label="Quali riepiloghi">
        <button type="button" aria-pressed="true" data-k="">Tutti</button>
        <button type="button" aria-pressed="false" data-k="anno">Anno</button>
        <button type="button" aria-pressed="false" data-k="estate">Estate</button>
      </div>
    </form>
    <p class="sub wa-count" id="wa-count" aria-live="polite"></p>
    <div class="wa-list" id="wa-list"></div>
    </div>`;
  document.body.append(dlg);
  let kind = '';
  const draw = () => {
    let a = +$('#wa-from', dlg).value, b = +$('#wa-to', dlg).value;
    if (a > b) [a, b] = [b, a];
    const res = eds.filter(e => e.Y >= a && e.Y <= b && (!kind || e.kind === kind));
    const seen = seenSet();
    $('#wa-count', dlg).textContent = res.length ? `${res.length} ${res.length === 1 ? 'riepilogo' : 'riepiloghi'}` : 'Nessun riepilogo in questo periodo.';
    $('#wa-list', dlg).innerHTML = res.map(e => tileHTML(e, seen, true)).join('');
  };
  $('#wa-from', dlg).addEventListener('change', draw);
  $('#wa-to', dlg).addEventListener('change', draw);
  $$('.seg [data-k]', dlg).forEach(b => b.addEventListener('click', () => {
    kind = b.dataset.k;
    $$('.seg [data-k]', dlg).forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));
  $('#wa-form', dlg).addEventListener('submit', e => e.preventDefault());
  $('#wa-list', dlg).addEventListener('click', e => { const t = e.target.closest('[data-wr]'); if (t) openEdition(t.dataset.wr, t); });
  $('.dl-x', dlg).addEventListener('click', () => dlg.close());
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus({ preventScroll: true }); });
  draw();
  softDialog(dlg).showModal();
}

/* ---------------- Avviso quando ne esce uno nuovo ---------------- */
// Una volta per edizione e per dispositivo, nei 30 giorni dopo l'uscita: "È pronto Il tuo 2026" con "Apri".
export function announceWrapped(now = Date.now()) {
  if (NSFW || !UID) return;
  const eds = editions(now);
  // i riepiloghi con il periodo finito si fermano adesso, anche senza aprirli
  for (const x of eds) if (now > x.to && !DB.settings.wrapped?.[x.id]) wrappedData(x, now);
  const e = eds[0];
  if (!e || now - e.pub > 30 * DAY) return;
  const key = `cardinal-wrapped-told:${UID}`;
  try { if (localStorage.getItem(key) === e.id) return; localStorage.setItem(key, e.id); } catch { return; }
  if (seenSet().has(e.id)) return;
  toast(`È pronto «${e.title}»`, { label: 'Apri', run: () => openEdition(e.id) });
}
