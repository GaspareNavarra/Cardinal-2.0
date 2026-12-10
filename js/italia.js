// Cardinal: edizione italiana da Wikipedia.
import { $, DAY, readJSON } from './core.js';
import { DB, signedIn } from './state.js';
import { afterPageChange, page, view } from './router.js';
import { drawShelves } from './library.js';

/* ---------------- Edizione italiana, da Wikipedia in italiano ----------------
   AniList -> Wikidata (proprietà P8731, "ID AniList del manga") -> voce di it.wikipedia -> scheda "Fumetto e animazione".
   Se ne prendono i volumi usciti in Italia, il totale previsto, editore ed etichetta, lo stato in Italia.
   La serie resta quella di AniList (stesso ID): nessun doppione. Copia locale di 7 giorni, separata dalla libreria
   (non si sincronizza: ogni dispositivo se la ricava). Le serie meno note non hanno la voce: si resta ad AniList. */
const IT_KEY = 'cardinal-italia';
const itStore = readJSON(IT_KEY) || {};
export const itOf = id => itStore[id]?.data || null;
// Quanto vale la copia: serie in corso 1 giorno (così un volume nuovo arriva presto), concluse sia in Italia sia
// su AniList 30 giorni, senza voce su Wikipedia 7 giorni (inutile richiedere ogni giorno una voce che non c'è).
function itTTL(id) {
  const d = itOf(id);
  if (!d) return 7 * DAY;
  return d.status === 'conclusa' && (DB.series[id]?.status ?? 'FINISHED') === 'FINISHED' ? 30 * DAY : DAY;
}
export const itFresh = id => !!itStore[id] && Date.now() - itStore[id].at < itTTL(id);
let itWrite = null;
function itPut(id, data) {
  itStore[id] = { at: Date.now(), data };
  if (!itWrite) itWrite = setTimeout(() => afterPageChange().then(() => {
    itWrite = null;
    try { localStorage.setItem(IT_KEY, JSON.stringify(itStore)); } catch {}
  }), 400);
}
const wikiJSON = url => fetch(url + '&format=json&origin=*').then(r => { if (!r.ok) throw new Error('Wikipedia ' + r.status); return r.json(); });
// testo di una voce di Wikipedia senza note, link e formattazione
const wikiClean = v => (v || '')
  .replace(/<ref[^>]*\/>/gi, '').replace(/<ref[\s\S]*?<\/ref>/gi, '')
  .replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
  .replace(/'{2,}/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function parseItInfobox(text) {
  for (const m of text.matchAll(/\{\{\s*fumetto e animazione/gi)) {
    let depth = 0, j = m.index;
    for (; j < text.length - 1; j++) {
      if (text[j] === '{' && text[j + 1] === '{') { depth++; j++; }
      else if (text[j] === '}' && text[j + 1] === '}') { depth--; j++; if (!depth) break; }
    }
    const f = {};
    for (const line of text.slice(m.index, j).split('\n')) {
      const p = line.match(/^\s*\|\s*([^=|]+?)\s*=\s*(.*)$/);
      if (p) f[p[1].toLowerCase()] ??= p[2];
    }
    if (!/^(manga|manhwa|manhua)/i.test(wikiClean(f.tipo))) continue; // la scheda dell'anime non serve
    const num = k => { const n = parseInt(wikiClean(f[k]), 10); return Number.isFinite(n) && n > 0 ? n : null; };
    const end = wikiClean(f['data fine in italiano']).toLowerCase();
    const status = !end ? null : /corso/.test(end) ? 'in corso' : /pausa|sospes|interrot/.test(end) ? 'in pausa' : /\d{4}/.test(end) ? 'conclusa' : null;
    // edizione italiana conclusa: spesso la voce non ripete i volumi italiani, sono quelli della serie
    const vols = num('volumi in italiano') ?? (status === 'conclusa' ? num('volumi totali in italiano') ?? num('volumi totali') ?? num('volumi') : null);
    const label = wikiClean(f['etichetta italiana']) || null, house = wikiClean(f['editore italiano']) || null;
    if (!vols && !label && !house) return null; // non (ancora) pubblicato in Italia
    return { vols, total: num('volumi totali in italiano'), label, house, status };
  }
  return null;
}
const itInflight = new Map();
// i dati italiani della serie (o null se Wikipedia non li ha); un errore di rete non si salva: si riprova
export function itFetch(id) {
  id = String(id);
  if (itInflight.has(id)) return itInflight.get(id);
  const p = (async () => {
    const q = (await wikiJSON(`https://www.wikidata.org/w/api.php?action=query&list=search&srlimit=1&srsearch=haswbstatement:P8731=${id}`)).query?.search?.[0]?.title;
    let data = null;
    if (q) {
      const page = (await wikiJSON(`https://www.wikidata.org/w/api.php?action=wbgetentities&props=sitelinks&sitefilter=itwiki&ids=${q}`)).entities?.[q]?.sitelinks?.itwiki?.title;
      if (page) {
        const text = (await wikiJSON(`https://it.wikipedia.org/w/api.php?action=parse&prop=wikitext&formatversion=2&redirects=1&section=0&page=${encodeURIComponent(page)}`)).parse?.wikitext || '';
        data = parseItInfobox(text);
        if (data) data.page = page;
      }
    }
    itPut(id, data);
    return data;
  })().finally(() => itInflight.delete(id));
  itInflight.set(id, p);
  return p;
}
// all'avvio, con calma, i dati italiani delle serie in libreria che non li hanno o li hanno vecchi
export async function refreshItalian() {
  let changed = false;
  for (const id of Object.keys(DB.series).filter(k => !itFresh(k))) {
    if (!signedIn() || !DB.series[id]) continue;
    const before = JSON.stringify(itOf(id));
    try { if (JSON.stringify(await itFetch(id)) !== before) changed = true; } catch { break; } // offline: al prossimo avvio
    await new Promise(r => setTimeout(r, 250));
  }
  if (changed && page === 'lib' && $('#shelves', view)) afterPageChange().then(() => { if (page === 'lib') drawShelves(); });
}
