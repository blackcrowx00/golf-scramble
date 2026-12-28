// Keeps a copy of the app so it opens with no signal. Raise the number when files are added or removed.
const CACHE = 'golf-scramble-v2';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'sync.js', 'config.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'vendor/firebase-app-compat.js', 'vendor/firebase-database-compat.js',
  'fonts/opendyslexic-latin-400-normal.woff2', 'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))));
});
// The owner's other apps share this web address, so only ever touch this app's own copies.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('golf-scramble-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())
));
// Newest copy when there is signal; the saved copy after 3 seconds of waiting.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }));
  const fresh = fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  });
  const slow = new Promise(done => setTimeout(done, 3000)).then(saved);
  e.respondWith(Promise.race([fresh, slow.then(r => r || fresh)]).catch(async () => (await saved()) || Response.error()));
});
