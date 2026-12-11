// Cardinal: profilo, medaglie e obiettivi.
import { $, $$, esc, MOTION } from './core.js';
import { DB, Sync, UID, persist, save, settingsTouched } from './state.js';
import { titleOf, totalOf, volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { ICON, softDialog, special, toast } from './ui.js';
import { view } from './router.js';
import { MEDAL, medalHTML, medalOf } from './library.js';
import { drawAccountButton } from './account.js';
import { GENRES } from './search.js';

/* ============================================================
   PROFILO E OBIETTIVI
   ============================================================ */
// Il profilo vive dentro le impostazioni (DB.settings.profile), così si salva online senza tabelle in più.
// Gli obiettivi sbloccati (DB.settings.achievements = { id: ms }) restano sbloccati anche togliendo volumi.
export function profileOf() {
  const p = DB.settings.profile || {};
  const email = Sync?.state.email || '';
  // senza scelte tue, nome e foto vengono dall'account Google (se l'hai collegato)
  const g = Sync?.state || {};
  return { name: p.name || g.name || email.split('@')[0] || 'Lettore', tag: DB.tag || '', bio: p.bio || '', avatar: p.avatar || g.avatar || null, custom: !!p.name, ownAvatar: !!p.avatar, banner: p.banner || 'vetro', bannerImg: p.bannerImg || null };
}

function libStats() {
  let vols = 0, series = 0, complete = 0, longest = 0, run = 0, read = 0, plat = 0;
  for (const s of cleanList()) {
    read += (s.read || []).length;
    if (medalOf(s) === 'pt') plat++;
    const o = s.owned || []; if (!o.length) continue;
    series++; vols += o.length; longest = Math.max(longest, o.length);
    const set = new Set(o); let r = 0; while (set.has(r + 1)) r++;
    run = Math.max(run, r);
    const t = totalOf(s); if (t && r >= t) complete++;
  }
  return { vols, series, complete, longest, run, read, plat };
}

/* ---------------- Statistiche (solo libreria normale, mai +18) ----------------
   Tutto calcolato dai dati che ci sono già. Le date di aggiunta esistono per serie, non per volume:
   per questo il grafico nel tempo conta le serie. */
const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
const MONTHS_LONG = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
function readingStats() {
  const list = cleanList().filter(s => s.owned?.length);
  let owned = 0, readOwned = 0;
  const genres = new Map(), authors = new Map(), near = [];
  let complete = 0, gaps = 0;
  const now = new Date(), months = Array.from({ length: 12 }, (_, k) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 11 + k, 1);
    return { y: d.getFullYear(), m: d.getMonth(), n: 0 };
  });
  for (const s of list) {
    const o = s.owned, rd = new Set(s.read || []);
    owned += o.length; readOwned += o.filter(n => rd.has(n)).length;
    for (const g of s.genres || []) genres.set(g, (genres.get(g) || 0) + o.length);
    for (const a of s.authors || []) authors.set(a, (authors.get(a) || 0) + o.length);
    const t = totalOf(s);
    if (t) {
      const have = new Set(o), miss = [];
      for (let i = 1; i <= t; i++) if (!have.has(i)) miss.push(i);
      if (!miss.length) complete++;
      else if (miss.length <= 3) near.push({ s, miss });
    }
    const top = Math.max(...o); if (o.length < top) gaps++;
    if (s.addedAt) {
      const d = new Date(s.addedAt), b = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth());
      if (b) b.n++;
    }
  }
  const it = new Map(GENRES);
  const top = (map, k, name = x => x) => [...map].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0])).slice(0, k).map(([key, n]) => ({ name: name(key), n }));
  near.sort((a, b) => a.miss.length - b.miss.length || titleOf(a.s).localeCompare(titleOf(b.s)));
  // quante serie c'erano in libreria alla fine di ogni mese (le serie senza data contano da sempre)
  const growth = months.map(b => { const end = new Date(b.y, b.m + 1, 1).getTime(); return { ...b, total: list.filter(s => !s.addedAt || s.addedAt < end).length }; });
  return {
    series: list.length, owned, readOwned, toRead: owned - readOwned, complete, gaps, growth,
    genres: top(genres, 6, g => it.get(g) || g), authors: top(authors, 5), near: near.slice(0, 6), nearAll: near.length, months,
  };
}
const andList = a => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a.at(-1)}` : String(a[0]));
// barre orizzontali di una sola serie di dati: nome a sinistra, valore scritto a destra (niente legenda, il colore è uno)
const barsHTML = (rows, unit) => {
  const max = Math.max(...rows.map(r => r.n), 1);
  return `<ul class="st-bars">${rows.map(r => `<li title="${esc(r.name)}: ${r.n} ${unit(r.n)}">
    <span class="st-bn">${esc(r.name)}</span><span class="st-bv mono">${r.n}</span>
    <span class="st-track" aria-hidden="true"><i style="width:${Math.max(r.n / max * 100, 2)}%"></i></span></li>`).join('')}</ul>`;
};
// anello della lettura: la parte letta col colore di sistema, la percentuale al centro
const ringHTML = pct => {
  const C = 2 * Math.PI * 42;
  return `<div class="st-ring" role="img" aria-label="${pct}% letto">
    <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="st-ring-bg" cx="50" cy="50" r="42"/><circle class="st-ring-fg" cx="50" cy="50" r="42" stroke-dasharray="${(pct / 100 * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
    <span class="st-hero" aria-hidden="true"><b class="mono">${pct}%</b><small>letto</small></span>
  </div>`;
};
// crescita: linea con l'area sotto, una sola serie di dati; primo e ultimo valore scritti accanto alla linea
function growthHTML(g) {
  const max = Math.max(...g.map(b => b.total), 1), min = Math.min(...g.map(b => b.total));
  const lo = Math.max(0, min - Math.ceil((max - min) * 0.25) - 1);
  const X = i => (i / (g.length - 1)) * 100, Y = v => 94 - ((v - lo) / (max - lo || 1)) * 80;
  const pts = g.map((b, i) => `${X(i).toFixed(2)},${Y(b.total).toFixed(2)}`).join(' ');
  const first = g[0], last = g.at(-1);
  return `<div class="st-line">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polygon class="st-area" points="0,100 ${pts} 100,100"/>
      <polyline class="st-stroke" points="${pts}"/>
    </svg>
    <span class="st-dot" style="top:${Y(last.total).toFixed(2)}%" aria-hidden="true"></span>
    <span class="st-lv end mono" style="top:${Y(last.total).toFixed(2)}%" aria-hidden="true">${last.total}</span>
    <span class="st-lv start mono" style="top:${Y(first.total).toFixed(2)}%" aria-hidden="true">${first.total}</span>
  </div>
  <ol class="st-axis" aria-hidden="true">${g.map(b => `<li>${MONTHS[b.m]}</li>`).join('')}</ol>
  <table class="sr-only"><caption>Serie in libreria alla fine del mese</caption><tbody>${g.map(b => `<tr><th>${MONTHS_LONG[b.m]} ${b.y}</th><td>${b.total}</td></tr>`).join('')}</tbody></table>`;
}
// barra divisa in parti, stessa tinta a intensità diverse; i nomi stanno nella legenda sotto
const splitHTML = parts => `<div class="st-split" aria-hidden="true">${parts.filter(p => p.n).map(p => `<i class="${p.cls}" style="flex-grow:${p.n}" title="${p.name}: ${p.n}"></i>`).join('')}</div>`;

function statsHTML(numbers) {
  const x = readingStats();
  const head = `<div class="sec-head"><h2 class="h-sec" id="num-h">Statistiche</h2><p class="sub">La libreria in numeri</p></div>`;
  if (!x.series) return `<section class="prof-num" aria-labelledby="num-h">${head}${numbers}<p class="st-note">Grafici e classifiche compaiono quando aggiungi la prima serie.</p></section>`;
  const pct = x.owned ? Math.round(x.readOwned / x.owned * 100) : 0;
  const mMax = Math.max(...x.months.map(b => b.n), 1), added = x.months.reduce((a, b) => a + b.n, 0);
  const rest = x.series - x.complete - x.nearAll, grew = x.growth.at(-1).total - x.growth[0].total;
  return `
    <section class="prof-num" aria-labelledby="num-h">
      ${head}
      ${numbers}
      <div class="st-grid">
        <article class="st-card glass">
          <h3 class="h-sub">Lettura</h3>
          <div class="st-read">
            ${ringHTML(pct)}
            <dl class="st-legend">
              <div><dt><i class="st-sw p1"></i>Letti</dt><dd class="mono">${x.readOwned}</dd></div>
              <div><dt><i class="st-sw p3"></i>Da leggere</dt><dd class="mono">${x.toRead}</dd></div>
            </dl>
          </div>
          <p class="st-note">Sui ${x.owned} ${volWord(x.owned)} che hai.</p>
        </article>
        <article class="st-card glass">
          <h3 class="h-sub">Serie</h3>
          ${splitHTML([{ n: x.complete, cls: 'p1', name: 'Complete' }, { n: x.nearAll, cls: 'p2', name: 'A un passo' }, { n: rest, cls: 'p3', name: 'Le altre' }])}
          <dl class="st-dl">
            <div><dt><i class="st-sw p1"></i>Complete</dt><dd class="mono">${x.complete}</dd></div>
            <div><dt><i class="st-sw p2"></i>A un passo</dt><dd class="mono">${x.nearAll}</dd></div>
            <div><dt><i class="st-sw p3"></i>Le altre</dt><dd class="mono">${rest}</dd></div>
          </dl>
          <p class="st-note">A un passo: mancano al massimo 3 volumi.${x.gaps ? ` <b>${x.gaps === 1 ? 'Una serie ha' : `${x.gaps} serie hanno`} dei buchi</b>: manca qualche volume prima dell'ultimo che hai.` : ''}</p>
        </article>
        ${x.near.length ? `<article class="st-card glass st-wide">
          <h3 class="h-sub">Quasi complete</h3>
          <ul class="st-near">${x.near.map(({ s, miss }) => `<li><a href="#/manga/${s.id}">${esc(titleOf(s))}</a><span>${miss.length === 1 ? 'manca il volume' : 'mancano i volumi'} <b class="mono">${andList(miss)}</b></span></li>`).join('')}</ul>
        </article>` : ''}
        ${x.genres.length ? `<article class="st-card glass">
          <h3 class="h-sub">Generi più presenti</h3>
          ${barsHTML(x.genres, volWord)}
          <p class="st-note">Volumi che hai, per genere. Una serie può avere più generi.</p>
        </article>` : ''}
        ${x.authors.length ? `<article class="st-card glass">
          <h3 class="h-sub">Autori più collezionati</h3>
          ${barsHTML(x.authors, volWord)}
          <p class="st-note">Volumi che hai, per autore.</p>
        </article>` : ''}
        <article class="st-card glass st-half">
          <h3 class="h-sub">La libreria nell'ultimo anno</h3>
          ${growthHTML(x.growth)}
          <p class="st-note">Serie in libreria alla fine di ogni mese: ${grew > 0 ? `${grew} in più in un anno` : 'nessuna in più in un anno'}.</p>
        </article>
        ${added ? `<article class="st-card glass st-half">
          <h3 class="h-sub">Serie aggiunte negli ultimi 12 mesi</h3>
          <ol class="st-cols">${x.months.map(b => `<li title="${MONTHS_LONG[b.m]} ${b.y}: ${b.n} ${b.n === 1 ? 'serie' : 'serie'}">
            <span class="st-col"><span class="st-cv mono">${b.n || ''}</span><i aria-hidden="true" style="height:${b.n ? Math.max(b.n / mMax * 100, 4) : 0}%"></i></span>
            <span class="st-cm">${MONTHS[b.m]}</span></li>`).join('')}</ol>
          <p class="st-note">${added} ${added === 1 ? 'serie aggiunta' : 'serie aggiunte'} in un anno. Conta il giorno in cui la serie è entrata in libreria.</p>
        </article>` : ''}
      </div>
    </section>`;
}

export const ACHIEVEMENTS = [
  { id: 'vol1', key: 'vols', goal: 1, name: 'Primo volume', desc: 'Segna il primo volume della tua libreria.' },
  { id: 'vol10', key: 'vols', goal: 10, name: 'Scaffale avviato', desc: '10 volumi in libreria.' },
  { id: 'vol25', key: 'vols', goal: 25, name: 'Mensola piena', desc: '25 volumi in libreria.' },
  { id: 'vol50', key: 'vols', goal: 50, name: 'Archivista', desc: '50 volumi in libreria.' },
  { id: 'vol100', key: 'vols', goal: 100, name: 'Bibliotecario', desc: '100 volumi in libreria.' },
  { id: 'vol250', key: 'vols', goal: 250, name: 'Custode della Grande Biblioteca', desc: '250 volumi in libreria.' },
  { id: 'vol500', key: 'vols', goal: 500, name: 'Cardinal', desc: '500 volumi: la biblioteca è tua.' },
  { id: 'ser3', key: 'series', goal: 3, name: 'Tre mondi', desc: 'Volumi di 3 serie diverse.' },
  { id: 'ser10', key: 'series', goal: 10, name: 'Multiverso', desc: 'Volumi di 10 serie diverse.' },
  { id: 'ser25', key: 'series', goal: 25, name: 'Enciclopedia', desc: 'Volumi di 25 serie diverse.' },
  { id: 'read1', key: 'read', goal: 1, name: 'Prima lettura', desc: 'Segna il primo volume letto.' },
  { id: 'read25', key: 'read', goal: 25, name: 'Lettore assiduo', desc: '25 volumi letti.' },
  { id: 'read100', key: 'read', goal: 100, name: 'Divoratore', desc: '100 volumi letti.' },
  { id: 'run10', key: 'run', goal: 10, name: 'Senza buchi', desc: 'Dal volume 1 al 10 di una serie, senza saltarne uno.' },
  { id: 'long50', key: 'longest', goal: 50, name: 'Lunga corsa', desc: '50 volumi della stessa serie.' },
  { id: 'comp1', key: 'complete', goal: 1, name: 'Primo oro', desc: 'Tutti i volumi pubblicati di una serie.' },
  { id: 'comp5', key: 'complete', goal: 5, name: 'Completista', desc: '5 serie complete.' },
  { id: 'plat1', key: 'plat', goal: 1, name: 'Primo platino', desc: 'Una serie completa e letta dal primo all\'ultimo volume.' },
];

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

const badgeHTML = x => `<span class="badge" aria-hidden="true"><i>${x.goal}</i></span>`;
export function announce(list) {
  const x = list[list.length - 1];
  special(`<span class="achv on">${badgeHTML(x)}</span><span><small>${list.length > 1 ? `${list.length} obiettivi sbloccati` : 'Obiettivo sbloccato'}</small><b>${esc(x.name)}</b></span>`);
}
export function announceMedal(s, m) {
  special(`${medalHTML(m)}<span><small>${MEDAL[m].name}: ${MEDAL[m].text}</small><b>${esc(titleOf(s))}</b></span>`);
}

export let profileEditing = false; // true sulla pagina di modifica: i dati che arrivano dalla rete non la ridisegnano
export function setProfileEditing(v) { profileEditing = v; }
const fmtDate = ts => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

// immagine del profilo a tutto schermo (stesso visore delle copertine): X, Esc o tocco fuori dall'immagine per chiudere
function openAvatar(p, from) {
  const ov = document.createElement('div');
  ov.className = 'cv-view av-view';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Immagine del profilo');
  ov.innerHTML = `<button type="button" class="cv-x" aria-label="Chiudi">${ICON.close}</button>
    <figure class="cv-big"><img src="${esc(p.avatar)}" alt="Immagine del profilo di ${esc(p.name)}" referrerpolicy="no-referrer">
    <figcaption><b>${esc(p.name)}</b>${p.tag ? `<span class="mono">#${esc(p.tag)}</span>` : ''}</figcaption></figure>`;
  document.body.append(ov);
  requestAnimationFrame(() => ov.classList.add('on'));
  const onKey = e => { if (e.key === 'Escape') close(); };
  const close = () => {
    removeEventListener('keydown', onKey);
    ov.classList.remove('on');
    setTimeout(() => ov.remove(), MOTION ? 220 : 0);
    from?.focus({ preventScroll: true });
  };
  addEventListener('keydown', onKey);
  ov.addEventListener('click', e => { if (!e.target.closest('img')) close(); });
  ov.querySelector('.cv-x').focus({ preventScroll: true });
}

function avatarHTML(p) {
  return `<figure class="holo prof-av">
    <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
    ${p.avatar ? `<img src="${esc(p.avatar)}" alt="Immagine del profilo" referrerpolicy="no-referrer">` : `<span class="av-initial" aria-hidden="true">${esc((p.name[0] || '?').toUpperCase())}</span>`}
  </figure>`;
}

/* ---------------- Sfondo dell'intestazione ----------------
   Idea dell'utente: sfondi già pronti (disegnati col colore di sistema, in CSS) o una foto sua.
   La foto si ritaglia con la forma che l'intestazione ha sullo schermo in uso; sugli altri schermi si vede
   la parte centrale: l'immagine si taglia (object-fit: cover), mai si deforma (richiesta dell'utente). */
export const BANNERS = [
  { id: 'vetro', name: 'Vetro' },
  { id: 'griglia', name: 'Griglia olografica' },
  { id: 'scansione', name: 'Linee di scansione' },
  { id: 'scaffali', name: 'Scaffali' },
  { id: 'circuito', name: 'Circuito' },
  { id: 'aurora', name: 'Aurora' },
];
const bannerBg = (id, img) => `<div class="ph-bg" data-bg="${id === 'foto' && img ? 'foto' : esc(BANNERS.some(b => b.id === id) ? id : 'vetro')}" aria-hidden="true">${id === 'foto' && img ? `<img src="${esc(img)}" alt="" referrerpolicy="no-referrer">` : ''}</div>`;

// le immagini scritte nel profilo come data URL (prima dello Storage) passano in Storage una volta, da sole
let migrating = false;
async function migrateImages() {
  const pr = DB.settings.profile;
  if (migrating || !pr || !Sync?.uploadImage || !UID || !Sync.state.uid) return;
  const todo = [['avatar', 'avatar'], ['bannerImg', 'banner']].filter(([k]) => typeof pr[k] === 'string' && pr[k].startsWith('data:'));
  if (!todo.length) return;
  migrating = true;
  try {
    for (const [k, kind] of todo) {
      const url = await Sync.uploadImage(kind, await (await fetch(pr[k])).blob());
      if (DB.settings.profile?.[k] === pr[k]) DB.settings.profile = { ...DB.settings.profile, [k]: url };
    }
    settingsTouched(); save();
  } catch { /* si riprova alla prossima apertura del profilo */ }
  migrating = false;
}

export function renderProfile(sub) {
  profileEditing = sub === 'modifica';
  const editing = profileEditing;
  const fresh = checkAchievements();
  if (fresh.length) { persist(); Sync?.schedule(); announce(fresh); }
  const p = profileOf(), st = libStats(), got = DB.settings.achievements || {};
  const unlocked = ACHIEVEMENTS.filter(x => got[x.id]).length;

  // in modifica l'intestazione resta la stessa: i testi diventano campi, sull'immagine e sullo sfondo compaiono le icone
  const head = editing ? `
    <form class="prof-head glass is-editing" id="profile-form" novalidate aria-label="Modifica profilo">
      ${bannerBg(p.banner, p.bannerImg)}
      <button type="button" class="ph-tool" id="bg-edit" aria-label="Cambia lo sfondo" title="Cambia lo sfondo">${ICON.picture}</button>
      <div class="av-edit">
        <div id="av-preview">${avatarHTML(p)}</div>
        <div class="av-tools">
          <div class="av-menu" id="av-menu">
            <label class="av-opt" for="av-file" tabindex="-1">${ICON.camera}<span>${p.avatar ? 'Cambia immagine' : 'Scegli immagine'}</span></label>
            <button class="av-opt danger" type="button" id="av-clear" tabindex="-1" ${p.ownAvatar ? '' : 'hidden'}>${ICON.trash}<span>Elimina</span></button>
          </div>
          <button class="av-tool" type="button" id="av-btn" aria-label="Immagine del profilo" aria-expanded="false" aria-controls="av-menu" title="Immagine del profilo">${ICON.camera}</button>
        </div>
        <input type="file" id="av-file" accept="image/*" hidden>
      </div>
      <div class="prof-id">
        <h1 class="prof-name pe-name">
          <input class="pe-in" id="pf-name" maxlength="24" value="${esc(p.name)}" placeholder="Nome utente" aria-label="Nome utente" autocomplete="nickname" aria-describedby="pf-nt-hint">
          <span class="prof-tag mono pe-tag">#<input class="pe-in mono" id="pf-tag" maxlength="5" value="${esc(p.tag)}" placeholder="TAG" aria-label="Tag" autocapitalize="characters" spellcheck="false" aria-describedby="pf-nt-hint"></span>
        </h1>
        <p class="pe-hint" id="pf-nt-hint">Il nome può essere uno qualunque. Il tag è solo tuo: da 3 a 5 lettere o numeri, e nessun altro può usarlo.</p>
        <div class="pe-bio">
          <textarea class="pe-in prof-bio" id="pf-bio" maxlength="160" rows="3" placeholder="Descrizione: cosa leggi, cosa stai cercando…" aria-label="Descrizione">${esc(p.bio)}</textarea>
          <small class="pf-count mono" id="pf-count">${p.bio.length}/160</small>
        </div>
        <p class="status mono" id="pf-msg" role="status"></p>
        <div class="row pe-act">
          <button class="btn primary" type="submit">Salva</button>
          <button class="btn ghost" type="button" id="pf-cancel">Annulla</button>
        </div>
      </div>
    </form>` : `
    <header class="prof-head glass">
      ${bannerBg(p.banner, p.bannerImg)}
      ${p.avatar ? `<button type="button" class="prof-av-btn" id="av-open" aria-label="Apri l'immagine del profilo">${avatarHTML(p)}</button>` : avatarHTML(p)}
      <div class="prof-id">
        <h1 class="prof-name"><span>${esc(p.name)}</span>${p.tag ? ` <span class="prof-tag mono">#${esc(p.tag)}</span>` : ''}</h1>
        <p class="prof-bio ${p.bio ? '' : 'is-empty'}">${p.bio ? esc(p.bio) : 'Nessuna descrizione.'}</p>
        <a class="btn" href="#/profilo/modifica" id="prof-edit">${ICON.edit}Modifica profilo</a>
      </div>
    </header>`;

  view.innerHTML = `
    <section class="prof ${editing ? 'prof-editing' : ''}">
      ${head}
      <div class="prof-rest" ${editing ? 'inert' : ''}>
      ${statsHTML(`<dl class="facts prof-stats">
        <div><dt>Volumi</dt><dd class="mono">${st.vols}</dd></div>
        <div><dt>Letti</dt><dd class="mono">${st.read}</dd></div>
        <div><dt>Serie</dt><dd class="mono">${st.series}</dd></div>
        <div><dt>Oro</dt><dd class="stat-medal">${medalHTML('au', 'mini')}<span class="mono">${st.complete - st.plat}</span></dd></div>
        <div><dt>Platino</dt><dd class="stat-medal">${medalHTML('pt', 'mini')}<span class="mono">${st.plat}</span></dd></div>
        <div><dt>Obiettivi</dt><dd class="mono">${unlocked}/${ACHIEVEMENTS.length}</dd></div>
      </dl>`)}

      <section class="prof-achv" aria-labelledby="achv-h">
        <div class="sec-head"><h2 class="h-sec" id="achv-h">Obiettivi</h2><p class="sub">${unlocked} di ${ACHIEVEMENTS.length} sbloccati</p></div>
        <ul class="achv-grid">
          ${ACHIEVEMENTS.map(x => {
            const on = !!got[x.id], v = Math.min(st[x.key], x.goal);
            return `<li class="achv ${on ? 'on' : ''}">
              ${badgeHTML(x)}
              <div class="achv-t">
                <b>${esc(x.name)}</b>
                <p>${esc(x.desc)}</p>
                ${on ? `<small>Sbloccato il ${fmtDate(got[x.id])}</small>`
                     : `<span class="prog" aria-hidden="true"><i style="width:${(v / x.goal) * 100}%"></i></span><small class="mono">${v}/${x.goal}</small>`}
              </div>
            </li>`;
          }).join('')}
        </ul>
      </section>
      </div>
    </section>`;

  if (editing) { bindProfileEdit(p); return; }
  $('#av-open')?.addEventListener('click', e => openAvatar(p, e.currentTarget));
  // dal profilo alla modifica: Indietro e Annulla tornano qui con la cronologia (stessa posizione)
  $('#prof-edit').addEventListener('click', () => { editFromProfile = true; });
  migrateImages();
}

/* ---------------- Modifica del profilo (#/profilo/modifica) ----------------
   Richiesta dell'utente: l'intestazione resta identica e si modifica sul posto (i testi diventano campi), con le icone
   per l'immagine e, in alto a destra, per lo sfondo. Il resto della pagina si attenua e non si tocca.
   Si cambia anche un campo solo. Nome utente: uno qualunque. Tag: unico (vincolo su user_tags), ma si può cambiare. */
const defaultName = () => { const g = Sync?.state || {}; return g.name || (g.email || '').split('@')[0] || 'Lettore'; };
// arrivati dal profilo: si torna indietro nella cronologia (come il tasto Indietro), altrimenti si va al profilo
let editFromProfile = false;
const backToProfile = () => { if (editFromProfile && location.hash === '#/profilo/modifica') history.back(); else location.hash = '#/profilo'; editFromProfile = false; };
const toBlob = async url => (await fetch(url)).blob();

function bindProfileEdit(p) {
  const pr = DB.settings.profile || {};
  // quello che si sta scegliendo: data URL = nuovo (si carica in Storage al salvataggio), indirizzo = già salvato
  let avatar = p.ownAvatar ? p.avatar : null, banner = pr.banner || 'vetro', bannerImg = pr.bannerImg || null;
  const head = $('#profile-form');
  const drawAvatar = () => {
    $('#av-preview').innerHTML = avatarHTML({ ...p, avatar: avatar || Sync.state.avatar });
    $('#av-clear').hidden = !avatar;
    const t = avatar || Sync.state.avatar ? 'Cambia immagine' : 'Scegli immagine';
    $('label[for="av-file"] span').textContent = t;
  };
  const drawBanner = () => { $('.ph-bg', head).outerHTML = bannerBg(banner, bannerImg); };
  // una sola icona dentro l'immagine: toccandola compaiono "Cambia immagine" ed "Elimina" (richiesta dell'utente)
  const avBtn = $('#av-btn'), avMenu = $('#av-menu');
  const menu = open => {
    avMenu.classList.toggle('open', open); avBtn.setAttribute('aria-expanded', open);
    $$('.av-opt', avMenu).forEach(o => (o.tabIndex = open ? 0 : -1));
    if (open) $('.av-opt', avMenu).focus({ preventScroll: true });
  };
  avBtn.addEventListener('click', () => menu(!avMenu.classList.contains('open')));
  const offMenu = e => { if (!avMenu.isConnected) { document.removeEventListener('pointerdown', offMenu, true); return; } if (!e.target.closest('.av-tools')) menu(false); };
  document.addEventListener('pointerdown', offMenu, true);
  avMenu.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); menu(false); avBtn.focus(); } });
  $('label[for="av-file"]').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('#av-file').click(); } });
  $('label[for="av-file"]').addEventListener('click', () => menu(false));
  $('#av-file').addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { const cut = await cropImage(f, avBtn); if (cut) { avatar = cut; drawAvatar(); } }
    catch { toast('Non riesco a leggere questa immagine. Prova con un JPG o un PNG.'); }
    e.target.value = '';
  });
  $('#av-clear').addEventListener('click', () => { avatar = null; drawAvatar(); menu(false); avBtn.focus(); });
  $('#bg-edit').addEventListener('click', e => openBannerPicker(e.currentTarget, head, { banner, bannerImg }, (b, img) => { banner = b; bannerImg = img; drawBanner(); }));

  // la spiegazione del tag compare solo quando si scrive nel nome o nel tag
  const hint = $('#pf-nt-hint');
  for (const el of [$('#pf-name'), $('#pf-tag')]) {
    el.addEventListener('focus', () => hint.classList.add('on'));
    el.addEventListener('blur', () => setTimeout(() => { if (!head.contains(document.activeElement) || !/pf-(name|tag)/.test(document.activeElement.id)) hint.classList.remove('on'); }, 0));
  }
  // il campo del nome è largo quanto il nome (come il testo che sostituisce)
  const ctx = document.createElement('canvas').getContext('2d');
  const fitName = () => { const i = $('#pf-name'), cs = getComputedStyle(i); ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; i.style.width = `calc(${Math.ceil(ctx.measureText(i.value || i.placeholder).width + (parseFloat(cs.letterSpacing) || 0) * (i.value || i.placeholder).length)}px + 20px + 6px)`; };
  fitName();
  document.fonts?.ready.then(() => { if ($('#pf-name')) fitName(); }); // misurato di nuovo col carattere vero
  $('#pf-name').addEventListener('input', fitName);
  $('#pf-bio').addEventListener('input', e => { $('#pf-count').textContent = `${e.target.value.length}/160`; });
  $('#pf-tag').addEventListener('input', e => { e.target.value = e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); });
  $('#pf-cancel').addEventListener('click', backToProfile);
  head.addEventListener('submit', async e => {
    e.preventDefault();
    let name = $('#pf-name').value.trim().replace(/\s+/g, ' ');
    // nome lasciato com'era (o svuotato) e mai scelto da te: resta quello dell'account, che segue email e Google
    if (!name || (!p.custom && name === defaultName())) name = '';
    const tag = $('#pf-tag').value.trim().toUpperCase() || (DB.tag || ''); // tag svuotato: resta quello di prima
    const bio = $('#pf-bio').value.trim().slice(0, 160);
    const msg = $('#pf-msg');
    msg.classList.add('err');
    if (name && name.length < 2) { msg.textContent = 'Il nome utente deve avere almeno 2 caratteri.'; $('#pf-name').focus(); return; }
    if (tag !== (DB.tag || '') && !/^[A-Z0-9]{3,5}$/.test(tag)) { msg.textContent = 'Il tag va da 3 a 5 lettere o numeri, per esempio ADMIN o 2077.'; $('#pf-tag').focus(); return; }
    const buttons = $$('#profile-form button');
    const busy = (on, text) => { buttons.forEach(b => (b.disabled = on)); if (text) { msg.classList.remove('err'); msg.innerHTML = `<span class="cur">${text}</span>`; } };
    const fail = (err, focus) => { busy(false); msg.classList.add('err'); msg.textContent = err.message; focus?.focus(); };
    if (tag !== (DB.tag || '')) {
      busy(true, 'controllo che il tag sia libero');
      try { await Sync.claimTag(tag); DB.tag = tag; }
      catch (err) { fail(err, $('#pf-tag')); return; }
    }
    // immagini nuove: in Storage, nel profilo resta l'indirizzo
    let av = avatar, bImg = banner === 'foto' ? bannerImg : null;
    try {
      if (av?.startsWith('data:')) { busy(true, "salvo l'immagine"); av = await Sync.uploadImage('avatar', await toBlob(av)); }
      if (bImg?.startsWith('data:')) { busy(true, 'salvo lo sfondo'); bImg = await Sync.uploadImage('banner', await toBlob(bImg)); }
    } catch (err) { fail(err); return; }
    const old = [pr.avatar, pr.bannerImg].filter(u => u && u !== av && u !== bImg);
    DB.settings.profile = { name, bio, avatar: av, banner: bImg ? 'foto' : (banner === 'foto' ? 'vetro' : banner), bannerImg: bImg };
    settingsTouched(); save();
    Sync.removeImages?.(old);
    drawAccountButton();
    toast('Profilo salvato');
    backToProfile();
  });
}

// pannello degli sfondi: quelli pronti in miniatura e "Una tua foto"; la scelta si vede subito nell'intestazione
function openBannerPicker(from, head, cur, pick) {
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg bn-dlg';
  dlg.setAttribute('aria-labelledby', 'bn-h');
  const tile = (id, name, img) => `<button type="button" class="bn-tile" data-id="${id}" aria-pressed="${cur.banner === id}">
      <span class="bn-prev">${bannerBg(id, img)}</span><span>${name}</span></button>`;
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="bn-h">Sfondo dell'intestazione</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <div class="bn-grid">
        ${BANNERS.map(b => tile(b.id, b.name)).join('')}
        ${cur.bannerImg ? tile('foto', 'La tua foto', cur.bannerImg) : ''}
        <label class="bn-tile bn-up" for="bn-file"><span class="bn-prev">${ICON.camera}</span><span>${cur.bannerImg ? 'Un\'altra foto' : 'Una tua foto'}</span></label>
        <input type="file" id="bn-file" accept="image/*" hidden>
      </div>
      <p class="dl-t">Gli sfondi pronti prendono il colore di sistema. La foto si ritaglia con la forma che l'intestazione ha su questo schermo.</p>
    </form>`;
  document.body.append(dlg);
  $$('.bn-tile[data-id]', dlg).forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id; cur.banner = id;
    pick(id, cur.bannerImg);
    $$('.bn-tile[data-id]', dlg).forEach(x => x.setAttribute('aria-pressed', x === b));
  }));
  $('#bn-file', dlg).addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    const r = head.getBoundingClientRect();
    dlg.close();
    try {
      const W = Math.min(1600, Math.round(r.width * 2)), H = Math.round(W * r.height / r.width);
      const cut = await cropImage(f, from, { aspect: r.width / r.height, size: [W, H], title: 'Ritaglia lo sfondo' });
      if (cut) pick('foto', cut);
    } catch { toast('Non riesco a leggere questa immagine. Prova con un JPG o un PNG.'); }
  });
  dlg.addEventListener('close', () => { dlg.remove(); from?.isConnected && from.focus(); });
  softDialog(dlg).showModal();
}

