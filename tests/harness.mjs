// Prove di Cardinal: server dei file, Supabase e AniList finti, Chrome.
// Niente rete vera: AniList, Wikipedia, MangaDex e immagini rispondono da qui, così le prove danno sempre lo stesso
// risultato, anche offline. Ogni prova ha il suo profilo di Chrome pulito (contesto in incognito).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const OUT = path.join(ROOT, 'tests', 'out');
export const wait = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- Novità: la chiave "versione:punti" dell'ultimo blocco ---------------- */
const newsSrc = fs.readFileSync(path.join(ROOT, 'news.js'), 'utf8');
export const { NEWS } = await import('data:text/javascript;base64,' + Buffer.from(newsSrc).toString('base64'));
export const newsKey = (n = NEWS[0]) => `${n.v}:${n.items.length}`;

/* ---------------- Server dei file dell'app ---------------- */
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
export function serve() {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (u.pathname.startsWith('/api/') || !f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ base: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

/* ---------------- Chrome ---------------- */
const CHROMES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].filter(Boolean);
export function launch() {
  const executablePath = CHROMES.find(p => fs.existsSync(p));
  if (!executablePath) throw new Error('Chrome non trovato: indicalo con la variabile CHROME');
  // su GitHub Actions (Ubuntu) la sandbox di Chrome non parte: lì si lancia senza
  return puppeteer.launch({ executablePath, headless: 'new', args: process.env.CI ? ['--no-sandbox'] : [] });
}

/* ---------------- Supabase finto ----------------
   Una sessione esiste se in localStorage c'è 'fake-uid'. Le tabelle sono vuote e accettano tutto. */
const SUPABASE = `export function createClient() {
  let cb = () => {};
  const user = () => ({ id: localStorage.getItem('fake-uid'), email: 'lettore@example.com', user_metadata: {}, identities: [{ provider: 'email', id: 'email' }] });
  let session = localStorage.getItem('fake-uid') ? { user: user() } : null;
  const empty = () => { const p = Promise.resolve({ data: [], error: null }); p.maybeSingle = () => Promise.resolve({ data: null, error: null }); p.eq = () => p; p.order = () => p; return p; };
  return {
    auth: {
      getSession: async () => ({ data: { session } }),
      onAuthStateChange(f) { cb = f; },
      signInWithPassword: async () => { localStorage.setItem('fake-uid', 'uT'); session = { user: user() }; cb('SIGNED_IN', session); return {}; },
      getUserIdentities: async () => ({ data: { identities: user().identities } }),
      refreshSession: async () => { session = { user: user() }; return { data: { session } }; },
      signOut: async () => { localStorage.removeItem('fake-uid'); session = null; cb('SIGNED_OUT', null); return {}; },
    },
    // il tag PRESO è già di un altro account (vincolo unique su user_tags)
    // il tag si ricorda come su Supabase (localStorage 'fake-tag')
    // serie online: righe in localStorage 'fake-series' (un altro dispositivo), quelle caricate finiscono anche in window.__seriesUp
    from(t) { return { select: () => { const p = t === 'series' ? Promise.resolve({ data: JSON.parse(localStorage.getItem('fake-series') || '[]'), error: null }) : empty(); if (t === 'user_tags') { const tag = localStorage.getItem('fake-tag'); p.maybeSingle = () => Promise.resolve({ data: tag ? { tag } : null, error: null }); p.eq = () => p; } return p; },
      upsert: async row => { if (t === 'series') { const rows = JSON.parse(localStorage.getItem('fake-series') || '[]'); for (const r of [].concat(row)) { (window.__seriesUp ||= []).push(r); const i = rows.findIndex(x => x.id === r.id); if (i >= 0) rows[i] = r; else rows.push(r); } localStorage.setItem('fake-series', JSON.stringify(rows)); return { error: null }; }
        if (t !== 'user_tags') return { error: null }; if (row?.tag === 'PRESO') return { error: { code: '23505', message: 'duplicate key' } }; localStorage.setItem('fake-tag', row.tag); return { error: null }; }, insert: async row => { if (t === 'client_errors') (window.__errorsUp ||= []).push(...[].concat(row)); if (t === 'user_tags') localStorage.setItem('fake-tag', row.tag); return { error: null }; }, delete() { return { eq: async () => ({ error: null }) }; } }; },
    rpc: async () => ({ data: null, error: null }),
    // Storage: il file caricato diventa un data URL (l'indirizzo "pubblico"); window.__uploads tiene i percorsi
    storage: { from: () => ({
      upload: async (path, blob) => { const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
        (window.__files ||= {})[path] = url; (window.__uploads ||= []).push(path); return { data: { path }, error: null }; },
      getPublicUrl: path => ({ data: { publicUrl: (window.__files || {})[path] } }),
      remove: async () => ({ error: null }), list: async () => ({ data: [], error: null }) }) },
  };
}`;

/* ---------------- AniList finto ---------------- */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
export const IMG = 'https://img.cardinal.test/cover.png';
export const media = (id, title, volumes, more = {}) => ({
  id, isAdult: false, title: { romaji: title, english: title, native: null }, format: 'MANGA', status: volumes ? 'FINISHED' : 'RELEASING',
  volumes, chapters: null, startDate: { year: 2000 }, coverImage: { large: IMG, extraLarge: IMG, color: '#8a5cf0' }, ...more,
});
export const CATALOG = [
  media(30002, 'Berserk', null, { genres: ['Action', 'Drama', 'Fantasy', 'Horror'] }),
  media(30642, 'Vagabond', 37, { genres: ['Action', 'Adventure', 'Drama'] }),
  media(87216, 'Frieren', null, { genres: ['Adventure', 'Drama', 'Fantasy'] }),
  media(105778, 'Chainsaw Man', null, { genres: ['Action', 'Comedy', 'Horror'] }),
  media(30001, 'Monster', 18, { genres: ['Drama', 'Mystery', 'Psychological'] }),
];
function anilist(body) {
  const { query = '', variables = {} } = JSON.parse(body || '{}');
  if (/Media\(id/.test(query)) {
    const m = CATALOG.find(x => x.id === Number(variables.id)) || media(Number(variables.id), `Serie ${variables.id}`, 10);
    return { Media: { ...m, endDate: { year: null }, description: 'Trama di prova.', genres: m.genres || [], averageScore: 80, siteUrl: 'https://anilist.co',
      staff: { edges: [{ role: 'Story & Art', node: { name: { full: 'Autore Di Prova' } } }] },
      recommendations: { nodes: CATALOG.filter(x => x.id !== m.id).map(x => ({ mediaRecommendation: { ...x, type: 'MANGA' } })) } } };
  }
  if (/staff\(search/.test(query)) return { Page: { staff: [] } };
  const q = String(variables.q || '').toLowerCase();
  return { Page: { media: q ? CATALOG.filter(x => x.title.romaji.toLowerCase().includes(q)) : CATALOG } };
}

/* ---------------- Pagina ----------------
   seed: serie della libreria ({ id: serie }); signedIn: con account; news: 'seen' (ultima vista), null (mai viste)
   o una chiave a scelta; settings: impostazioni salvate. Il seme si scrive solo al primo caricamento. */
export async function openPage(browser, base, { width = 390, height = 844, seed = {}, signedIn = true, news = 'seen', settings = {}, boot = false } = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  await p.setBypassServiceWorker(true);
  await p.setViewport({ width, height, isMobile: width < 600, hasTouch: width < 600 });
  await p.setRequestInterception(true);
  p.on('request', r => {
    const u = r.url();
    if (u.startsWith(base)) return r.continue();
    if (u.includes('/npm/@supabase')) return r.respond({ status: 200, contentType: 'application/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: SUPABASE });
    if (u.startsWith('https://graphql.anilist.co')) {
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' } });
      return r.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: anilist(r.postData()) }) });
    }
    if (/\.(png|jpe?g|webp|gif)(\?|$)/i.test(u) || u.startsWith(IMG)) return r.respond({ status: 200, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: PNG });
    return r.respond({ status: 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
  });
  const newsValue = news === 'seen' ? newsKey() : news;
  await p.evaluateOnNewDocument((cfg) => {
    try { if (!cfg.boot) sessionStorage.setItem('cardinal-boot', '1'); } catch {}
    if (localStorage.getItem('test-seeded')) return;
    localStorage.setItem('test-seeded', '1');
    if (cfg.news != null) localStorage.setItem('cardinal-news', cfg.news);
    if (cfg.signedIn) {
      localStorage.setItem('fake-uid', 'uT');
      localStorage.setItem('cardinal-auth', '{}');
      localStorage.setItem('cardinal-v1:uT', JSON.stringify({ series: cfg.seed, settings: cfg.settings, deleted: {}, settingsAt: 1 }));
    }
  }, { seed, settings, signedIn, news: newsValue, boot });
  const go = async hash => { await p.goto(base + hash, { waitUntil: 'domcontentloaded' }); };
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('cardinal-v1:uT')));
  const close = () => ctx.close();
  return { p, errors, go, db, close };
}

/* serie per il seme della libreria */
export const series = (id, title, owned, total, more = {}) => ({
  id, titleEnglish: title, titleRomaji: title, format: 'MANGA', status: total ? 'FINISHED' : 'RELEASING', apiVolumes: total, owned, read: [],
  color: '#556677', cover: IMG, thumb: IMG, addedAt: Date.now(), updatedAt: Date.now(), ...more,
});
export const range = n => Array.from({ length: n }, (_, i) => i + 1);

/* tocco come un dito: porta l'elemento al centro dello schermo (testata e menu fissi non lo coprono) e poi lo tocca */
export async function tap(p, sel) {
  await p.$eval(sel, e => e.scrollIntoView({ block: 'center', behavior: 'instant' }));
  await wait(120);
  await p.click(sel);
}
/* testo con gli spazi normali (i prezzi usano lo spazio che non va a capo) */
export const plain = s => String(s).replace(/[  ]/g, ' ');
