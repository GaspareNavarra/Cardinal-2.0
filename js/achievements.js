// Cardinal: obiettivi del profilo.
import { $, $$, esc, MOTION } from './core.js';
import { DB, UID, settingsTouched } from './state.js';
import { titleOf, totalOf, volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { ICON, softDialog, special } from './ui.js';
import { medalOf } from './library.js';
import { GENRES } from './search.js';

/* ============================================================
   OBIETTIVI
   Richiesta dell'utente: molti di più, divertenti da sbloccare man mano e da finire nel lungo periodo, non subito.
   Sono percorsi (TRACKS) a livelli che salgono: ogni livello è un obiettivo con il suo id (quelli vecchi hanno
   tenuto l'id, così chi li aveva sbloccati li tiene). Ogni livello vale punti secondo la rarità (tier 1-5) e i punti
   fanno salire il livello del lettore, fino a Cardinal. Alcuni sono segreti: nome e traguardo si scoprono sbloccandoli.
   Sbloccati in DB.settings.achievements = { id: ms }: restano sbloccati anche togliendo volumi.
   Solo libreria normale (cleanList), mai +18.
   ============================================================ */
const CATS = [['coll', 'Collezione'], ['read', 'Lettura'], ['comp', 'Completare'], ['long', 'Serie lunghe'], ['expl', 'Esplorare'], ['time', 'Costanza'], ['app', 'Cardinal'], ['secret', 'Segreti']];
const POINTS = [0, 10, 25, 50, 100, 200];
const TIER = ['', 'Comune', 'Non comune', 'Raro', 'Epico', 'Leggendario'];
const u = (one, many) => n => `${n} ${n === 1 ? one : many}`;
const vols = n => `${n} ${volWord(n)}`, serie = u('serie', 'serie');

/** @type {(...a: any[]) => any} */
const T = (id, cat, name, key, unit, levels, more = {}) => ({
  id, cat, name, key, unit, ...more,
  levels: levels.map(([lid, goal, tier, lname, desc, lkey]) => ({ id: lid, goal, tier, name: lname, desc, key: lkey || key, track: id })),
});
export const TRACKS = [
  T('vols', 'coll', 'Volumi in libreria', 'vols', vols, [
    ['vol1', 1, 1, 'Primo volume', 'Segna il primo volume della tua libreria.'],
    ['vol10', 10, 1, 'Scaffale avviato', '10 volumi in libreria.'],
    ['vol25', 25, 1, 'Mensola piena', '25 volumi in libreria.'],
    ['vol50', 50, 2, 'Archivista', '50 volumi in libreria.'],
    ['vol100', 100, 2, 'Bibliotecario', '100 volumi in libreria.'],
    ['vol250', 250, 3, 'Sala di lettura', '250 volumi in libreria.'],
    ['vol500', 500, 3, 'Ala della biblioteca', '500 volumi in libreria.'],
    ['vol750', 750, 4, 'Torre dei volumi', '750 volumi in libreria.'],
    ['vol1000', 1000, 4, 'Grande Biblioteca', '1000 volumi in libreria.'],
    ['vol1500', 1500, 5, 'Archivio infinito', '1500 volumi in libreria.'],
    ['vol2000', 2000, 5, 'Cardinal', '2000 volumi: la biblioteca è tua.'],
  ]),
  T('series', 'coll', 'Serie diverse', 'series', serie, [
    ['ser3', 3, 1, 'Tre mondi', 'Volumi di 3 serie diverse.'],
    ['ser10', 10, 1, 'Multiverso', 'Volumi di 10 serie diverse.'],
    ['ser25', 25, 2, 'Enciclopedia', 'Volumi di 25 serie diverse.'],
    ['ser50', 50, 3, 'Atlante', 'Volumi di 50 serie diverse.'],
    ['ser100', 100, 4, 'Cento mondi', 'Volumi di 100 serie diverse.'],
    ['ser200', 200, 5, 'Universo', 'Volumi di 200 serie diverse.'],
  ]),
  T('read', 'read', 'Volumi letti', 'read', vols, [
    ['read1', 1, 1, 'Prima lettura', 'Segna il primo volume letto.'],
    ['read25', 25, 1, 'Lettore assiduo', '25 volumi letti.'],
    ['read100', 100, 2, 'Divoratore', '100 volumi letti.'],
    ['read250', 250, 3, 'Instancabile', '250 volumi letti.'],
    ['read500', 500, 3, 'Mezzo migliaio', '500 volumi letti.'],
    ['read1000', 1000, 4, 'Mille storie', '1000 volumi letti.'],
    ['read2000', 2000, 5, 'Leggenda della lettura', '2000 volumi letti.'],
  ]),
  T('pct', 'read', 'In pari con le letture', 'pct', n => `${n}% letto`, [
    ['pct50', 50, 2, 'A metà strada', 'Con almeno 100 volumi, ne hai letti la metà.'],
    ['pct75', 75, 3, 'Quasi in pari', 'Con almeno 100 volumi, ne hai letti tre su quattro.'],
    ['pct90', 90, 4, 'In pari', 'Con almeno 100 volumi, ne hai letti 9 su 10.'],
    ['clear', 100, 5, 'Niente arretrati', 'Con almeno 200 volumi, li hai letti tutti.', 'clearPct'],
  ], { note: 'Contano i volumi che hai: servono almeno 100 volumi (200 per l\'ultimo livello).' }),
  T('gold', 'comp', 'Serie d\'oro', 'complete', serie, [
    ['comp1', 1, 1, 'Primo oro', 'Tutti i volumi pubblicati di una serie.'],
    ['comp5', 5, 2, 'Completista', '5 serie complete.'],
    ['comp10', 10, 3, 'Dieci ori', '10 serie complete.'],
    ['comp25', 25, 3, 'Collezione d\'oro', '25 serie complete.'],
    ['comp50', 50, 4, 'Forziere', '50 serie complete.'],
    ['comp100', 100, 5, 'Tesoro di Cardinal', '100 serie complete.'],
  ]),
  T('plat', 'comp', 'Serie di platino', 'plat', serie, [
    ['plat1', 1, 2, 'Primo platino', 'Una serie completa e letta dal primo all\'ultimo volume.'],
    ['plat3', 3, 2, 'Tris di platino', '3 serie di platino.'],
    ['plat10', 10, 3, 'Dieci platini', '10 serie di platino.'],
    ['plat25', 25, 4, 'Vetrina di platino', '25 serie di platino.'],
    ['plat50', 50, 5, 'Platino puro', '50 serie di platino.'],
  ]),
  T('oneshot', 'comp', 'Storie in un volume', 'oneshot', u('storia', 'storie'), [
    ['one1', 1, 1, 'Storia breve', 'Un volume unico (one-shot) in libreria.'],
    ['one5', 5, 2, 'Racconti', '5 volumi unici.'],
    ['one15', 15, 3, 'Antologia', '15 volumi unici.'],
  ]),
  T('run', 'long', 'Senza buchi', 'run', vols, [
    ['run10', 10, 1, 'Senza buchi', 'Dal volume 1 al 10 di una serie, senza saltarne uno.'],
    ['run25', 25, 2, 'Di fila', 'Dal volume 1 al 25 di una serie, senza buchi.'],
    ['run50', 50, 3, 'Mezzo centinaio di fila', 'Dal volume 1 al 50 di una serie, senza buchi.'],
    ['run100', 100, 5, 'Cento senza salti', 'Dal volume 1 al 100 di una serie, senza buchi.'],
  ]),
  T('longest', 'long', 'Una serie lunga', 'longest', vols, [
    ['long50', 50, 3, 'Lunga corsa', '50 volumi della stessa serie.'],
    ['long100', 100, 5, 'Centenario', '100 volumi della stessa serie.'],
  ]),
  T('goldLong', 'long', 'Ori lunghi', 'goldLong', vols, [
    ['gold20', 20, 2, 'Saga completa', 'Una serie d\'oro di almeno 20 volumi.'],
    ['gold40', 40, 4, 'Epopea', 'Una serie d\'oro di almeno 40 volumi.'],
    ['gold70', 70, 5, 'Leggenda completa', 'Una serie d\'oro di almeno 70 volumi.'],
  ]),
  T('platLong', 'long', 'Platini lunghi', 'platLong', vols, [
    ['platl20', 20, 3, 'Maratona', 'Una serie di platino di almeno 20 volumi.'],
    ['platl40', 40, 5, 'Ultramaratona', 'Una serie di platino di almeno 40 volumi.'],
  ]),
  T('genres', 'expl', 'Generi', 'genres', u('genere', 'generi'), [
    ['gen5', 5, 1, 'Curioso', 'Serie di 5 generi diversi.'],
    ['gen10', 10, 2, 'Esploratore', 'Serie di 10 generi diversi.'],
    ['gen15', 15, 4, 'Onnivoro', 'Serie di 15 generi diversi.'],
  ]),
  T('authors', 'expl', 'Autori', 'authors', u('autore', 'autori'), [
    ['aut10', 10, 1, 'Dieci firme', 'Serie di 10 autori diversi.'],
    ['aut25', 25, 2, 'Venticinque firme', 'Serie di 25 autori diversi.'],
    ['aut50', 50, 3, 'Cinquanta firme', 'Serie di 50 autori diversi.'],
    ['aut100', 100, 4, 'Cento firme', 'Serie di 100 autori diversi.'],
  ]),
  T('fan', 'expl', 'Fan di un autore', 'fan', serie, [
    ['fan3', 3, 2, 'Fan', '3 serie dello stesso autore.'],
    ['fan5', 5, 3, 'Devoto', '5 serie dello stesso autore.'],
  ]),
  T('firsts', 'expl', 'Primi volumi', 'firsts', serie, [
    ['first10', 10, 1, 'Tanti inizi', 'Il volume 1 di 10 serie.'],
    ['first25', 25, 2, 'Venticinque inizi', 'Il volume 1 di 25 serie.'],
    ['first50', 50, 3, 'Cinquanta inizi', 'Il volume 1 di 50 serie.'],
  ]),
  T('days', 'time', 'Da quanto collezioni', 'days', u('giorno', 'giorni'), [
    ['days30', 30, 1, 'Un mese insieme', '30 giorni dalla prima serie aggiunta.'],
    ['days100', 100, 2, 'Cento giorni', '100 giorni dalla prima serie aggiunta.'],
    ['days365', 365, 3, 'Un anno di scaffali', 'Un anno dalla prima serie aggiunta.'],
    ['days730', 730, 4, 'Due anni', 'Due anni dalla prima serie aggiunta.'],
    ['days1095', 1095, 5, 'Tre anni', 'Tre anni dalla prima serie aggiunta.'],
  ], { note: 'Si conta dalla prima serie che hai in libreria: basta continuare a usare Cardinal.' }),
  T('months', 'time', 'Mesi con serie nuove', 'months', u('mese', 'mesi'), [
    ['mon3', 3, 1, 'Abitudine', 'Serie nuove in 3 mesi diversi.'],
    ['mon6', 6, 2, 'Sei mesi di scoperte', 'Serie nuove in 6 mesi diversi.'],
    ['mon12', 12, 3, 'Un anno di scoperte', 'Serie nuove in 12 mesi diversi.'],
    ['mon24', 24, 4, 'Due anni di scoperte', 'Serie nuove in 24 mesi diversi.'],
    ['mon36', 36, 5, 'Scopritore di lungo corso', 'Serie nuove in 36 mesi diversi.'],
  ], { note: 'Conta il mese in cui ogni serie è entrata in libreria.' }),
  T('lists', 'app', 'Liste', 'lists', u('lista', 'liste'), [
    ['list1', 1, 1, 'Prima lista', 'Crea una lista con nome.'],
    ['list5', 5, 2, 'Organizzato', '5 liste con nome.'],
  ], { go: ['#/liste', 'Vai alle liste'] }),
  T('shared', 'app', 'Link pubblici', 'shared', u('link', 'link'), [
    ['share1', 1, 1, 'In vetrina', 'Crea un link pubblico della libreria, di una lista o dei volumi mancanti.'],
  ], { go: ['#/liste', 'Vai alle liste'] }),
  T('profile', 'app', 'Il tuo profilo', 'profile', n => `${n} su 3`, [
    ['prof3', 3, 1, 'Biglietto da visita', 'Profilo con immagine, descrizione e uno sfondo diverso da Vetro.'],
  ], { go: ['#/profilo/modifica', 'Modifica profilo'] }),
  T('v42', 'secret', 'Un numero famoso', 'v42', n => (n ? 'trovato' : 'non ancora'), [
    ['s42', 1, 2, 'La risposta', 'Hai il volume 42 di una serie.'],
  ], { secret: 'Un numero famoso, in una serie lunga.' }),
  T('omnia', 'secret', 'Un autore', 'omnia', serie, [
    ['omnia3', 3, 4, 'Opera omnia', '3 serie d\'oro dello stesso autore.'],
  ], { secret: 'Un autore, tre ori.' }),
  T('balance', 'secret', 'Alla pari', 'balance', n => (n ? 'trovato' : 'non ancora'), [
    ['bal1', 1, 2, 'Equilibrio', 'Almeno 50 volumi: letti e da leggere esattamente alla pari.'],
  ], { secret: 'Letti e da leggere, alla pari.' }),
];
export const ACHIEVEMENTS = TRACKS.flatMap(t => t.levels);
const TOTAL = ACHIEVEMENTS.reduce((a, x) => a + POINTS[x.tier], 0);

/* Livello del lettore: 30 livelli, l'ultimo solo con tutti i punti; i primi arrivano presto, gli ultimi molto piano. */
const CAP = 30;
const need = L => (L <= 1 ? 0 : Math.round((TOTAL * ((L - 1) / (CAP - 1)) ** 1.8) / 5) * 5);
/** @type {[number, string][]} */
const RANKS = [[1, 'Lettore curioso'], [5, 'Collezionista'], [10, 'Archivista'], [15, 'Bibliotecario'], [20, 'Custode della biblioteca'], [25, 'Amministratore'], [30, 'Cardinal']];
export function levelOf(points) {
  let L = 1; while (L < CAP && points >= need(L + 1)) L++;
  return { L, rank: RANKS.filter(r => r[0] <= L).at(-1)[1], from: need(L), to: L < CAP ? need(L + 1) : null, points };
}

/* ---------------- I numeri della libreria ---------------- */
export function libStats() {
  const st = { vols: 0, series: 0, read: 0, readOwned: 0, complete: 0, plat: 0, run: 0, longest: 0, goldLong: 0, platLong: 0, oneshot: 0, firsts: 0, genres: 0, authors: 0, fan: 0, omnia: 0, days: 0, months: 0, lists: 0, shared: 0, profile: 0, pct: 0, clearPct: 0, v42: 0, balance: 0 };
  const genres = new Set(), auth = new Map(), authGold = new Map(), months = new Set();
  let first = Infinity;
  for (const s of cleanList()) {
    const rd = new Set(s.read || []);
    st.read += rd.size;
    const m = medalOf(s);
    if (m === 'pt') st.plat++;
    const o = s.owned || []; if (!o.length) continue;
    const set = new Set(o); let r = 0; while (set.has(r + 1)) r++;
    st.series++; st.vols += o.length; st.longest = Math.max(st.longest, o.length); st.run = Math.max(st.run, r);
    st.readOwned += o.filter(n => rd.has(n)).length;
    if (set.has(1)) st.firsts++;
    if (set.has(42)) st.v42 = 1;
    for (const g of s.genres || []) genres.add(g);
    for (const a of s.authors || []) auth.set(a, (auth.get(a) || 0) + 1);
    if (m) {
      const t = totalOf(s);
      st.complete++; st.goldLong = Math.max(st.goldLong, t);
      if (t === 1) st.oneshot++;
      if (m === 'pt') st.platLong = Math.max(st.platLong, t);
      for (const a of s.authors || []) authGold.set(a, (authGold.get(a) || 0) + 1);
    }
    if (s.addedAt) { first = Math.min(first, s.addedAt); const d = new Date(s.addedAt); months.add(d.getFullYear() * 12 + d.getMonth()); }
  }
  st.genres = genres.size; st.authors = auth.size; st.months = months.size;
  st.fan = Math.max(0, ...auth.values()); st.omnia = Math.max(0, ...authGold.values());
  st.days = first < Infinity ? Math.max(0, Math.floor((Date.now() - first) / 864e5)) : 0;
  const pct = st.vols ? Math.floor(st.readOwned / st.vols * 100) : 0;
  st.pct = st.vols >= 100 ? pct : 0;
  st.clearPct = st.vols >= 200 ? pct : 0;
  st.balance = st.vols >= 50 && st.readOwned * 2 === st.vols ? 1 : 0;
  st.lists = Object.values(DB.lists || {}).filter(l => l && l.kind !== 'buy').length;
  st.shared = Object.keys(DB.shares || {}).length;
  const p = DB.settings.profile || {};
  st.profile = (p.avatar ? 1 : 0) + (p.bio ? 1 : 0) + (p.banner && p.banner !== 'vetro' ? 1 : 0);
  return st;
}

export function checkAchievements() {
  if (!UID) return [];
  const st = libStats(), got = DB.settings.achievements || {};
  const fresh = ACHIEVEMENTS.filter(x => !got[x.id] && st[x.key] >= x.goal);
  if (fresh.length) {
    const now = Date.now();
    DB.settings.achievements = { ...got, ...Object.fromEntries(fresh.map(x => [x.id, now])) };
    settingsTouched();
  }
  return fresh;
}

// emblema a rombo: il numero del traguardo dentro, la rarità nel bordo (t1-t5)
const short = n => (n >= 1000 ? `${n / 1000}k` : String(n));
export const badgeHTML = (x, hidden = false) => `<span class="badge t${x.tier}" aria-hidden="true"><i>${hidden ? '?' : short(x.goal)}</i></span>`;
export function announce(list) {
  const x = list.reduce((a, b) => (b.tier > a.tier ? b : a));
  const pts = list.reduce((a, b) => a + POINTS[b.tier], 0);
  special(`<span class="achv on">${badgeHTML(x)}</span><span><small>${list.length > 1 ? `${list.length} obiettivi sbloccati` : 'Obiettivo sbloccato'}, +${pts} punti</small><b>${esc(x.name)}</b></span>`);
}

/* ---------------- Sezione Obiettivi del profilo ---------------- */
const fmtDate = ts => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const fmtN = n => n.toLocaleString('it-IT');
// stato di un percorso: livelli presi, il prossimo, quanto manca
function trackState(t, st, got) {
  const done = t.levels.filter(l => got[l.id]);
  const next = t.levels.find(l => !got[l.id]) || null;
  const top = done.at(-1) || null;
  const v = next ? st[next.key] : st[t.key];
  const prev = next ? (t.levels[t.levels.indexOf(next) - 1]?.goal ?? 0) : 0;
  const frac = next ? Math.max(0, Math.min(1, v / next.goal)) : 1;
  return { done, next, top, v, prev, frac, hidden: !!t.secret && !done.length };
}
const seenKey = () => `cardinal-achv-seen:${UID}`;

export function achvHTML() {
  const st = libStats(), got = DB.settings.achievements || {};
  const pts = ACHIEVEMENTS.reduce((a, x) => a + (got[x.id] ? POINTS[x.tier] : 0), 0);
  const lv = levelOf(pts), unlocked = ACHIEVEMENTS.filter(x => got[x.id]).length;
  const seen = Number(localStorage.getItem(seenKey())) || 0;
  const states = new Map(TRACKS.map(t => [t.id, trackState(t, st, got)]));
  const card = t => {
    const s = states.get(t.id), shown = s.top || s.next || t.levels[0];
    const fresh = s.done.some(l => got[l.id] > seen) && seen > 0;
    const pips = t.levels.length > 1 ? `<span class="achv-pips" aria-hidden="true">${t.levels.map(l => `<i class="t${l.tier} ${got[l.id] ? 'on' : ''}"></i>`).join('')}</span>` : '';
    const lvl = t.levels.length > 1 ? `${s.done.length} di ${t.levels.length}` : (s.done.length ? 'Sbloccato' : 'Da sbloccare');
    const name = s.hidden ? 'Obiettivo segreto' : (s.top || s.next).name;
    const sub = s.hidden ? t.secret : !s.next ? (t.levels.length > 1 ? 'Percorso completato' : s.top.desc) : s.top ? `Prossimo: ${s.next.name}` : s.next.desc;
    const prog = s.next && !s.hidden ? `<span class="prog" aria-hidden="true"><i style="--f:${s.frac.toFixed(3)}"></i></span><small class="mono">${fmtN(Math.min(s.v, s.next.goal))}/${fmtN(s.next.goal)}</small>` : '';
    return `<li class="achv-li" data-cat="${t.cat}" data-state="${!s.next ? 'done' : s.done.length ? 'part' : 'none'}">
      <button type="button" class="achv ${s.done.length ? 'on' : ''} ${!s.next ? 'full' : ''} ${s.hidden ? 'secret' : ''}" data-track="${t.id}"
        aria-label="${esc(s.hidden ? 'Obiettivo segreto' : t.name)}: ${lvl}${fresh ? ', nuovo' : ''}. Vedi i dettagli">
        ${badgeHTML(s.top || shown, s.hidden)}
        <span class="achv-t">
          <small class="achv-tr">${s.hidden ? 'Segreto' : esc(t.name)}<span class="mono">${lvl}</span></small>
          <b>${esc(name)}</b>
          <span class="achv-sub">${esc(sub)}</span>
          ${pips}
          ${prog}
        </span>
        ${fresh ? '<span class="achv-new">Nuovo</span>' : ''}
      </button></li>`;
  };
  const filters = [['all', 'Tutti'], ['todo', 'Da fare'], ['done', 'Sbloccati']];
  return `
    <section class="prof-achv" aria-labelledby="achv-h">
      <div class="sec-head"><h2 class="h-sec" id="achv-h">Obiettivi</h2><p class="sub">${unlocked} di ${ACHIEVEMENTS.length} sbloccati. Tocca un percorso per vedere i livelli e come andare avanti.</p></div>
      <div class="achv-top">
        <div class="achv-level glass">
          <ul class="lv-tiers" aria-label="Obiettivi presi per rarità">${[1, 2, 3, 4, 5].map(k => {
            const all = ACHIEVEMENTS.filter(x => x.tier === k), n = all.filter(x => got[x.id]).length;
            return `<li class="${n ? 'on' : ''}">${badgeHTML({ tier: k, goal: POINTS[k] })}<span><small>${TIER[k]}</small><b class="mono">${n}/${all.length}</b></span></li>`;
          }).join('')}</ul>
        </div>
      </div>
      <div class="seg achv-filter" role="group" aria-label="Mostra">${filters.map(([k, n], i) => `<button type="button" data-f="${k}" aria-pressed="${i === 0}">${n}</button>`).join('')}</div>
      <div class="achv-cats">${CATS.map(([c, n]) => {
        const ts = TRACKS.filter(t => t.cat === c);
        const d = ts.reduce((a, t) => a + states.get(t.id).done.length, 0), all = ts.reduce((a, t) => a + t.levels.length, 0);
        return `<div class="achv-cat" data-cat="${c}"><h3 class="h-sub">${n} <span class="mono">${d}/${all}</span></h3><ul class="achv-grid">${ts.map(card).join('')}</ul></div>`;
      }).join('')}</div>
      <p class="achv-none st-note" hidden>Niente da mostrare qui.</p>
    </section>`;
}

/* Pannello di un percorso: tutti i livelli (data di sblocco o quanto manca) e, dove si può, le serie su cui
   lavorare per il prossimo, con il link alla scheda. */
function hintsFor(t, next) {
  const list = cleanList().filter(s => s.owned?.length);
  const row = (s, info) => `<li><a href="#/manga/${s.id}">${esc(titleOf(s))}</a><span>${info}</span></li>`;
  const toRead = s => s.owned.filter(n => !(s.read || []).includes(n)).length;
  const missing = s => { const t = totalOf(s); if (!t) return null; const h = new Set(s.owned); const m = []; for (let i = 1; i <= t; i++) if (!h.has(i)) m.push(i); return m; };
  const k = t.id, goal = next?.goal || 0;
  let title = '', rows = [];
  if (k === 'read' || k === 'pct') {
    title = 'Da leggere'; rows = list.map(s => [s, toRead(s)]).filter(x => x[1]).sort((a, b) => b[1] - a[1]).map(([s, n]) => row(s, `${vols(n)} da leggere`));
  } else if (k === 'gold' || k === 'goldLong' || k === 'oneshot') {
    title = 'Le più vicine all\'oro';
    rows = list.filter(s => !medalOf(s)).map(s => [s, missing(s)]).filter(([s, m]) => m && (k !== 'goldLong' || totalOf(s) >= goal) && (k !== 'oneshot' || totalOf(s) === 1))
      .sort((a, b) => a[1].length - b[1].length).map(([s, m]) => row(s, m.length === 1 ? `manca il <b class="mono">${m[0]}</b>` : `mancano ${m.length} volumi`));
  } else if (k === 'plat' || k === 'platLong') {
    title = 'Ori da leggere fino in fondo';
    rows = list.filter(s => medalOf(s) === 'au' && (k !== 'platLong' || totalOf(s) >= goal)).map(s => [s, toRead(s)]).sort((a, b) => a[1] - b[1]).map(([s, n]) => row(s, `${vols(n)} da leggere`));
  } else if (k === 'run') {
    title = 'Le file più lunghe';
    rows = list.map(s => { const h = new Set(s.owned); let r = 0; while (h.has(r + 1)) r++; return [s, r]; }).filter(x => x[1]).sort((a, b) => b[1] - a[1])
      .map(([s, r]) => row(s, `dal 1 al ${r}, manca il <b class="mono">${r + 1}</b>`));
  } else if (k === 'longest' || k === 'vols') {
    title = k === 'vols' ? 'Dove crescere' : 'Le serie più lunghe che hai';
    rows = k === 'vols'
      ? list.map(s => [s, missing(s)]).filter(([, m]) => m?.length).sort((a, b) => b[1].length - a[1].length).map(([s, m]) => row(s, `mancano ${m.length} volumi`))
      : [...list].sort((a, b) => b.owned.length - a.owned.length).map(s => row(s, vols(s.owned.length)));
  } else if (k === 'genres') {
    const have = new Set(list.flatMap(s => s.genres || []));
    const miss = GENRES.filter(([g]) => !have.has(g)).map(([, it]) => it);
    if (miss.length) return `<h3 class="h-sub">Generi che non hai ancora</h3><p class="achv-gen">${miss.map(g => `<span class="chip">${esc(g)}</span>`).join('')}</p>`;
  } else if (k === 'fan' || k === 'authors') {
    title = 'I tuoi autori';
    const m = new Map(); list.forEach(s => (s.authors || []).forEach(a => m.set(a, (m.get(a) || 0) + 1)));
    rows = [...m].sort((a, b) => b[1] - a[1]).map(([a, n]) => `<li><span class="achv-au">${esc(a)}</span><span>${serie(n)}</span></li>`);
  }
  if (t.go) return `<p class="row"><a class="btn" href="${t.go[0]}">${t.go[1]}</a></p>`;
  if (!rows.length) return '';
  return `<h3 class="h-sub">${title}</h3><ul class="st-near st-dlist">${rows.slice(0, 6).join('')}</ul>`;
}

function openTrack(id, from) {
  const t = TRACKS.find(x => x.id === id); if (!t) return;
  const st = libStats(), got = DB.settings.achievements || {}, s = trackState(t, st, got);
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg achv-dlg';
  dlg.setAttribute('aria-labelledby', 'ad-h');
  const lvl = l => {
    const on = got[l.id], hide = !!t.secret && !on, v = Math.min(st[l.key], l.goal);
    return `<li class="achv-row ${on ? 'on' : ''} ${l === s.next ? 'cur' : ''}">
      ${badgeHTML(l, hide)}
      <span class="achv-t"><b>${hide ? '???' : esc(l.name)}</b><small>${hide ? esc(t.secret) : esc(l.desc)}</small>
        ${on ? `<small class="ok">Sbloccato il ${fmtDate(on)}</small>` : !hide ? `<span class="prog" aria-hidden="true"><i style="--f:${(v / l.goal).toFixed(3)}"></i></span><small class="mono">${fmtN(v)}/${fmtN(l.goal)}</small>` : ''}
      </span>
      <span class="achv-pts mono">+${POINTS[l.tier]}<small>${TIER[l.tier]}</small></span>
    </li>`;
  };
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="ad-h">${s.hidden ? 'Obiettivo segreto' : esc(t.name)}</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      ${s.hidden ? `<p class="dl-t">Si scopre sbloccandolo. Un indizio: ${esc(t.secret)}</p>`
        : `<p class="dl-t">Adesso: <b>${esc(t.unit(st[t.key]))}</b>. ${t.levels.length > 1 ? `Livelli presi: ${s.done.length} di ${t.levels.length}.` : ''}${t.note ? ` ${esc(t.note)}` : ''}</p>`}
      <ol class="achv-ladder">${t.levels.map(lvl).join('')}</ol>
      ${s.next && !s.hidden ? hintsFor(t, s.next) : ''}
      ${s.top ? `<div class="row sh-acts"><button class="btn" type="button" id="ad-share">${ICON.share}Condividi «${esc(s.top.name)}»</button></div>` : ''}
    </form>`;
  document.body.append(dlg);
  dlg.addEventListener('click', e => { if (e.target.closest('a')) dlg.close(); });
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus({ preventScroll: true }); });
  $('#ad-share', dlg)?.addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true;
    const x = s.top, lv = readerLevel(), { profileOf } = await import('./profile.js');
    const { achievementCard, shareCanvas } = await import('./card.js');
    const cv = await achievementCard({ name: x.name, desc: x.desc, tier: x.tier, tierName: TIER[x.tier], goal: x.goal, track: t.secret ? 'Segreto' : t.name,
      date: got[x.id] ? `Sbloccato il ${fmtDate(got[x.id])}` : '', level: lv.L, rank: lv.rank, who: profileOf().name });
    await shareCanvas(cv, `cardinal-${x.id}.png`, `Ho sbloccato «${x.name}» su Cardinal`);
    b.disabled = false;
  });
  softDialog(dlg).showModal();
  // il livello su cui lavorare, già in vista
  dlg.querySelector('.achv-row.cur')?.scrollIntoView({ block: 'nearest' });
}

/* ---------------- In cima al profilo ----------------
   Richiesta dell'utente: livello e obiettivi a portata di mano, mescolati con i dati del profilo. */
const ptsOf = got => ACHIEVEMENTS.reduce((a, x) => a + (got[x.id] ? POINTS[x.tier] : 0), 0);
// il livello dentro la scheda del profilo (in modifica è uguale, ma non si tocca)
export function levelLineHTML(editing = false) {
  const got = DB.settings.achievements || {}, pts = ptsOf(got), lv = levelOf(pts);
  const unlocked = ACHIEVEMENTS.filter(x => got[x.id]).length;
  const f = lv.to ? ((pts - lv.from) / (lv.to - lv.from)).toFixed(3) : 1;
  const inner = `<small>Livello ${lv.L} di ${CAP}, ${unlocked} di ${ACHIEVEMENTS.length} obiettivi</small><b>${lv.rank}</b>
    <span class="prog big" aria-hidden="true"><i style="--f:${f}"></i></span>
    <small class="mono">${lv.to ? `${fmtN(pts)} punti, ${fmtN(lv.to - pts)} al livello ${lv.L + 1}` : `${fmtN(pts)} punti: livello massimo`}</small>`;
  return `<div class="lv-main prof-lv"><span class="lv-num mono" aria-hidden="true">${lv.L}</span>${editing
    ? `<div class="lv-t">${inner}</div>`
    : `<button type="button" class="lv-t prof-lv-go" id="lv-jump" aria-label="Livello ${lv.L}, ${esc(lv.rank)}: vai agli obiettivi">${inner}</button>`}</div>`;
}
// i tre livelli bloccati più vicini (non segreti)
export function nearHTML() {
  const st = libStats(), got = DB.settings.achievements || {};
  const near = TRACKS.filter(t => !t.secret).map(t => ({ t, s: trackState(t, st, got) })).filter(({ s }) => s.next && s.frac > 0)
    .sort((a, b) => b.s.frac - a.s.frac || a.s.next.tier - b.s.next.tier).slice(0, 3);
  if (!near.length) return '';
  return `
    <section class="prof-next" aria-labelledby="nx-h">
      <div class="sec-head"><h2 class="h-sec" id="nx-h">Prossimi traguardi</h2><button class="btn ghost" type="button" id="nx-all">Tutti gli obiettivi</button></div>
      <ul class="nx-list">${near.map(({ t, s }) => `<li><button type="button" class="achv-next glass" data-track="${t.id}">
        ${badgeHTML(s.next)}<span><b>${esc(s.next.name)}</b><small>${esc(s.next.desc)}</small>
        <span class="prog" aria-hidden="true"><i style="--f:${s.frac.toFixed(3)}"></i></span><small class="mono">${fmtN(Math.min(s.v, s.next.goal))}/${fmtN(s.next.goal)}, +${POINTS[s.next.tier]} punti</small></span></button></li>`).join('')}</ul>
    </section>`;
}
export function jumpAchv() { $('.prof-achv')?.scrollIntoView({ behavior: MOTION ? 'smooth' : 'auto', block: 'start' }); }
export function bindNear(root) {
  $('#lv-jump', root)?.addEventListener('click', jumpAchv);
  const sec = $('.prof-next', root); if (!sec) return;
  $$('[data-track]', sec).forEach(b => b.addEventListener('click', () => openTrack(b.dataset.track, b)));
  $('#nx-all', sec).addEventListener('click', jumpAchv);
}

export function bindAchv(root) {
  const sec = $('.prof-achv', root); if (!sec) return;
  $$('[data-track]', sec).forEach(b => b.addEventListener('click', () => openTrack(b.dataset.track, b)));
  const none = $('.achv-none', sec);
  $$('.achv-filter button', sec).forEach(b => b.addEventListener('click', () => {
    const f = b.dataset.f;
    $$('.achv-filter button', sec).forEach(x => x.setAttribute('aria-pressed', x === b));
    let any = false;
    $$('.achv-cat', sec).forEach(c => {
      let n = 0;
      $$('.achv-li', c).forEach(li => {
        const st = li.dataset.state, show = f === 'all' || (f === 'done' ? st !== 'none' : st !== 'done');
        li.hidden = !show; if (show) n++;
      });
      c.hidden = !n; if (n) any = true;
    });
    none.hidden = any;
  }));
  // da qui in poi gli obiettivi presi finora non sono più "nuovi"
  if (UID) localStorage.setItem(seenKey(), String(Date.now()));
}

// per la console e per "Il tuo anno": livello attuale e traguardi più vicini
export function readerLevel() {
  const got = DB.settings.achievements || {};
  return levelOf(ACHIEVEMENTS.reduce((a, x) => a + (got[x.id] ? POINTS[x.tier] : 0), 0));
}
export function nearestGoals(k = 3) {
  const st = libStats(), got = DB.settings.achievements || {};
  return TRACKS.filter(t => !t.secret).map(t => trackState(t, st, got)).filter(s => s.next && s.frac > 0)
    .sort((a, b) => b.frac - a.frac).slice(0, k).map(s => ({ ...s.next, v: s.v, pts: POINTS[s.next.tier] }));
}
export const pointsOf = x => POINTS[x.tier];
