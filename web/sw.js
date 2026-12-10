// Offline support: keeps a copy of the app (not your writing — that lives in IndexedDB) so it opens without a connection.
const VERSION = 'monopaque-v0.5.0';
const FILES = [
 "./",
 "index.html",
 "manifest.webmanifest",
 "css/app.css",
 "css/fonts.css",
 "js/app.js",
 "js/examples.js",
 "js/kinds.js",
 "js/settings.js",
 "js/sound.js",
 "js/store.js",
 "js/backend.js",
 "js/md.js",
 "js/dialog.js",
 "js/views/editor.js",
 "js/toast.js",
 "js/util.js",
 "js/views/common.js",
 "js/views/desk.js",
 "js/views/map.js",
 "js/views/page.js",
 "js/views/settings.js",
 "js/views/stream.js",
 "js/views/write.js",
 "vendor/hooks.mjs",
 "vendor/htm.mjs",
 "vendor/preact.mjs",
 "fonts/CourierPrime-normal.woff2",
 "fonts/InstrumentSans-normal.woff2",
 "fonts/Literata-italic.woff2",
 "fonts/Literata-normal.woff2",
 "icons/icon-512.png",
 "icons/icon.svg",
 "sounds/lavender/1.wav",
 "sounds/lavender/10.wav",
 "sounds/lavender/2.wav",
 "sounds/lavender/3.wav",
 "sounds/lavender/4.wav",
 "sounds/lavender/5.wav",
 "sounds/lavender/6.wav",
 "sounds/lavender/7.wav",
 "sounds/lavender/8.wav",
 "sounds/lavender/9.wav",
 "sounds/tealios/1.wav",
 "sounds/tealios/10.wav",
 "sounds/tealios/2.wav",
 "sounds/tealios/3.wav",
 "sounds/tealios/4.wav",
 "sounds/tealios/5.wav",
 "sounds/tealios/6.wav",
 "sounds/tealios/7.wav",
 "sounds/tealios/8.wav",
 "sounds/tealios/9.wav",
 "sounds/nkcreams/1.wav",
 "sounds/nkcreams/2.wav",
 "sounds/nkcreams/3.wav",
 "sounds/nkcreams/4.wav",
 "sounds/nkcreams/5.wav",
 "sounds/nkcreams/6.wav"
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first, so updates arrive; fall back to the cached copy when offline.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
