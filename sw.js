const CACHE_NAME = 'ev-cockpit-pwa-v34';
const APP_ROOT = new URL('./', self.registration.scope);
const INDEX_URL = new URL('index.html', APP_ROOT).href;
const ASSETS = [APP_ROOT.href, INDEX_URL, new URL('app.js', APP_ROOT).href, new URL('obd.js', APP_ROOT).href, new URL('sheets-logger.js', APP_ROOT).href, new URL('charger.js', APP_ROOT).href, new URL('road-data.js', APP_ROOT).href, new URL('manifest.json', APP_ROOT).href, new URL('icon-192.png', APP_ROOT).href, new URL('icon-512.png', APP_ROOT).href, new URL('apple-touch-icon.png', APP_ROOT).href];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Evita reutilizar copias antiguas de la caché HTTP del navegador.
    for (const asset of ASSETS) {
      const response = await fetch(new Request(asset, { cache: 'reload' }));
      if (!response.ok) throw new Error(`No se pudo actualizar ${asset}: ${response.status}`);
      await cache.put(asset, response);
    }
    // En la primera instalación no hay una versión anterior que interrumpir.
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: false });
    if (clients.length === 0) await self.skipWaiting();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('ev-cockpit-') && key !== CACHE_NAME).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(APP_ROOT.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone());
      return response;
    } catch (error) {
      if (request.mode === 'navigate') {
        const fallback = await cache.match(INDEX_URL);
        if (fallback) return fallback;
      }
      throw error;
    }
  })());
});
