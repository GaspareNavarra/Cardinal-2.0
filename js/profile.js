// Cardinal: profilo, medaglie e obiettivi.
import { $, $$, esc } from './core.js';
import { DB, Sync, UID, keyFor, persist, save, settingsTouched } from './state.js';
import { titleOf, totalOf, volWord } from './util.js';
import { cleanList } from './nsfw.js';
import { ICON, special, toast } from './ui.js';
import { fadeSwap, view } from './router.js';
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
  return {
    series: list.length, owned, readOwned, toRead: owned - readOwned, complete, gaps,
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
function statsHTML() {
  const x = readingStats();
  if (!x.series) return '';
  const pct = x.owned ? Math.round(x.readOwned / x.owned * 100) : 0;
  const mMax = Math.max(...x.months.map(b => b.n), 1), added = x.months.reduce((a, b) => a + b.n, 0);
  return `
    <section class="prof-num" aria-labelledby="num-h">
      <div class="sec-head"><h2 class="h-sec" id="num-h">Statistiche</h2><p class="sub">La libreria in numeri</p></div>
      <div class="st-grid">
        <article class="st-card glass">
          <h3 class="h-sub">Lettura</h3>
          <p class="st-hero"><b class="mono">${pct}%</b><span>dei volumi che hai è letto</span></p>
          <span class="st-track big" aria-hidden="true"><i style="width:${pct}%"></i></span>
          <p class="st-note">${x.readOwned} letti su ${x.owned}. ${x.toRead ? `Da leggere: <b>${x.toRead} ${volWord(x.toRead)}</b>.` : 'Nessun volume da leggere.'}</p>
        </article>
        <article class="st-card glass">
          <h3 class="h-sub">Serie</h3>
          <dl class="st-dl">
            <div><dt>Complete</dt><dd class="mono">${x.complete}</dd></div>
            <div><dt>A un passo</dt><dd class="mono">${x.nearAll}</dd></div>
            <div><dt>Con buchi</dt><dd class="mono">${x.gaps}</dd></div>
          </dl>
          <p class="st-note">A un passo: mancano al massimo 3 volumi. Con buchi: manca qualche volume prima dell'ultimo che hai.</p>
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
        ${added ? `<article class="st-card glass st-wide">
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

export let profileEditing = false;
export function setProfileEditing(v) { profileEditing = v; }
const fmtDate = ts => new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });

function avatarHTML(p) {
  return `<figure class="holo prof-av">
    <span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span>
    ${p.avatar ? `<img src="${esc(p.avatar)}" alt="Immagine del profilo" referrerpolicy="no-referrer">` : `<span class="av-initial" aria-hidden="true">${esc((p.name[0] || '?').toUpperCase())}</span>`}
  </figure>`;
}

