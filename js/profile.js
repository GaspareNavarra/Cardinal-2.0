// Cardinal: profilo, medaglie e obiettivi.
import { $, $$, esc, MOTION } from './core.js';
import { DB, Sync, UID, keyFor, persist, save, settingsTouched } from './state.js';
import { titleOf, totalOf, volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { ICON, softDialog, special, toast } from './ui.js';
import { view } from './router.js';
import { MEDAL, medalHTML, medalOf } from './library.js';
import { drawAccountButton, savedText } from './account.js';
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
  return { name: p.name || g.name || email.split('@')[0] || 'Lettore', tag: DB.tag || '', bio: p.bio || '', avatar: p.avatar || g.avatar || null, custom: !!p.name, ownAvatar: !!p.avatar };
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

export function renderProfile(sub) {
  profileEditing = sub === 'modifica';
  if (profileEditing) { renderProfileEdit(); return; }
  const fresh = checkAchievements();
  if (fresh.length) { persist(); Sync?.schedule(); announce(fresh); }
  const p = profileOf(), st = libStats(), got = DB.settings.achievements || {}, ss = Sync.state;
  const unlocked = ACHIEVEMENTS.filter(x => got[x.id]).length;
  const prov = ss.providers || [], hasGoogle = prov.includes('google'), hasEmail = prov.includes('email') || !prov.length;

  const head = `
    <header class="prof-head glass">
      ${p.avatar ? `<button type="button" class="prof-av-btn" id="av-open" aria-label="Apri l'immagine del profilo">${avatarHTML(p)}</button>` : avatarHTML(p)}
      <div class="prof-id">
        <h1 class="prof-name"><span>${esc(p.name)}</span>${p.tag ? ` <span class="prof-tag mono">#${esc(p.tag)}</span>` : ''}</h1>
        <p class="prof-bio ${p.bio ? '' : 'is-empty'}">${p.bio ? esc(p.bio) : 'Nessuna descrizione.'}</p>
        <a class="btn" href="#/profilo/modifica" id="prof-edit">${ICON.edit}Modifica profilo</a>
      </div>
    </header>`;

  view.innerHTML = `
    <section class="prof">
      ${head}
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

      <section class="prof-acct" aria-labelledby="acct-h">
      <div class="sec-head"><h2 class="h-sec" id="acct-h">Account</h2></div>
      <div class="glass acct-card">
        <div class="acct-main">
          <h3 class="h-sub">Il tuo accesso</h3>
          <p>Sei dentro come <b>${esc(ss.email)}</b>. La libreria si salva online da sola.</p>
          <p class="status mono ${ss.status === 'error' ? 'err' : ''}" id="acct-status" role="status">${savedText(ss)}</p>
          <div class="row">
            <button class="btn" type="button" id="sync-now" ${ss.status === 'syncing' ? 'disabled' : ''}>Salva ora</button>
            <button class="btn danger" type="button" id="sign-out">Esci dall'account</button>
          </div>
          <p class="hint">Esci solo da questo dispositivo. Rientrando, ritrovi tutto com'era.</p>
          <p class="hint acct-legal"><a href="privacy.html">Privacy e condizioni d'uso</a></p>
        </div>
        <div class="methods">
          <h3 class="h-sub">Modi per entrare</h3>
          <ul class="method-list">
            ${hasEmail ? `<li><span class="m-ico">${ICON.user}</span><span>Email e password</span><span class="m-on mono">attivo</span></li>` : ''}
            <li><span class="m-ico">${ICON.google}</span><span>Google</span>${hasGoogle
              ? `<span class="m-on mono">collegato</span>${hasEmail ? '<button class="btn ghost danger m-act" type="button" id="g-unlink">Scollega</button>' : ''}`
              : '<button class="btn m-act" type="button" id="g-link">Collega Google</button>'}</li>
          </ul>
          <p class="status mono" id="g-msg" role="status"></p>
          <p class="hint">${hasGoogle ? 'Puoi entrare con Google o con la tua email: è sempre la stessa libreria.' : 'Collegando Google potrai entrare con un tocco, ritrovando questa libreria.'}</p>
        </div>
        <div class="methods acct-del">
          <h3 class="h-sub">Elimina account</h3>
          <p class="hint">Cancella l'account e la libreria salvata online, su tutti i dispositivi. Se vuoi tenere i dati, prima scarica un backup da <a href="#/sistema">Sistema</a>.</p>
          <div class="row"><button class="btn danger" type="button" id="del-ask">Elimina account</button></div>
          <div class="del-confirm" id="del-confirm" hidden>
            <p><b>Non si può annullare.</b> Spariscono serie, volumi, profilo e obiettivi.</p>
            <label>Scrivi <span class="mono">elimina</span> per confermare<input class="field" id="del-word" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
            <div class="row">
              <button class="btn danger del-go" type="button" id="del-go" disabled>Elimina per sempre</button>
              <button class="btn ghost" type="button" id="del-no">Annulla</button>
            </div>
            <p class="status mono" id="del-msg" role="status"></p>
          </div>
        </div>
      </div>
      </section>
    </section>`;

  const delBox = $('#del-confirm');
  $('#del-ask').addEventListener('click', () => { delBox.hidden = false; $('#del-ask').hidden = true; $('#del-word').focus(); });
  $('#del-no').addEventListener('click', () => { delBox.hidden = true; $('#del-ask').hidden = false; $('#del-word').value = ''; $('#del-go').disabled = true; });
  $('#del-word').addEventListener('input', e => { $('#del-go').disabled = e.target.value.trim().toLowerCase() !== 'elimina'; });
  $('#del-go').addEventListener('click', async () => {
    const msg = $('#del-msg'), uid = UID;
    $$('#del-confirm button').forEach(b => (b.disabled = true));
    msg.classList.remove('err'); msg.innerHTML = '<span class="cur">elimino l\'account</span>';
    try {
      await Sync.deleteAccount();
      try { localStorage.removeItem(keyFor(uid)); } catch {}
      toast('Account eliminato. Grazie di aver usato Cardinal');
    } catch (err) {
      msg.classList.add('err'); msg.textContent = err.message;
      $('#del-no').disabled = false; $('#del-go').disabled = false;
    }
  });
  $('#sync-now').addEventListener('click', () => Sync.syncNow());
  $('#sign-out').addEventListener('click', async () => { await Sync.signOut(); toast('Sei uscito dall\'account'); });
  const gAct = async (btn, fn) => {
    const msg = $('#g-msg');
    btn.disabled = true; msg.classList.remove('err'); msg.innerHTML = '<span class="cur">attendo Google</span>';
    try { await fn(); } catch (err) { msg.classList.add('err'); msg.textContent = err.message; btn.disabled = false; }
  };
  $('#g-link')?.addEventListener('click', e => gAct(e.currentTarget, () => Sync.linkGoogle()));
  $('#g-unlink')?.addEventListener('click', e => gAct(e.currentTarget, async () => {
    await Sync.unlinkGoogle(); toast('Google scollegato: entri con email e password'); renderProfile();
  }));

  $('#av-open')?.addEventListener('click', e => openAvatar(p, e.currentTarget));
  // dal profilo alla modifica: Indietro e Annulla tornano qui con la cronologia (stessa posizione)
  $('#prof-edit').addEventListener('click', () => { editFromProfile = true; });
}

/* ---------------- Modifica del profilo: pagina dedicata (#/profilo/modifica) ----------------
   Richiesta dell'utente: una pagina a parte, con i campi già scritti con i dati in uso. Si cambia anche un campo solo.
   Nome utente: uno qualunque, anche uguale a quello di altri. Tag: unico (vincolo su user_tags), ma si può cambiare. */
const defaultName = () => { const g = Sync?.state || {}; return g.name || (g.email || '').split('@')[0] || 'Lettore'; };
// arrivati dal profilo: si torna indietro nella cronologia (come il tasto Indietro), altrimenti si va al profilo
let editFromProfile = false;
const backToProfile = () => { if (editFromProfile && location.hash === '#/profilo/modifica') history.back(); else location.hash = '#/profilo'; editFromProfile = false; };

function renderProfileEdit() {
  const p = profileOf();
  view.innerHTML = `
    <section class="prof prof-edit">
      <div class="pe-top">
        <a class="btn ghost back" href="#/profilo" id="pe-back">${ICON.back}Profilo</a>
        <h1 class="h-title">Modifica profilo</h1>
      </div>
      <form class="glass prof-form" id="profile-form" novalidate>
        <div class="av-pick">
          <div id="av-preview">${avatarHTML(p)}</div>
          <label class="btn" for="av-file">${p.avatar ? 'Cambia immagine' : 'Scegli immagine'}</label>
          <input type="file" id="av-file" accept="image/*" hidden>
          <button class="btn ghost" type="button" id="av-clear" ${p.ownAvatar ? '' : 'hidden'}>Rimuovi immagine</button>
        </div>
        <div class="prof-fields">
          <div class="name-tag">
            <label>Nome utente<input class="field" id="pf-name" maxlength="24" value="${esc(p.name)}" autocomplete="nickname" aria-describedby="pf-nt-hint"></label>
            <label>Tag<span class="tag-in"><span aria-hidden="true">#</span><input class="field mono" id="pf-tag" maxlength="5" value="${esc(p.tag)}" placeholder="K7QX2" autocapitalize="characters" spellcheck="false" aria-describedby="pf-nt-hint"></span></label>
          </div>
          <p class="hint" id="pf-nt-hint">Il nome utente può essere uno qualunque, anche uguale a quello di altri. Il tag invece è solo tuo: da 3 a 5 lettere o numeri, per esempio ADMIN, e nessun altro account può usarlo.</p>
          <label>Descrizione<textarea class="field" id="pf-bio" maxlength="160" rows="3" placeholder="Cosa leggi, cosa stai cercando…">${esc(p.bio)}</textarea><small class="pf-count mono" id="pf-count">${p.bio.length}/160</small></label>
          <p class="status mono" id="pf-msg" role="status"></p>
          <div class="row">
            <button class="btn primary" type="submit">Salva</button>
            <button class="btn ghost" type="button" id="pf-cancel">Annulla</button>
          </div>
        </div>
      </form>
    </section>`;

  // avatar = solo l'immagine scelta da te; senza, si vede quella di Google (se c'è)
  let avatar = p.ownAvatar ? p.avatar : null;
  const preview = () => {
    $('#av-preview').innerHTML = avatarHTML({ ...p, avatar: avatar || Sync.state.avatar });
    $('#av-clear').hidden = !avatar;
    $('label[for="av-file"]').textContent = avatar || Sync.state.avatar ? 'Cambia immagine' : 'Scegli immagine';
  };
  $('#av-file').addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { const cut = await cropAvatar(f, $('label[for="av-file"]')); if (cut) { avatar = cut; preview(); } }
    catch { toast('Non riesco a leggere questa immagine. Prova con un JPG o un PNG.'); }
    e.target.value = '';
  });
  $('#av-clear').addEventListener('click', () => { avatar = null; preview(); });
  $('#pf-bio').addEventListener('input', e => { $('#pf-count').textContent = `${e.target.value.length}/160`; });
  $('#pf-tag').addEventListener('input', e => { e.target.value = e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); });
  $('#pf-cancel').addEventListener('click', backToProfile);
  $('#pe-back').addEventListener('click', e => { e.preventDefault(); backToProfile(); });
  $('#profile-form').addEventListener('submit', async e => {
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
    if (tag !== (DB.tag || '')) {
      const buttons = $$('#profile-form button');
      buttons.forEach(b => (b.disabled = true));
      msg.classList.remove('err'); msg.innerHTML = '<span class="cur">controllo che il tag sia libero</span>';
      try { await Sync.claimTag(tag); DB.tag = tag; }
      catch (err) { msg.classList.add('err'); msg.textContent = err.message; buttons.forEach(b => (b.disabled = false)); $('#pf-tag').focus(); return; }
    }
    DB.settings.profile = { name, bio, avatar };
    settingsTouched(); save();
    drawAccountButton();
    toast('Profilo salvato');
    backToProfile();
  });
}

/* ---------------- Ritaglio dell'immagine del profilo ----------------
   Dopo la scelta del file si apre un pannello: l'immagine riempie un quadrato, si sposta trascinando (dito o mouse,
   anche con le frecce), si ingrandisce col cursore, con la rotellina o con due dita. Si salva solo il quadrato
   visibile, 800 px JPEG (circa 100-150 KB, online con il profilo: nitida anche aperta a tutto schermo sul telefono). */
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
async function cropAvatar(file, from) {
  const { img, url } = await loadImage(file);
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) { URL.revokeObjectURL(url); throw new Error('immagine'); }
  const dlg = document.createElement('dialog');
  dlg.className = 'lst-dlg crop-dlg';
  dlg.setAttribute('aria-labelledby', 'crop-h');
  dlg.innerHTML = `
    <form class="dl-in glass" method="dialog">
      <div class="dl-head"><h2 id="crop-h">Ritaglia l'immagine</h2><button class="btn ghost dl-x" value="x" aria-label="Chiudi">${ICON.close}</button></div>
      <p class="dl-t">Trascina l'immagine per scegliere la parte da mostrare. Con <b>+</b> e <b>−</b> la ingrandisci o la rimpicciolisci.</p>
      <div class="crop-body">
        <figure class="crop-fig">
          <div class="crop-stage" tabindex="0" role="img" aria-label="Ritaglio dell'immagine: trascina o usa le frecce per spostarla">
            <img src="${url}" alt="" draggable="false">
            <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
          </div>
          <figcaption>Nel profilo</figcaption>
        </figure>
        <figure class="crop-fig" aria-hidden="true">
          <span class="crop-prev round"><img src="${url}" alt=""></span>
          <figcaption>In alto</figcaption>
        </figure>
      </div>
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
  let S = 0, base = 1, z = 1, x = 0, y = 0;
  const scale = () => base * z;
  const draw = () => {
    const W = w * scale(), H = h * scale();
    x = Math.min(0, Math.max(S - W, x)); y = Math.min(0, Math.max(S - H, y)); // il quadrato resta sempre pieno
    pic.style.width = `${W}px`; pic.style.height = `${H}px`;
    pic.style.transform = `translate(${x}px, ${y}px)`;
    zIn.value = z; zIn.style.setProperty('--p', `${((z - 1) / (ZMAX - 1)) * 100}%`);
    zOut.textContent = `${z.toFixed(1).replace('.', ',').replace(',0', '')}×`;
    $('#crop-out', dlg).disabled = z <= 1; $('#crop-in', dlg).disabled = z >= ZMAX;
    // anteprime: stesso ritaglio in proporzione, qualunque sia la loro grandezza
    for (const im of prevs) Object.assign(im.style, { width: `${W / S * 100}%`, height: `${H / S * 100}%`, left: `${x / S * 100}%`, top: `${y / S * 100}%` });
  };
  // ingrandisce tenendo fermo il punto (px, py) del quadrato
  const zoomTo = (nz, px = S / 2, py = S / 2) => {
    nz = Math.min(ZMAX, Math.max(1, nz));
    const k = nz / z; x = px - (px - x) * k; y = py - (py - y) * k; z = nz; draw();
  };
  const fit = () => {
    const old = S; S = stage.clientWidth; if (!S) return;
    base = S / Math.min(w, h);
    if (!old) { x = (S - w * base) / 2; y = (S - h * base) / 2; } else { x *= S / old; y *= S / old; }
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
      const c = document.createElement('canvas'); c.width = c.height = AV_SIZE;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
      const k = scale();
      g.drawImage(img, -x / k, -y / k, S / k, S / k, 0, 0, AV_SIZE, AV_SIZE);
      result = c.toDataURL('image/jpeg', 0.82);
      dlg.close();
    });
    dlg.addEventListener('close', () => { ro.disconnect(); URL.revokeObjectURL(url); dlg.remove(); from?.isConnected && from.focus(); resolve(result); });
    softDialog(dlg).showModal();
    ro.observe(stage);
    stage.focus({ preventScroll: true });
  });
}
