/* The Five That Score — minimal service worker.
   Network-first for same-origin HTML/JSON/API so live scores stay fresh.
   Cross-origin requests (Virtius, Count API) are left to the browser.

   Network requests use cache: 'no-cache' so they always revalidate with the
   server (cheap 304s via ETag/Last-Modified). GitHub Pages sends
   Cache-Control: max-age=600, and a plain fetch() here could otherwise be
   answered from the browser's HTTP cache with a file up to 10 minutes old,
   e.g. a new index.html with an old styles.css right after a deploy.
   The offline fallback (Cache Storage) is unchanged. Bump CACHE on changes. */
// data/news.json is auto-updated by the news scan: every request above is network-first with cache:'no-cache',
// so a fresh news.json always wins; Cache Storage is only an offline fallback.
const CACHE = 'tfts-scoreboard-v57';

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

function fresh(req) {
  // A navigation Request can't be cloned with new options, so rebuild it from
  // its URL; redirect: 'manual' hands any redirect back to the browser.
  if (req.mode === 'navigate') {
    return fetch(new Request(req.url, { cache: 'no-cache', credentials: 'include', redirect: 'manual' }));
  }
  return fetch(req, { cache: 'no-cache' });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const res = await fresh(req);
      // Giveaway tallies are hand-edited and should never be served from Cache
      // Storage if the network is available; skip putting them in the SW cache.
      if (res && res.ok && !url.pathname.endsWith('/data/giveaway.json')) {
        const cache = await caches.open(CACHE);
        cache.put(req, res.clone()).catch(() => {});
        if (req.mode === 'navigate' || req.destination === 'document') {
          cache.put(new Request(url.origin + url.pathname, { credentials: 'include' }), res.clone()).catch(() => {});
        }
      }
      return res;
    } catch (err) {
      const cached = await caches.match(req);
      if (cached) return cached;
      // SPA query routes (?meet=, ?day=, ?date=, ?team=) share index.html. Offline
      // navigations must fall back to the cached shell, not fail the page.
      if (req.mode === 'navigate' || req.destination === 'document') {
        const scope = self.registration.scope;
        const bare = await caches.match(new Request(url.origin + url.pathname, { credentials: 'include' }));
        if (bare) return bare;
        const indexCached = await caches.match(new URL('./', scope).href)
          || await caches.match(new URL('index.html', scope).href);
        if (indexCached) return indexCached;
      }
      throw err;
    }
  })());
});
