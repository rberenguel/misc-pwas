const CACHE = 'guan-v8';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './hex.js',
  './relics.js',
  './sim.js',
  './scene.js',
  './washi.js',
  './ink-brush.js',
  './ink-rigs.js',
  './libs/idb-keyval.js',
  './studio.html',
  './audio.js',
  './manifest.json',
  './icons/favicon.svg',
  './icons/favicon-32.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request))
  );
});
