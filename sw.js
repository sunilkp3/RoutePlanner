// Offline support for blrmetro.com. Pages and files come from the network first so
// updates show at once; the cached copy is used only when the network fails or takes
// longer than NETWORK_WAIT_MS (underground, weak signal).
const CACHE = 'blrmetro-v1';
const NETWORK_WAIT_MS = 4000;
const SHELL = ['/', '/styles.css', '/content.css', '/favicon.png', '/icon-192.png', '/manifest.json', '/namma-metro-stations.html'];
const LIBS = 'https://unpkg.com/leaflet@';

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL);
    // Cache the route finder's versioned script.js, named in the home page.
    const home = await (await cache.match('/')).text();
    const extra = [...home.matchAll(/src="(script\.js\?v=[^"]+)"/g)].map(m => '/' + m[1]);
    const libs = [...home.matchAll(/(?:src|href)="(https:\/\/unpkg\.com\/leaflet@[^"]+)"/g)].map(m => m[1]);
    await Promise.all([...extra, ...libs].map(url => cache.add(url).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request).then(response => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  network.catch(() => {});
  const timeout = new Promise(resolve => setTimeout(resolve, NETWORK_WAIT_MS));
  const fast = await Promise.race([network.catch(() => null), timeout]);
  if (fast) return fast;
  const cached = await cache.match(request) || (request.mode === 'navigate' && await cache.match('/'));
  if (cached) return cached;
  return network;
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) event.respondWith(networkFirst(request));
  else if (request.url.startsWith(LIBS)) event.respondWith(cacheFirst(request));
});
