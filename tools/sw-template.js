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
    // index.html: SIEMPRE el de la versión instalada (caché primero). Así el código nuevo solo entra cuando el
    // jugador confirma la actualización (SKIP_WAITING + recarga). La red solo se usa si la caché no lo tiene.
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(new URL('./', scopeUrl).toString());
      if (hit) return hit;
      try { return await fetch(req, { cache: 'no-store' }); } catch { return Response.error(); }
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
