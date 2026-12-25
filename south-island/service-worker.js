const CACHE_NAME = 'south-island-static-guide-v2';
const BASE = new URL('./', self.location);

function asset(path) {
  return new URL(path, BASE).href;
}

const APP_SHELL = [
  'index.html',
  'itinerary.html',
  'map.html',
  'stays.html',
  'css/daily-guide.css',
  'css/trip.css',
  'css/itinerary.css',
  'css/stays.css',
  'css/app.css',
  'assets/fonts/source-sans-3-latin.woff2',
  'assets/fonts/source-sans-3-latin-ext.woff2',
  'assets/charging/tesla.svg',
  'assets/charging/chargenet.svg',
  'assets/charging/zero.svg',
  'assets/charging/z-energy.ico',
  'assets/charging/bp-pulse.svg',
  'assets/charging/jolt.svg',
  'assets/charging/thundergrid.svg',
  'assets/charging/vector.svg',
  'assets/charging/wel.svg',
  'assets/charging/lines-company.png',
  'js/daily-guide.js',
  'js/daily-chargers.js',
  'js/planner.js',
  'js/offline-guide.js',
  'js/map-mobile.js',
  'js/daily-guide-data.js',
  'js/trip.js',
  'js/static-data.js',
  'js/itinerary.js',
  'js/stays.js',
  'data/chargers.json',
  'data/routes/index.json',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
].map(asset);

const SHELL = new Set(APP_SHELL);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith('south-island-') && name !== CACHE_NAME)
      .map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  const scopePath = BASE.pathname;
  const isGuideHome = request.mode === 'navigate' && (
    url.pathname === scopePath
    || url.pathname === `${scopePath}index.html`
    || url.pathname === scopePath.replace(/\/$/, '')
  );
  if (isGuideHome) {
    event.respondWith((async () => {
      const indexUrl = asset('index.html');
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(indexUrl, response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match(indexUrl);
        if (cached) return cached;
        throw new Error('The saved daily guide is not available.');
      }
    })());
    return;
  }

  if (!SHELL.has(url.href)) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      const cached = await caches.match(request);
      if (cached) return cached;
      throw new Error(`The saved guide asset is not available: ${url.pathname}`);
    }
  })());
});
