// CABINA Семья (2.50): свой маленький service worker только для /data/family* — чтобы приложение с главного экрана
// открывалось и без интернета (последний статус — из телефона). Страница — сначала из сети (свежая версия), без сети — из кэша.
// Основной sw.js этих адресов не трогает. Новая версия файлов — поменять FAMILY_V.
const FAMILY_V = 'cabina-family-v2';
const FILES = ['family.html', '../js/family-app.js', '../js/auth.js', '../js/native.js', '../js/legal.js', '../js/status-line.js', '../js/ui.js', '../js/avatar.js', '../css/family.css'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(FAMILY_V).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('cabina-family-') && k !== FAMILY_V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // сервер статусов — всегда напрямую
  e.respondWith(fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(FAMILY_V).then((c) => c.put(req.mode === 'navigate' ? 'family.html' : req, copy)); }
    return res;
  }).catch(() => caches.match(req.mode === 'navigate' ? 'family.html' : req, { ignoreSearch: true })));
});
