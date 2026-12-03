// Incrementa CACHE a ogni modifica dei file dell'app, altrimenti l'iPhone tiene la versione vecchia.
const CACHE = 'cardinal-v36';
const RUNTIME = 'cardinal-runtime';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'sync.js', 'config.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== RUNTIME).map(k => caches.delete(k)))));
  self.clients.claim();
});

// App: cache-first. Copertine AniList e Google Fonts: salvate al primo uso, così la libreria si vede anche offline.
// Le chiamate GraphQL ad AniList sono POST e passano sempre dalla rete.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;
  // Supabase (dati e accesso) passa sempre dalla rete: mai dalla cache
  if (url.includes('.supabase.co')) return;
  // cdn.jsdelivr.net: la libreria di Supabase, così l'app si apre anche offline
  // /api/mdcover: le copertine dei volumi da MangaDex (non cambiano mai)
  const runtime = /\/api\/mdcover|s4\.anilist\.co|cdn\.jsdelivr\.net|fonts\.(googleapis|gstatic)\.com/.test(url);
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (runtime && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      caches.open(RUNTIME).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
