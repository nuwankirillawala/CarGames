// Offline support for the web (iPhone home-screen) version. Not used by the Android app.
// The deploy workflow replaces __BUILD__ with the commit id so each deploy gets a fresh cache.
const CACHE = 'cargames-__BUILD__';
const FILES = ['./', 'index.html', 'parkit.html', 'obstacle.html', 'racer.html', 'cockpit.html',
  'three.min.js', 'pwa.js', 'players.js', 'sheet.js', 'peerjs.min.js', 'mp.js', 'GLTFLoader.js', 'models/models.json',
  'fonts/russo-one-latin-400-normal.woff2', 'fonts/rubik-latin-400-normal.woff2', 'fonts/rubik-latin-600-normal.woff2', 'fonts/rubik-latin-700-normal.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('cargames-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // Network first so updates show up straight away; the cache covers offline play.
    e.respondWith(fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true })));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    // Fonts: cache first, so they also work offline after the first visit.
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return res;
    })));
  }
});
