// Service worker CABINA: приложение работает без интернета после первого открытия.
// Пользовательские данные (IndexedDB) service worker не трогает.
const VERSION = 'cabina-v2.55.0';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'css/welcome.css',
  'js/boot.js', 'js/app.js', 'js/ui.js', 'js/store.js', 'js/db.js', 'js/calc.js', 'js/checks.js', 'js/remind.js', 'js/depot.js', 'js/table.js', 'js/blocknot.js', 'js/sqlite-read.js', 'js/calendar.js', 'js/forms.js', 'js/trip-photos.js', 'js/meters.js', 'js/docs.js', 'js/backup.js', 'js/sun.js', 'js/tour.js', 'js/tours.js',
  'js/pay.js', 'js/rest.js', 'js/work.js', 'js/profile.js', 'js/stats.js', 'js/rto.js', 'js/rto-view.js', 'js/tariff-slip.js', 'js/fix.js', 'js/vu45.js', 'js/vu45-calc.js', 'js/career.js', 'js/med.js', 'js/slip.js', 'js/payslip.js', 'icons/payslip.webp', 'js/payslip-compare.js', 'js/payslip-bonus.js', 'js/payslip-reader.js', 'js/payslip-parse.js', 'js/payslip-report.js', 'js/payslip-view.js', 'js/growth.js', 'js/growth-data.js', 'js/growth-pdf.js', 'js/ai.js', 'js/search.js', 'js/phones.js', 'js/day.js', 'js/mates.js', 'js/mate-pick.js', 'js/account.js', 'js/auth.js', 'js/legal.js', 'js/money.js', 'js/lock.js', 'js/recap.js', 'js/year.js', 'js/avatar.js', 'js/avatar-edit.js', 'js/shop-privacy.js', 'js/plus-page.js', 'js/plus-tag.js', 'js/colleagues.js', 'js/pull.js', 'js/awards.js', 'js/share.js', 'js/help.js', 'js/help-match.js', 'js/support.js', 'js/news.js', 'js/news-core.js', 'js/news-page.js', 'js/invites.js', 'js/guest.js', 'js/welcome.js', 'js/install-guide.js', 'js/groups.js', 'js/grp-pic.js', 'js/ideas.js', 'js/notices.js', 'js/trip-notices.js', 'js/loconotes.js', 'js/learn-state.js', 'js/learn.js', 'js/learn-play.js', 'js/learn-art.js', 'js/learn/pte.js', 'js/learn/pte-q01.js', 'js/learn/pte-q02.js', 'js/learn/pte-q03.js', 'js/learn/pte-q04.js', 'js/learn/pte-q05.js', 'js/learn/pte-q06.js', 'js/learn/pte-q07.js', 'js/learn/pte-q08.js', 'js/learn/pte-q09.js', 'js/learn/pte-q10.js', 'js/learn/pte-q11.js', 'js/learn/pte-q12.js', 'js/learn/pte-q13.js', 'js/learn/pte-q14.js', 'js/learn/pte-q15.js', 'js/learn/pte-q16.js', 'js/learn/pte-q17.js', 'js/vendor/qrcode.js', 'js/vendor/jsqr.js', 'js/status-line.js', 'js/family.js', 'js/family-app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-192.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
  'icons/awards/first.webp', 'icons/awards/s50.webp', 'icons/awards/s300.webp', 'icons/awards/s1000.webp', 'icons/awards/iron.webp', 'icons/awards/heavy.webp', 'icons/awards/loco.webp', 'icons/awards/k10.webp', 'icons/awards/earth.webp', 'icons/awards/k100.webp', 'icons/awards/moon.webp', 'icons/awards/hours.webp', 'icons/awards/owl.webp', 'icons/awards/lark.webp', 'icons/awards/cabin.webp', 'icons/awards/wait.webp', 'icons/awards/pass.webp', 'icons/awards/newyear.webp', 'icons/awards/holiday.webp', 'icons/awards/account.webp', 'icons/awards/mentor.webp', 'icons/awards/idea.webp', 'icons/awards/group.webp',
  'icons/learn/pte-course.webp',
  'icons/ai-loco.webp',
  'icons/learn/road-bg.webp',
  'data/calendar.json', 'fonts/onest.woff', 'fonts/unbounded.woff',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' — берём свежие файлы с сервера, а не из HTTP-кэша браузера
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return; // сам service worker не кэшируем
  if (url.pathname.endsWith('/data/changelog.json')) return; // список изменений — всегда с сервера

  // Календарь: сначала сеть (чтобы получать обновления), потом кэш
  if (url.pathname.endsWith('/data/calendar.json')) {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(req, copy));
      return res;
    }).catch(() => caches.match(req)));
    return;
  }

  // Навигация: оболочка приложения из кэша
  // Страница CABINA Плюс (с 2.52 вместо магазина) — всегда из сети (там оплата и свежие цены). Нет сети или нет ответа 10 с — простая страница
  // «Нет интернета» с кнопкой назад, а не белый экран (2.45.3, просьба Никиты: «зависает без интернета»)
  // CABINA Семья (2.50) — отдельное приложение со своим service worker (data/family-sw.js): здесь не подменяем
  if (url.pathname.startsWith('/data/family')) return;
  if (['/data/plus.html', '/data/oferta.html', '/data/shop-privacy.html', '/data/news.html'].includes(url.pathname)) {
    e.respondWith(netOr(req, 10000).catch(() => offlinePage()));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(caches.match('index.html').then((hit) => hit || fetch(req)).catch(() => caches.match('./')));
    return;
  }

  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
    return res;
  })));
});

function netOr(req, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  return fetch(req, { signal: ctl.signal }).finally(() => clearTimeout(timer));
}
function offlinePage() {
  const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Нет интернета · CABINA</title><meta name="color-scheme" content="dark light"><style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font:17px/1.45 system-ui,-apple-system,sans-serif;background:#0f1420;color:#eef2f8;padding:24px;box-sizing:border-box;text-align:center}
@media (prefers-color-scheme:light){body{background:#f4f6fa;color:#141a26}p{color:#4a5568!important}}
main{max-width:340px}h1{font-size:22px;margin:0 0 10px}p{margin:0 0 22px;color:#a8b3c7}
a{display:inline-block;padding:14px 26px;border-radius:14px;background:#e8572a;color:#fff;text-decoration:none;font-weight:600}
</style></head><body><main><h1>Нет интернета</h1><p>Эта страница открывается только с интернетом. Проверьте подключение к интернету и попробуйте ещё раз.</p>
<a href="../">Вернуться в CABINA</a></main></body></html>`;
  return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}