export function renderProfile() {
  const fresh = checkAchievements();
  if (fresh.length) { persist(); Sync?.schedule(); announce(fresh); }
  const p = profileOf(), st = libStats(), got = DB.settings.achievements || {}, ss = Sync.state;
  const unlocked = ACHIEVEMENTS.filter(x => got[x.id]).length;
  const prov = ss.providers || [], hasGoogle = prov.includes('google'), hasEmail = prov.includes('email') || !prov.length;

  const head = profileEditing ? `
    <form class="prof-head prof-form glass" id="profile-form">
      <div class="av-pick">
        <div id="av-preview">${avatarHTML(p)}</div>
        <label class="btn" for="av-file">Scegli immagine</label>
        <input type="file" id="av-file" accept="image/*" hidden>
        <button class="btn ghost" type="button" id="av-clear" ${p.ownAvatar ? '' : 'hidden'}>Rimuovi immagine</button>
      </div>
      <div class="prof-fields">
        <div class="name-tag">
          <label>Nome utente<input class="field" id="pf-name" maxlength="24" required value="${esc(p.custom ? p.name : '')}" placeholder="${esc(p.name)}" autocomplete="nickname"></label>
          <label>Tag<span class="tag-in"><span aria-hidden="true">#</span><input class="field mono" id="pf-tag" maxlength="5" value="${esc(p.tag)}" placeholder="${p.tag ? esc(p.tag) : 'K7QX2'}" autocapitalize="characters" spellcheck="false"></span></label>
        </div>
        <p class="hint pf-tag-hint">Il tag è solo tuo: nessun altro account può usarlo. Il nome utente invece può essere uguale a quello di altri.</p>

        <label>Descrizione<textarea class="field" id="pf-bio" maxlength="160" rows="3" placeholder="Cosa leggi, cosa stai cercando…">${esc(p.bio)}</textarea><small class="pf-count mono" id="pf-count">${p.bio.length}/160</small></label>
        <p class="status mono" id="pf-msg" role="status"></p>
        <div class="row">
          <button class="btn primary" type="submit">Salva profilo</button>
          <button class="btn ghost" type="button" id="pf-cancel">Annulla</button>
        </div>
      </div>
    </form>` : `
    <div class="prof-head">
      ${avatarHTML(p)}
      <div class="prof-id">
        <h1 class="prof-name">${esc(p.name)}${p.tag ? `<span class="prof-tag mono">#${esc(p.tag)}</span>` : ''}</h1>
        <p class="prof-bio ${p.bio ? '' : 'is-empty'}">${p.bio ? esc(p.bio) : 'Nessuna descrizione. Aggiungila con Modifica profilo.'}</p>
        <button class="btn" type="button" id="prof-edit">Modifica profilo</button>
      </div>
    </div>`;

  view.innerHTML = `
    <section class="prof">
      ${head}
      <dl class="facts prof-stats">
        <div><dt>Volumi</dt><dd class="mono">${st.vols}</dd></div>
        <div><dt>Letti</dt><dd class="mono">${st.read}</dd></div>
        <div><dt>Serie</dt><dd class="mono">${st.series}</dd></div>
        <div><dt>Oro</dt><dd class="stat-medal">${medalHTML('au', 'mini')}<span class="mono">${st.complete - st.plat}</span></dd></div>
        <div><dt>Platino</dt><dd class="stat-medal">${medalHTML('pt', 'mini')}<span class="mono">${st.plat}</span></dd></div>
        <div><dt>Obiettivi</dt><dd class="mono">${unlocked}/${ACHIEVEMENTS.length}</dd></div>
      </dl>
      ${statsHTML()}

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

      <section class="glass acct-card" aria-labelledby="acct-h">
        <h2 class="h-sec" id="acct-h">Account</h2>
        <p>Sei dentro come <b>${esc(ss.email)}</b>. La libreria si salva online da sola.</p>
        <p class="status mono ${ss.status === 'error' ? 'err' : ''}" id="acct-status" role="status">${savedText(ss)}</p>
        <div class="row">
          <button class="btn" type="button" id="sync-now" ${ss.status === 'syncing' ? 'disabled' : ''}>Salva ora</button>
          <button class="btn danger" type="button" id="sign-out">Esci dall'account</button>
        </div>
        <p class="hint">Esci solo da questo dispositivo. Rientrando, ritrovi tutto com'era.</p>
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
        <p class="hint acct-legal"><a href="privacy.html">Privacy e condizioni d'uso</a></p>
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

  if (!profileEditing) {
    $('#prof-edit').addEventListener('click', () => { profileEditing = true; fadeSwap(view, () => { renderProfile(); $('#pf-name')?.focus(); }); });
    return;
  }

  // avatar = solo l'immagine scelta da te; senza, si vede quella di Google (se c'è)
  let avatar = p.ownAvatar ? p.avatar : null;
  const preview = () => { $('#av-preview').innerHTML = avatarHTML({ ...p, avatar: avatar || Sync.state.avatar }); $('#av-clear').hidden = !avatar; };
  $('#av-file').addEventListener('change', async e => {
    const f = e.target.files?.[0]; if (!f) return;
    try { avatar = await toAvatar(f); preview(); }
    catch { toast('Non riesco a leggere questa immagine. Prova con un JPG o un PNG.'); }
    e.target.value = '';
  });
  $('#av-clear').addEventListener('click', () => { avatar = null; preview(); });
  $('#pf-bio').addEventListener('input', e => { $('#pf-count').textContent = `${e.target.value.length}/160`; });
  $('#pf-tag').addEventListener('input', e => { e.target.value = e.target.value.replace(/[^a-z0-9]/gi, '').toUpperCase(); });
  $('#pf-cancel').addEventListener('click', () => { profileEditing = false; fadeSwap(view, renderProfile); });
  $('#profile-form').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#pf-name').value.trim().replace(/\s+/g, ' ');
    const tag = $('#pf-tag').value.trim().toUpperCase();
    const bio = $('#pf-bio').value.trim().slice(0, 160);
    const msg = $('#pf-msg');
    msg.classList.add('err');
    if (name.length < 2) { msg.textContent = 'Il nome utente deve avere almeno 2 caratteri.'; $('#pf-name').focus(); return; }
    if (!/^[A-Z0-9]{3,5}$/.test(tag)) { msg.textContent = 'Il tag va da 3 a 5 lettere o numeri, per esempio ITA o 2077.'; $('#pf-tag').focus(); return; }
    if (tag !== (DB.tag || '')) {
      const buttons = $$('#profile-form button');
      buttons.forEach(b => (b.disabled = true));
      msg.classList.remove('err'); msg.innerHTML = '<span class="cur">controllo che il tag sia libero</span>';
      try { await Sync.claimTag(tag); DB.tag = tag; }
      catch (err) { msg.classList.add('err'); msg.textContent = err.message; buttons.forEach(b => (b.disabled = false)); $('#pf-tag').focus(); return; }
    }
    DB.settings.profile = { name, bio, avatar };
    settingsTouched(); save();
    profileEditing = false;
    renderProfile(); drawAccountButton();
    toast('Profilo salvato');
  });
}

// Immagine del profilo: ritaglio quadrato al centro, 256 px, JPEG (circa 20-40 KB, si salva online con il profilo)
function toAvatar(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('immagine')); };
    img.src = url;
  });
}
