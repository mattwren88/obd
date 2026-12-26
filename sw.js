// Works with no signal: serve the saved copy at once, refresh it in the background.
const CACHE = 'dashlight-v1';
const FILES = [
  './', 'manifest.webmanifest', 'assets/css/main.css', 'assets/js/main.js', 'assets/img/icon.svg', 'assets/img/icon-192.png',
  'assets/fonts/barlow-400.woff2', 'assets/fonts/barlow-600.woff2',
  'assets/fonts/barlow-semi-condensed-500.woff2', 'assets/fonts/barlow-semi-condensed-600.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dashlight-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  const fresh = fetch(e.request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(e.request, res.clone());
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fresh));
});
