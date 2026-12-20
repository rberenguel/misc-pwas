const CACHE = 'guan-v13';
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
  './music.js',
  './audio/Tone.js',
  './audio/samples/koto/D3.mp3',
  './audio/samples/koto/A3.mp3',
  './audio/samples/koto/D4.mp3',
  './audio/samples/koto/A4.mp3',
  './audio/samples/koto/D5.mp3',
  './audio/samples/koto/A5.mp3',
  './audio/samples/flute/D4.mp3',
  './audio/samples/flute/A4.mp3',
  './audio/samples/flute/D5.mp3',
  './audio/samples/flute/A5.mp3',
  './audio/samples/woodblock/C5.mp3',
  './audio/samples/woodblock/G5.mp3',
  './audio/samples/drum/C2.mp3',
  './audio/samples/drum/G2.mp3',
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
