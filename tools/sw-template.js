/* Service Worker de HOLDLINE. Generado en build: no editar el sw.js resultante. */
const CACHE_ID = __CACHE_ID__;
const PRECACHE = __PRECACHE__;
const CACHE = 'holdline-' + CACHE_ID;
const scopeUrl = new URL(self.registration.scope);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const urls = ['./', ...PRECACHE].map((p) => new URL(p, scopeUrl).toString());
    await cache.addAll(urls.map((u) => new Request(u, { cache: 'reload' })));
  })());
  // Sin skipWaiting automático: la nueva versión espera la confirmación del jugador.
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('holdline-') && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'GET_VERSION' && event.source) event.source.postMessage({ type: 'VERSION', cacheId: CACHE_ID, files: PRECACHE.length });
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) return;
  const isNavigation = req.mode === 'navigate' || url.pathname === scopeUrl.pathname || url.pathname.endsWith('/index.html');
  if (isNavigation) {
    // index.html: red primero (para detectar versiones nuevas), caché si no hay red.
    event.respondWith((async () => {
      try {
        const fresh = await fetch(req, { cache: 'no-store' });
        return fresh;
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match(new URL('./', scopeUrl).toString())) || Response.error();
      }
    })());
    return;
  }
  if (url.pathname.endsWith('/version.json')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req).then((r) => r || Response.error())));
    return;
  }
  // Archivos con hash: caché primero.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  })());
});
