const CACHE_NAME = 'tsuba-0.7.10';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './icon.svg',
  './style.css',
  './app.js',
  './scene.js',
  './input.js',
  './xr-input.js',
  './xr-ui.js',
  './combat.js',
  './upgrades.js',
  './scroll.js',
  './audio.js',
  './sfx/clang-1.mp3',
  './sfx/clang-2.mp3',
  './sfx/clash-1.mp3',
  './sfx/clash-2.mp3',
  './sfx/clash-3.mp3',
  './sfx/grunt-1.mp3',
  './sfx/grunt-2.mp3',
  './sfx/grunt-3.mp3',
  './sfx/grunt-4.mp3',
  './sfx/die.mp3',
  './sfx/wind.mp3'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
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
