const CACHE_NAME = 'previnet-shell-v5';

const ASSETS = [
  '/',
  '/static/js/auth.js',
  '/static/js/jornada.js',
  '/static/js/firma_identidad.js',
  '/static/js/step_common.js',
  '/static/js/firma_irl.js',
  '/static/js/fit_for_work.js',
  '/static/js/charla.js',
  '/static/js/art.js',
  '/static/js/terminado.js',
  '/app/trabajador/jornada',
  '/app/trabajador/firma-identidad',
  '/app/trabajador/firma-irl',
  '/app/trabajador/fit-for-work',
  '/app/trabajador/charla',
  '/app/trabajador/art',
  '/app/trabajador/terminado',
  '/manifest.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((k) => (k === CACHE_NAME ? null : caches.delete(k)))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // API: siempre red. Si no hay, falla rápido (frontend hace offline).
  if (new URL(req.url).pathname.startsWith('/api/')) {
    return;
  }

  // App shell: cache-first para funcionar offline.
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          return res;
        })
        .catch(() => caches.match('/'));
    })
  );
});
