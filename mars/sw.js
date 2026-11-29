const CACHE_NAME = 'mars-corewar-v5';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './mars.wasm',
  './icon.png',
  './icon.svg',
  './fonts/phosphor/phosphor.css',
  './fonts/phosphor/Phosphor-Light.woff2',
  './styles/app.css',
  './src/app.js',
  './src/assembler.js',
  './src/audio.js',
  './src/learn-data.js',
  './src/mars-engine.js',
  './src/storage.js',
  './src/visualizer.js',
  './src/warriors.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const fetchPromise = fetch(event.request).then((resp) => {
        if (resp && resp.status === 200) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return resp;
      }).catch(() => cached);
      return cached || fetchPromise;
    })
  );
});
