// Generated into dist/sw.js at build time. Cache first: after one visit the app needs no network.
const CACHE = 'handboard-__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('handboard-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin || new URL(request.url).pathname.startsWith('/api/')) return;
  e.respondWith(
    caches.match(request, { ignoreSearch: true, ignoreVary: true }).then((hit) =>
      hit ?? fetch(request).catch(() => (request.mode === 'navigate' ? caches.match('./') : Response.error())),
    ),
  );
});
