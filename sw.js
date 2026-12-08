/* Service Worker - LFP App (PWA)
 * Estrategia: cache-first para el app shell, con actualización en segundo plano.
 * Los recursos del simulador TCO se cargan bajo demanda y se cachean en runtime.
 */
const CACHE_NAME = 'pricelist-v72-overlay-actualizar';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './model.js',
  './data.js',
  './colors.js',
  './sustratos.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      // `cache: 'reload'` evita que el shell nuevo venga de la caché HTTP.
      cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((key) => (key === CACHE_NAME ? null : caches.delete(key))))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    const port = event.ports && event.ports[0];
    if (port) port.postMessage({ type: 'VERSION', version: CACHE_NAME });
  }
});

// Catálogo: network-first con respaldo en caché para que los precios nuevos
// lleguen sin depender de subir CACHE_NAME en cada publicación.
const NETWORK_FIRST_PATHS = [
  '/data.js',
  '/simulador-tco/catalogo-pricelist.js'
];

function isNetworkFirst(url) {
  const path = url.pathname;
  return NETWORK_FIRST_PATHS.some((suffix) => path === suffix || path.endsWith(suffix));
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

async function networkFirst(request) {
  try {
    const fresh = await withTimeout(fetch(request, { cache: 'no-store' }), 3500);
    if (fresh && fresh.status === 200 && fresh.type === 'basic') {
      const url = new URL(request.url);
      if (!url.searchParams.has('ts')) {
        const copy = fresh.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
      }
    }
    return fresh;
  } catch (error) {
    const cached = await caches.match(request);
    return cached || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isNetworkFirst(url)) {
    event.respondWith(networkFirst(request));
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
