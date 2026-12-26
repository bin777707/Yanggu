/* 离线缓存 Service Worker — 日记本体与示例美术资源离线可用 */
const CACHE = 'shuyi-journal-v2.1.0';
const ASSETS = [
  './', './index.html', './manifest.webmanifest',
  './css/app.css', './js/data.js', './js/icons.js', './js/store.js', './js/ui.js', './js/app.js',
  './js/views/timeline.js', './js/views/detail.js', './js/views/editor.js', './js/views/calendar.js',
  './js/views/stats.js', './js/views/backpack.js', './js/views/capsule.js', './js/views/wish.js',
  './js/views/tree.js', './js/views/settings.js', './js/views/share.js', './js/sync.js',
  './assets/app-icon.png', './assets/demo-sunset.jpg', './assets/demo-drink.jpg', './assets/demo-rain.jpg'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (!e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match('./index.html'))));
});
