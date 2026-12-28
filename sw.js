// Keeps one complete copy of the app, so it opens with no signal and never mixes two versions.
// The version is made from the files: run `npm run stamp` after any change (npm test checks it).
const CACHE = 'golf-scramble-070439cd4e';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'sync.js', 'config.js', 'manifest.webmanifest',
  'icon-180.png', 'icon-192.png', 'icon-512.png', 'vendor/firebase-app-compat.js', 'vendor/firebase-database-compat.js',
  'fonts/opendyslexic-latin-400-normal.woff2', 'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];

// Right after a release, the web host can hand out old and new files together. Such a mix doesn't match the
// version, so it is thrown away; the phone keeps its old copy and tries again next time the app opens.
async function download() {
  const c = await caches.open(CACHE), bytes = [];
  await c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })));
  for (const f of FILES.filter(x => x !== './')) {
    bytes.push(new TextEncoder().encode(f), new Uint8Array(await (await c.match(f)).arrayBuffer()));
  }
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-1', await new Blob(bytes).arrayBuffer()));
  const hex = [...sum].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 10);
  if (CACHE !== 'golf-scramble-' + hex) { await caches.delete(CACHE); throw new Error('mixed versions'); }
}
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(download());
});
// The owner's other apps share this web address, so only ever touch this app's own copies.
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('golf-scramble-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())
));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
