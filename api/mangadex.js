// Funzione di Vercel: trova su MangaDex la serie che corrisponde a un ID AniList e ne elenca le copertine per volume.
// MangaDex non risponde alle chiamate fatte direttamente dal browser di un altro sito, quindi passano da qui.
// GET /api/mangadex?al=<id AniList>&t=<titolo romaji>&e=<titolo inglese>
// -> { id, covers: { "1": "file.jpg", ... }, locales: { "1": "ja", ... },
//      variants: { "1": [{ f: "file.jpg", l: "ja" }, ...] } }  (tutte le copertine del volume, la scelta per prima)
//    oppure { id: null }
const { allow } = require('./_limit.js');
const API = 'https://api.mangadex.org';
const UA = 'Cardinal/1.0 (+https://cardinal-system.vercel.app)';
const PREF = ['it', 'ja', 'en']; // copertina italiana se c'è, poi l'originale giapponese, poi l'inglese

const get = async path => {
  const r = await fetch(API + path, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!r.ok) throw new Error(`MangaDex ${r.status}`);
  return r.json();
};

async function findManga(al, titles) {
  for (const t of titles) {
    const q = new URLSearchParams({ title: t, limit: '20' });
    ['safe', 'suggestive', 'erotica'].forEach(c => q.append('contentRating[]', c));
    const { data = [] } = await get(`/manga?${q}`);
    const hit = data.find(m => String(m.attributes?.links?.al || '') === al);
    if (hit) return hit.id;
  }
  return null;
}

async function coversOf(id) {
  const all = [];
  for (let offset = 0; offset < 500; offset += 100) {
    const q = new URLSearchParams({ 'manga[]': id, limit: '100', offset: String(offset) });
    const page = await get(`/cover?${q}`);
    all.push(...(page.data || []));
    if (offset + 100 >= (page.total || 0)) break;
  }
  const covers = {}, locales = {}, variants = {};
  const rank = l => { const i = PREF.indexOf(l); return i < 0 ? PREF.length : i; };
  for (const c of all) {
    const v = String(c.attributes?.volume ?? '').trim();
    if (!/^\d{1,4}$/.test(v) || Number(v) < 1) continue; // solo volumi interi
    const n = String(Number(v));
    (variants[n] ||= []).push({ f: c.attributes.fileName, l: c.attributes.locale || '' });
  }
  for (const [n, list] of Object.entries(variants)) {
    list.sort((a, b) => rank(a.l) - rank(b.l)); // stabile: a parità di lingua resta l'ordine di MangaDex
    covers[n] = list[0].f; locales[n] = list[0].l;
  }
  return { covers, locales, variants };
}

module.exports = async (req, res) => {
  if (!allow(req, res, 'mangadex', 60)) return;
  const { al = '', t = '', e = '' } = req.query || {};
  if (!/^\d{1,9}$/.test(al)) { res.status(400).json({ error: 'al non valido' }); return; }
  const titles = [...new Set([t, e].map(x => String(x).trim().slice(0, 200)).filter(Boolean))];
  try {
    const id = titles.length ? await findManga(al, titles) : null;
    const out = id ? { id, ...(await coversOf(id)) } : { id: null };
    // la risposta resta in cache sulla rete di Vercel: le stesse serie non richiamano MangaDex
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=604800, stale-while-revalidate=86400');
    res.status(200).json(out);
  } catch (err) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(502).json({ error: String(err.message || err) });
  }
};
