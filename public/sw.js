const CACHE_NAME = 'choferes-bacis-offline-v7';

const PRECACHE_ASSETS = [
  '/',
  '/chofer-app',
  '/logistica/choferes',
  '/logistica/choferes/bitacora',
  '/manifest.json',
  '/logo-bacis.png',
  '/favicon.ico'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch(() => {});
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    if (!navigator.onLine) {
      event.respondWith(
        new Response(JSON.stringify({ success: true, offline: true, message: 'Guardado en cola offline' }), {
          headers: { 'Content-Type': 'application/json' },
          status: 200
        })
      );
    }
    return;
  }

  const reqUrl = new URL(event.request.url);
  // Nunca servir HTML cacheado para manifest.json ni interceptar APIs
  if (reqUrl.pathname === '/manifest.json' || reqUrl.pathname.startsWith('/api/')) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && !networkResponse.redirected) {
            const ct = networkResponse.headers.get('content-type') || '';
            const isJsonPath = reqUrl.pathname.endsWith('.json');
            if (!isJsonPath || ct.includes('application/json') || ct.includes('manifest')) {
              const responseClone = networkResponse.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(event.request, responseClone);
              });
            }
          }
          return networkResponse;
        })
        .catch(() => {
          if (event.request.mode === 'navigate') {
            return caches.match('/chofer-app') || caches.match('/logistica/choferes') || cachedResponse;
          }
          return cachedResponse;
        });

      return cachedResponse || fetchPromise;
    })
  );
});
