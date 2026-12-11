// Cardinal: console nascosta (sul computer si apre con "/"). Richiesta dell'utente: interazioni anche fini a se
// stesse, per dare carattere all'app. Comandi in italiano; frecce su/giù per la cronologia, Tab completa.
import { $, esc, PRESETS } from './core.js';
import { DB, save, settingsTouched, signedIn } from './state.js';
import { titleOf, totalOf } from './util.js';
import { NSFW, cleanList } from './nsfw.js';
import { applySettings } from './ui.js';
import { medalOf } from './library.js';
import { libStats, nearestGoals, readerLevel } from './achievements.js';
import { profileOf } from './profile.js';

const PAGES = { libreria: '#/', cerca: '#/cerca', liste: '#/liste', sistema: '#/sistema', profilo: '#/profilo', novita: '#/novita', mancanti: '#/liste/mancanti', dacomprare: '#/liste/dacomprare' };
const history = [];
let box = null;

const CMDS = {
  aiuto: ['l\'elenco dei comandi', () => Object.entries(CMDS).map(([k, [d]]) => `<span class="c-k">${k}</span> ${d}`).join('\n')],
  stato: ['la libreria in numeri', () => {
    const s = libStats(), lv = readerLevel();
    return [`serie      ${s.series}`, `volumi     ${s.vols}`, `letti      ${s.readOwned} (${s.vols ? Math.round(s.readOwned / s.vols * 100) : 0}%)`,
      `oro        ${s.complete - s.plat}`, `platino    ${s.plat}`, `livello    ${lv.L}, ${esc(lv.rank)} (${lv.points} punti)`].join('\n');
  }],
  colore: ['cambia il colore di sistema: colore ambra, colore #5ce1e6', a => {
    if (!a) return `colori: ${PRESETS.map(p => p.name.toLowerCase()).join(', ')}, oppure un codice come #9d8cff`;
    if (NSFW) return '<span class="c-err">nella modalità +18 il colore resta rosso</span>';
    const p = PRESETS.find(x => x.name.toLowerCase() === a.toLowerCase());
    const hex = p ? p.hex : /^#?[0-9a-f]{6}$/i.test(a) ? `#${a.replace('#', '')}`.toUpperCase() : null;
    if (!hex) return `<span class="c-err">colore sconosciuto: ${esc(a)}</span>`;
    DB.settings.accent = hex; settingsTouched(); save(); applySettings();
    return `colore di sistema: <span style="color:${hex}">${hex}</span>`;
  }],
  vai: ['apre una pagina: vai liste', a => {
    const h = PAGES[(a || '').toLowerCase().replace('à', 'a')];
    if (!h) return `pagine: ${Object.keys(PAGES).join(', ')}`;
    location.hash = h; return `apro ${esc(a)}…`;
  }],
  casuale: ['apre una serie a caso della tua libreria', () => {
    const l = cleanList().filter(s => s.owned?.length); if (!l.length) return 'la libreria è vuota';
    const s = l[(Math.random() * l.length) | 0]; location.hash = `#/manga/${s.id}`;
    return `estratta: ${esc(titleOf(s))}`;
  }],
  leggi: ['cosa leggere adesso', () => {
    const l = cleanList().map(s => { const rd = new Set(s.read || []); const nx = (s.owned || []).find(n => !rd.has(n)); return nx ? { s, nx, left: s.owned.filter(n => !rd.has(n)).length } : null; }).filter(Boolean);
    if (!l.length) return 'niente arretrati: hai letto tutto quello che hai';
    l.sort((a, b) => a.left - b.left);
    return l.slice(0, 5).map(x => `${esc(titleOf(x.s))}: volume ${x.nx}${x.left > 1 ? ` (${x.left} da leggere)` : ''}`).join('\n');
  }],
  mancanti: ['le serie più vicine all\'oro', () => {
    const l = cleanList().filter(s => s.owned?.length && !medalOf(s) && totalOf(s)).map(s => ({ s, m: totalOf(s) - new Set(s.owned.filter(n => n <= totalOf(s))).size })).sort((a, b) => a.m - b.m);
    return l.length ? l.slice(0, 5).map(x => `${esc(titleOf(x.s))}: ${x.m === 1 ? 'manca 1 volume' : `mancano ${x.m} volumi`}`).join('\n') : 'nessuna serie da completare';
  }],
  obiettivi: ['i prossimi traguardi', () => {
    const g = nearestGoals(4); if (!g.length) return 'nessun traguardo in vista';
    return g.map(x => `${esc(x.name)}  ${Math.min(x.v, x.goal)}/${x.goal}  +${x.pts}`).join('\n');
  }],
  chi: ['chi sei', () => { const p = profileOf(); return `${esc(p.name)}${p.tag ? ` #${esc(p.tag)}` : ''}${p.bio ? `\n${esc(p.bio)}` : ''}`; }],
  ora: ['data e ora del sistema', () => new Date().toLocaleString('it-IT', { dateStyle: 'full', timeStyle: 'medium' })],
  pulisci: ['svuota lo schermo', () => { $('.c-out', box).innerHTML = ''; return null; }],
  esci: ['chiude la console', () => { close(); return null; }],
};
const SECRET = {
  sudo: () => '<span class="c-err">permesso negato: solo l\'amministratore della Grande Biblioteca può farlo</span>',
  ciao: () => `ciao, ${esc(profileOf().name)}. Cardinal è in ascolto.`,
  rm: () => '<span class="c-err">nessun volume è stato maltrattato</span>',
  cardinal: () => 'sistema di gestione della biblioteca: tutti i processi sono attivi',
};

function run(line) {
  const [cmd, ...rest] = line.trim().split(/\s+/), arg = rest.join(' ');
  const k = (cmd || '').toLowerCase();
  if (!k) return null;
  if (CMDS[k]) return CMDS[k][1](arg);
  if (SECRET[k]) return SECRET[k](arg);
  return `<span class="c-err">comando sconosciuto: ${esc(cmd)}</span>. Scrivi <span class="c-k">aiuto</span>.`;
}
function print(html, cls = '') {
  const out = $('.c-out', box);
  const p = document.createElement('pre'); p.className = cls; p.innerHTML = html;
  out.append(p); out.scrollTop = out.scrollHeight;
}
function close() {
  if (!box) return;
  const b = box; box = null;
  b.classList.remove('on');
  setTimeout(() => b.remove(), 260);
  removeEventListener('pointerdown', outside, true);
}
const outside = e => { if (box && !box.contains(e.target)) close(); };

export function openConsole() {
  if (!signedIn()) return;
  if (box) { $('input', box).focus(); return; }
  box = document.createElement('div');
  box.className = 'c-box glass'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Console di Cardinal');
  box.innerHTML = `<div class="c-out" role="log" aria-live="polite"></div>
    <form class="c-line"><label for="c-in" class="c-ps mono">cardinal@biblioteca:~$</label><input id="c-in" class="mono" autocomplete="off" spellcheck="false" autocapitalize="off"></form>`;
  document.body.append(box);
  requestAnimationFrame(() => box?.classList.add('on'));
  print(`Cardinal, console di sistema. Scrivi <span class="c-k">aiuto</span> per i comandi, Esc per chiudere.`, 'c-dim');
  const input = $('input', box);
  let hi = 0;
  $('form', box).addEventListener('submit', e => {
    e.preventDefault();
    const line = input.value; input.value = '';
    if (!line.trim()) return;
    history.push(line); hi = history.length;
    print(`<span class="c-ps">$</span> ${esc(line)}`, 'c-cmd');
    const out = run(line);
    if (out != null && box) print(out);
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowUp' && history.length) { e.preventDefault(); hi = Math.max(0, hi - 1); input.value = history[hi]; }
    else if (e.key === 'ArrowDown' && history.length) { e.preventDefault(); hi = Math.min(history.length, hi + 1); input.value = history[hi] || ''; }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const v = input.value.toLowerCase(), m = Object.keys(CMDS).filter(k => k.startsWith(v));
      if (m.length === 1) input.value = m[0] + ' '; else if (m.length) print(m.join('  '), 'c-dim');
    }
  });
  addEventListener('pointerdown', outside, true);
  input.focus();
}
