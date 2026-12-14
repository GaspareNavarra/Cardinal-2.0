// Funzione di Vercel: dal codice ISBN di un volume ricava numero del volume, autori ed eventualmente il nome della serie.
// Fonti: il catalogo delle biblioteche italiane (OPAC SBN, ICCU), che conosce quasi tutti i volumi italiani;
// se non lo trova, Open Library. Nessuna delle due risponde al browser di un altro sito, quindi si passa da qui.
// GET /api/isbn?isbn=<13 cifre>
// -> { isbn, found: true, source: 'sbn'|'openlibrary', title, series, volume, authors: [..], publisher, year }
//    oppure { isbn, found: false }
// La serie vera (ID AniList) la sceglie l'app: SBN di solito scrive solo "10: Cuore di cane / Tatsuki Fujimoto".
const { allow } = require('./_limit.js');
const UA = 'Cardinal/1.0 (+https://cardinal-system.vercel.app)';
const TIMEOUT = 8000;

const validIsbn = s => {
  if (!/^97[89]\d{10}$/.test(s)) return false;
  const sum = [...s.slice(0, 12)].reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === Number(s[12]);
};

const getJSON = async url => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT) });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json();
};

// "Fujimoto, Tatsuki" -> "Tatsuki Fujimoto"
const flipName = n => {
  const m = String(n || '').match(/^\s*([^,]+),\s*([^,]+?)\s*$/);
  return (m ? `${m[2]} ${m[1]}` : String(n || '')).replace(/\s+/g, ' ').trim();
};

const ROLE = /^[\s[(]*(?:storia|storie|testi|testo|soggetto|sceneggiatura|disegni|disegno|illustrazioni|opera\s+originale|original\s+story|story|art|artwork|di|by|e|and|&)\b[\s:.,&\])]*/i;
// "storia e disegni Gege Akutami ; traduzione di X" -> ["Gege Akutami"]
function namesFrom(resp) {
  const out = [];
  for (let part of String(resp || '').split(/\s*;\s*/)) {
    if (/tradu|adatta|letter|a cura|cura di|revision|curat|editing|translat/i.test(part)) continue;
    for (const raw of part.split(/\s*(?:,| e | & | and )\s*/)) {
      let n = raw;
      for (let i = 0; i < 6 && ROLE.test(n); i++) n = n.replace(ROLE, '');
      const clean = n.replace(/[[\]()]/g, '').trim();
      if (clean.length >= 3 && /\p{L}/u.test(clean) && clean.split(/\s+/).length <= 5) out.push(clean);
    }
  }
  return out;
}

// "10: Cuore di cane" -> { volume: 10 }; "Vol.4 My Hero Academia" -> { volume: 4, series: 'My Hero Academia' };
// "Chainsaw Man, Vol. 1" -> { series: 'Chainsaw Man', volume: 1 }; "ONE PIECE 1" -> { series: 'ONE PIECE', volume: 1 }
function parseTitle(head) {
  const t = String(head || '').replace(/\s+/g, ' ').trim();
  let m = t.match(/^(?:vol(?:ume)?\.?\s*|n\.\s*|#\s*)?(\d{1,3})\s*(?:[:.\-–]\s*(.*)|\s+(.*)|$)/i);
  // "7 Seeds 3": il numero in testa fa parte del titolo, il volume è quello in fondo
  if (m && m[3] && /\s\d{1,3}$/.test(t)) m = null;
  if (m) {
    const rest = (m[2] ?? m[3] ?? '').trim();
    // "Vol.4 My Hero Academia": quello che segue il numero senza i due punti è il nome della serie
    return { volume: Number(m[1]), series: m[3] && !m[2] ? rest || null : null };
  }
  m = t.match(/^(.*?)[\s.,:;\-–]+(?:vol(?:ume)?\.?|n\.|#)\s*(\d{1,3})\b/i);
  if (m) return { series: m[1].trim() || null, volume: Number(m[2]) };
  m = t.match(/^(.*?\S)[\s.,]+(\d{1,3})$/);
  if (m) return { series: m[1].trim(), volume: Number(m[2]) };
  return { series: t || null, volume: null };
}

// il valore più frequente (a pari merito il primo)
const most = list => {
  const n = new Map();
  for (const v of list) if (v != null && v !== '') n.set(v, (n.get(v) || 0) + 1);
  let best = null, top = 0;
  for (const [v, c] of n) if (c > top) { best = v; top = c; }
  return best;
};
// "Modena : Planet Manga, ©2022" -> 2022
const yearOf = s => { const m = String(s || '').match(/(?:©|\b)(19[5-9]\d|20\d\d)\b/); return m ? Number(m[1]) : null; };
const uniqNames = list => {
  const seen = new Set();
  return list.filter(n => { const k = n.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).sort().join(' '); if (seen.has(k)) return false; seen.add(k); return true; });
};

async function fromSbn(isbn) {
  const d = await getJSON(`https://opac.sbn.it/opacmobilegw/search.json?isbn=${isbn}&rows=10`);
  const recs = (d.briefRecords || []).filter(r => /testo a stampa/i.test(r.tipo || 'testo a stampa'));
  if (!recs.length) return null;
  const parsed = recs.map(r => {
    const [head, ...resp] = String(r.titolo || '').split(' / ');
    return { ...parseTitle(head), head: head.trim(), authors: [...(r.autorePrincipale ? [flipName(r.autorePrincipale)] : []), ...namesFrom(resp.join(' / '))] };
  });
  const pub = String(recs[0].pubblicazione || '').match(/:\s*([^,]+?)\s*(?:,|$)/);
  return {
    source: 'sbn',
    title: parsed[0].head || null,
    series: parsed.map(p => p.series).find(Boolean) || null,
    volume: most(parsed.map(p => p.volume)),
    authors: uniqNames(parsed.flatMap(p => p.authors)).slice(0, 4),
    publisher: pub ? pub[1].replace(/[[\]]/g, '') : null,
    year: yearOf(recs[0].pubblicazione),
  };
}

async function fromOpenLibrary(isbn) {
  const d = await getJSON(`https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`);
  const b = d[`ISBN:${isbn}`];
  if (!b) return null;
  const p = parseTitle(b.title);
  return {
    source: 'openlibrary',
    title: [b.title, b.subtitle].filter(Boolean).join(': '),
    series: p.series,
    volume: p.volume,
    authors: uniqNames((b.authors || []).map(a => flipName(a.name))).slice(0, 4),
    publisher: b.publishers?.[0]?.name || null,
    year: yearOf(b.publish_date),
  };
}

module.exports = async (req, res) => {
  if (!allow(req, res, 'isbn', 30)) return; // 30 scansioni al minuto: più di quante ne faccia una persona
  const isbn = String(req.query?.isbn || '').replace(/[^\dX]/gi, '');
  if (!validIsbn(isbn)) { res.status(400).json({ error: 'ISBN non valido' }); return; }
  let info = null, failed = 0;
  for (const source of [fromSbn, fromOpenLibrary]) {
    try { info = await source(isbn); } catch { failed++; }
    if (info) break;
  }
  if (!info && failed === 2) { res.status(502).json({ error: 'Cataloghi non raggiungibili' }); return; }
  // i dati di un ISBN non cambiano: Vercel tiene la risposta, così il catalogo riceve poche richieste
  res.setHeader('Cache-Control', info ? 'public, max-age=86400, s-maxage=2592000' : 'public, max-age=3600, s-maxage=86400');
  res.status(200).json(info ? { isbn, found: true, ...info } : { isbn, found: false });
};

module.exports._test = { parseTitle, namesFrom, flipName, validIsbn };