/* ---------------- Ritaglio delle immagini del profilo ----------------
   Dopo la scelta del file si apre un pannello: l'immagine riempie il riquadro (mai deformata: al massimo tagliata),
   si sposta trascinando (dito o mouse, anche con le frecce), si ingrandisce coi pulsanti, la rotellina o due dita.
   Si salva solo la parte visibile, in JPEG. Immagine del profilo: quadrato da 800 px, con accanto il cerchio della testata.
   Sfondo: la forma dell'intestazione su questo schermo (opts.aspect), fino a 1600 px di larghezza. */
const AV_SIZE = 800, ZMAX = 4;
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('immagine')); };
    img.src = url;
  });
}
// restituisce il data URL del ritaglio, o null se si annulla
async function cropImage(file, from, opts = {}) {
  const { img, url } = await loadImage(file);
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) { URL.revokeObjectURL(url); throw new Error('immagine'); }
  const A = opts.aspect || 1, banner = !!opts.aspect;
  const [OW, OH] = opts.size || [AV_SIZE, AV_SIZE];
  const dlg = document.createElement('dialog');
  dlg.className = `lst-dlg crop-dlg ${banner ? 'wide' : ''}`;
  dlg.setAttribute('aria-labelledby', 'crop-h');
  const stageHTML = `<div class="crop-stage" tabindex="0" role="img" aria-label="Ritaglio dell'immagine: trascina o usa le frecce per spostarla" style="aspect-ratio:${A}${banner ? `;width:min(100%, calc(55vh * ${A}))` : ''}">
            <img src="${url}" alt="" draggable="false">
            <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
          </div>`;
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="crop-h">${opts.title || "Ritaglia l'immagine"}</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <p class="dl-t">Trascina l'immagine per scegliere la parte da mostrare. Con <b>+</b> e <b>−</b> la ingrandisci o la rimpicciolisci.</p>
      ${banner ? `<div class="crop-body solo"><figure class="crop-fig">${stageHTML}<figcaption>Così si vede su questo schermo</figcaption></figure></div>` : `
      <div class="crop-body">
        <figure class="crop-fig">
          ${stageHTML}
          <figcaption>Nel profilo</figcaption>
        </figure>
        <figure class="crop-fig" aria-hidden="true">
          <span class="crop-prev round"><img src="${url}" alt=""></span>
          <figcaption>In alto</figcaption>
        </figure>
      </div>`}
          <div class="crop-zoom" role="group" aria-label="Zoom">
            <button type="button" class="crop-zb" id="crop-out" aria-label="Rimpicciolisci">${ICON.minus}</button>
            <input type="range" id="crop-z" min="1" max="${ZMAX}" step="0.01" value="1" aria-label="Zoom" aria-describedby="crop-zv">
            <button type="button" class="crop-zb" id="crop-in" aria-label="Ingrandisci">${ICON.plus}</button>
            <output class="crop-zv mono" id="crop-zv">1×</output>
          </div>
      <div class="row crop-act">
        <button class="btn primary" type="button" id="crop-ok">Usa questa</button>
        <button class="btn ghost" value="x">Annulla</button>
      </div>
    </form>`;
  document.body.append(dlg);
  const stage = $('.crop-stage', dlg), pic = $('img', stage), zIn = $('#crop-z', dlg), zOut = $('#crop-zv', dlg);
  const prevs = $$('.crop-prev img', dlg);
  let SW = 0, SH = 0, base = 1, z = 1, x = 0, y = 0;
  const scale = () => base * z;
  const draw = () => {
    const W = w * scale(), H = h * scale();
    x = Math.min(0, Math.max(SW - W, x)); y = Math.min(0, Math.max(SH - H, y)); // il riquadro resta sempre pieno
    pic.style.width = `${W}px`; pic.style.height = `${H}px`;
    pic.style.transform = `translate(${x}px, ${y}px)`;
    zIn.value = z; zIn.style.setProperty('--p', `${((z - 1) / (ZMAX - 1)) * 100}%`);
    zOut.textContent = `${z.toFixed(1).replace('.', ',').replace(',0', '')}×`;
    $('#crop-out', dlg).disabled = z <= 1; $('#crop-in', dlg).disabled = z >= ZMAX;
    // anteprime: stesso ritaglio in proporzione, qualunque sia la loro grandezza
    for (const im of prevs) Object.assign(im.style, { width: `${W / SW * 100}%`, height: `${H / SH * 100}%`, left: `${x / SW * 100}%`, top: `${y / SH * 100}%` });
  };
  // ingrandisce tenendo fermo il punto (px, py) del riquadro
  const zoomTo = (nz, px = SW / 2, py = SH / 2) => {
    nz = Math.min(ZMAX, Math.max(1, nz));
    const k = nz / z; x = px - (px - x) * k; y = py - (py - y) * k; z = nz; draw();
  };
  const fit = () => {
    const old = SW; SW = stage.clientWidth; SH = stage.clientHeight; if (!SW || !SH) return;
    base = Math.max(SW / w, SH / h); // riempie il riquadro: l'immagine si taglia, non si deforma
    if (!old) { x = (SW - w * base) / 2; y = (SH - h * base) / 2; } else { x *= SW / old; y *= SW / old; }
    draw();
  };
  // trascinamento con un dito o col mouse, ingrandimento con due dita
  const pts = new Map(); let pinch = null;
  stage.addEventListener('pointerdown', e => { stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.classList.add('grab'); });
  stage.addEventListener('pointermove', e => {
    const prev = pts.get(e.pointerId); if (!prev) return;
    const cur = { x: e.clientX, y: e.clientY }; pts.set(e.pointerId, cur);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], r = stage.getBoundingClientRect();
      const d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      if (pinch) { x += mx - pinch.mx; y += my - pinch.my; zoomTo(z * d / pinch.d, mx, my); }
      pinch = { d, mx, my };
      return;
    }
    x += cur.x - prev.x; y += cur.y - prev.y; draw();
  });
  const up = e => { pts.delete(e.pointerId); pinch = null; if (!pts.size) stage.classList.remove('grab'); };
  stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
  stage.addEventListener('wheel', e => { e.preventDefault(); const r = stage.getBoundingClientRect(); zoomTo(z * Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
  stage.addEventListener('keydown', e => {
    const step = e.shiftKey ? 40 : 10, mv = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
    if (mv) { e.preventDefault(); x += mv[0]; y += mv[1]; draw(); }
    else if (e.key === '+' || e.key === '=') zoomTo(z * 1.1);
    else if (e.key === '-') zoomTo(z / 1.1);
  });
  zIn.addEventListener('input', () => zoomTo(Number(zIn.value)));
  $('#crop-in', dlg).addEventListener('click', () => zoomTo(Math.round((z + 0.5) * 2) / 2));
  $('#crop-out', dlg).addEventListener('click', () => zoomTo(Math.round((z - 0.5) * 2) / 2));
  const ro = new ResizeObserver(fit);
  return new Promise(resolve => {
    let result = null;
    $('#crop-ok', dlg).addEventListener('click', () => {
      const c = document.createElement('canvas'); c.width = OW; c.height = OH;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      const k = scale();
      g.drawImage(img, -x / k, -y / k, SW / k, SH / k, 0, 0, OW, OH);
      result = c.toDataURL('image/jpeg', banner ? 0.8 : 0.82);
      dlg.close();
    });
    dlg.addEventListener('close', () => { ro.disconnect(); URL.revokeObjectURL(url); dlg.remove(); from?.isConnected && from.focus(); resolve(result); });
    softDialog(dlg).showModal();
    ro.observe(stage);
    stage.focus({ preventScroll: true });
  });
}
