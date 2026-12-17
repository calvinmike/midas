// Service worker. Bump CACHE ('financas-v4') on every release: activate deletes all other caches.
const CACHE = 'financas-v4';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './sw.js', './css/style.css',
  './js/money.js', './js/app.js', './js/tab-mes.js', './js/tab-caixinhas.js',
  './js/tab-invest.js', './js/tab-ano.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).catch((err) => {
      // Offline navigation to any route falls back to the app shell.
      if (req.mode === 'navigate') return caches.match('./index.html');
      throw err;
    }))
  );
});
