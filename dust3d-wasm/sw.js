const CACHE_NAME = 'dust3d-wasm-v12';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './wasm/dust3d_wasm.js',
  './wasm/dust3d_wasm.wasm',
    './assets/dust3d.worker-CbEWHT0T.js',
  './assets/index-CC-77Ndu.css',
  './assets/index-i7F62CId.js',
  './assets/preview_model_first.xml',
  './assets/preview_model_second.xml',
  './assets/preview_model_third.xml',
  './assets/preview_model_fourth.xml',
  './assets/rig_biped.xml',
  './assets/rig_bird.xml',
  './assets/rig_fish.xml',
  './assets/rig_insect.xml',
  './assets/rig_quadruped.xml',
  './assets/rig_snake.xml',
  './assets/rig_spider.xml',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept Vite dev HMR requests
  if (url.pathname.includes('/@') || url.pathname.includes('__vite')) return;

  // Cache-first for static WASM + bundled assets + Dust3D XML files
  if (url.pathname.includes('/wasm/') || url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((resp) => {
          if (resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return resp;
        });
      })
    );
    return;
  }

  // Network-first with cache fallback for HTML / manifest
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp.ok) {
          const copy = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return resp;
      })
      .catch(() => caches.match(req).then((c) => c || caches.match('./index.html')))
  );
});
