const CACHE_NAME = 'pipix-v26';
const SHELL_ASSETS = [
  './',
  './index.html',
  './style.css',
  './font5x7.js',
  './webgpu.js',
  './poster.js',
  './poster_styles.js',
  './app.js',
  './worker.js',
  './pipix_wasm.js',
  './pipix_wasm.wasm',
  './manifest.json',
  './icon.svg'
];

self.addEventListener('install', (ev) => {
  ev.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (ev) => {
  const url = new URL(ev.request.url);
  if (url.pathname.endsWith('.bin')) {
    return; /* Let browser HTTP cache handle large binary assets */
  }
  ev.respondWith(
    caches.match(ev.request).then((cached) => cached || fetch(ev.request))
  );
});
