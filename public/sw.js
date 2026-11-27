// Офлайн-кеш. Версію підставляє збірка (vite.config.ts) замість __BUILD_VERSION__.
// HTML і навігація — спершу з мережі; хешовані файли assets/ — спершу з кешу.
const CACHE = 'tram-smerti-__BUILD_VERSION__';

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg'])));
});

// Видаляємо всі кеші гри, окрім поточного.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tram-smerti-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const put = (res) => {
    if (res.ok) {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    return res;
  };
  const networkFirst = () =>
    fetch(req)
      .then(put)
      .catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match('./') : undefined) || Response.error()));
  // Хешовані файли незмінні: кеш першим.
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then(put)));
    return;
  }
  // HTML, навігація, маніфест, іконка: мережа першою.
  e.respondWith(networkFirst());
});
