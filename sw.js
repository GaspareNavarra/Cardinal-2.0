// Incrementa CACHE a ogni modifica dei file dell'app: è così che l'app installata sa che c'è un aggiornamento
// (chiede di riavviare con un pannello, vedi showUpdate in app.js). Le novità per l'utente stanno in news.js.
const CACHE = 'cardinal-v116';
const RUNTIME = 'cardinal-runtime';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'js/account.js', 'js/anilist.js', 'js/boot.js', 'js/core.js', 'js/detail.js', 'js/italia.js', 'js/library.js', 'js/lists.js', 'js/mangadex.js', 'js/nsfw.js', 'js/profile.js', 'js/router.js', 'js/scanner.js', 'js/search.js', 'js/series.js', 'js/settings.js', 'js/stats.js', 'js/achievements.js', 'js/fx.js', 'js/console.js', 'js/peek.js', 'js/card.js', 'js/year.js', 'js/wrapped.js', 'js/history.js', 'js/merge.js', 'js/errors.js', 'js/state.js', 'js/ui.js', 'js/updates.js', 'js/util.js', 'news.js', 'sync.js', 'config.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'privacy.html', 'fonts.css',
  'fonts/chakra-petch-400-latin-ext.woff2', 'fonts/chakra-petch-400-latin.woff2', 'fonts/chakra-petch-400i-latin-ext.woff2', 'fonts/chakra-petch-400i-latin.woff2', 'fonts/chakra-petch-500-latin-ext.woff2', 'fonts/chakra-petch-500-latin.woff2', 'fonts/chakra-petch-600-latin-ext.woff2', 'fonts/chakra-petch-600-latin.woff2', 'fonts/jetbrains-mono-400-latin-ext.woff2', 'fonts/jetbrains-mono-400-latin.woff2'];

self.addEventListener('install', e => {
  // cache: 'reload' = sempre dal server, mai una copia vecchia dalla cache HTTP del browser
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== RUNTIME).map(k => caches.delete(k)))));
  self.clients.claim();
});

// App (caratteri compresi): cache-first. Copertine AniList: salvate al primo uso, così la libreria si vede anche offline.
// Le chiamate GraphQL ad AniList sono POST e passano sempre dalla rete.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = req.url;
  // Supabase (dati e accesso) passa sempre dalla rete: mai dalla cache
  if (url.includes('.supabase.co')) return;
  // cdn.jsdelivr.net: la libreria di Supabase, così l'app si apre anche offline, e il lettore di codici a barre
  // (fastly.jsdelivr.net: il suo file WebAssembly)
  // /api/mdcover: le copertine dei volumi da MangaDex (non cambiano mai)
  const runtime = /\/api\/mdcover|s4\.anilist\.co|(cdn|fastly)\.jsdelivr\.net/.test(url);
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (runtime && (res.ok || res.type === 'opaque')) {
      const copy = res.clone();
      caches.open(RUNTIME).then(c => c.put(req, copy));
    }
    return res;
  }).catch(() => req.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
