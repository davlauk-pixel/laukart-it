// Offline spielbar: erst das Netz (damit Updates ankommen), sonst der Zwischenspeicher.
const CACHE = 'flitzer3d-2';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'icon-180.png', 'js/main.js', 'js/sim.js', 'js/levels.js', 'js/worlds.js',
  'js/view.js', 'js/models.js', 'js/bikes.js', 'js/parent.js', 'js/scenery.js', 'js/audio.js', 'vendor/three.module.min.js', 'vendor/planck.min.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('flitzer3d-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); if (r.ok) caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
