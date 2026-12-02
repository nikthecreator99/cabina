// Приложение CABINA для Android (Capacitor, js/native.js): страница та же, что на сайте, но внутри телефона.
// Настоящего телефона здесь нет, поэтому window.Capacitor — подменный: записывает, что страница просит у Android,
// и отвечает, как ответил бы Android. Все данные выдуманные. «Сейчас» — 20.10.2026 12:00 МСК (helpers.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, waitNoLayers, openSettings } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36';

// Подменный мост Capacitor: __calls — вызовы модулей Android, __fire('App', 'backButton') — нажать системное «Назад»
function fakeCapacitor() {
  const calls = []; const listeners = {}; const files = {};
  window.__calls = calls; window.__files = files; window.__swCalls = [];
  window.__shareFails = null;
  window.__fire = (plugin, event, data = {}) => (listeners[`${plugin}:${event}`] || []).forEach((cb) => cb(data));
  window.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
    addListener: (plugin, event, cb) => { (listeners[`${plugin}:${event}`] ||= []).push(cb); return { remove() {} }; },
    nativePromise: async (plugin, method, opts = {}) => {
      calls.push({ plugin, method, opts: JSON.parse(JSON.stringify(opts)) });
      if (plugin === 'CabinaFiles' && method === 'write') {
        files[opts.name] = (opts.append ? files[opts.name] || [] : []).concat(opts.data);
        return { uri: `file:///data/user/0/ru.cabinaapp/cache/share/${opts.name}` };
      }
      if (plugin === 'CabinaFiles' && method === 'save') return { saved: !window.__saveDeclined };
      if (plugin === 'CabinaFiles' && method === 'fontScale') return { scale: Number(localStorage.getItem('test-font-scale') || 1) };
      if (plugin === 'Share' && method === 'share' && window.__shareFails) throw new Error(window.__shareFails);
      return {};
    },
  };
  if (navigator.serviceWorker) navigator.serviceWorker.register = (...a) => { window.__swCalls.push(a); return new Promise(() => {}); };
}
const calls = (page, plugin, method) => page.evaluate(([p, m]) => window.__calls.filter((c) => c.plugin === p && (!m || c.method === m)), [plugin, method]);
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const open = () => openApp(env, { init: fakeCapacitor, userAgent: UA, guest: true });

test('Android: платформа android, без сервис-воркера, «Установки на экран» и «Магазина»; строка состояния по теме', async () => {
  const { page, errors, context } = await open();
  assert.equal(await page.evaluate(async () => (await import('./js/auth.js')).PLATFORM), 'android');
  assert.equal(await page.evaluate(async () => (await import('./js/native.js')).isNative()), true);
  assert.deepEqual(await page.evaluate(() => window.__swCalls.length), 0, 'сервис-воркер в приложении не нужен');
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('native')));
  // строка состояния: тёмная тема — светлые значки
  const bars = await calls(page, 'SystemBars', 'setStyle');
  assert.equal(bars.at(-1)?.opts.style, 'DARK');
  // временная папка для «Поделиться» стирается при запуске
  assert.ok((await calls(page, 'CabinaFiles', 'clear')).length >= 1);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await page.locator('.tab[data-tab=extra]').click();
    await page.locator('#extra-list').waitFor();
    assert.equal(await page.locator('[data-act=extra-shop]').count(), 0, 'магазина в приложении нет');
    assert.ok(await page.locator('#extra-help').count());
    assert.ok(await fits(page));
    await openSettings(page);
    assert.equal(await page.locator('#set-install-row').count(), 0, 'установки на экран в приложении нет');
    assert.ok(await page.locator('#set-data-row').count());
    assert.ok(await fits(page));
  }
  // светлая тема — тёмные значки строки состояния
  await page.evaluate(async () => { const s = await import('./js/store.js'); await s.saveSettings({ theme: 'light' }); });
  await page.reload(); await page.waitForSelector('.screen');
  assert.equal((await calls(page, 'SystemBars', 'setStyle')).at(-1)?.opts.style, 'LIGHT');
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await context.close();
});

test('Android: ссылки для напарника, депо, группы, семьи и приглашения ведут на сайт, а не на localhost', async () => {
  const { page, errors, context } = await open();
  const links = await page.evaluate(async () => {
    const [share, depot, groups, family, auth] = await Promise.all(['share', 'depot', 'groups', 'family', 'auth'].map((m) => import(`./js/${m}.js`)));
    return [share.shareUrl('zABC'), depot.depotUrl('zDEF'), groups.groupUrl('G123'), family.familyUrl('0123456789ABCDEF0123'), auth.inviteUrl('7F3A9C21B4')];
  });
  assert.deepEqual(links, [
    'https://cabina-app.ru/#t=zABC', 'https://cabina-app.ru/#d=zDEF', 'https://cabina-app.ru/#group=G123',
    'https://cabina-app.ru/data/family.html#family=0123456789ABCDEF0123', 'https://cabina-app.ru/#invite=7F3A9C21B4',
  ]);
  // «Отправить ссылкой» в настройках депо — через окно «Поделиться» Android, ссылка на сайт
  await seed(page, { routes: [{ id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 198 }] });
  await page.evaluate(() => { const c = window.__cabina; c.V.tab = 'home'; c.V.pages = ['work']; c.render(); });
  await page.locator('#depot-share').click();
  await page.locator('#dp-link:not([disabled])').click();
  await page.waitForFunction(() => window.__calls.some((c) => c.plugin === 'Share'));
  const [sh] = await calls(page, 'Share', 'share');
  assert.equal(sh.opts.title, 'Настройки депо CABINA');
  assert.match(sh.opts.text, /\nhttps:\/\/cabina-app\.ru\/#d=[A-Za-z0-9_-]+$/);
  assert.equal(sh.opts.files, undefined);
  assert.deepEqual(errors, []);
  await context.close();
});

test('Android: «Сохранить» — окно «Сохранить как…» Android, файл частями; копия — через «Поделиться»; отмена — без ошибки', async () => {
  const { page, errors, context } = await open();
  // большой файл уходит кусками по 768 КБ и собирается без потерь; имя без папок
  const res = await page.evaluate(async () => {
    const ui = await import('./js/ui.js');
    const big = new Uint8Array(2_000_000).map((_, i) => (i * 7) % 251);
    const r = await ui.saveToDevice(new Blob([big], { type: 'application/pdf' }), '../квиток/октябрь.pdf');
    const parts = window.__files['.._квиток_октябрь.pdf'] || [];
    const back = parts.map((b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
    const joined = new Uint8Array(back.reduce((n, p) => n + p.length, 0)); let at = 0;
    for (const p of back) { joined.set(p, at); at += p.length; }
    return { r, parts: parts.length, same: joined.length === big.length && joined.every((v, i) => v === big[i]) };
  });
  assert.deepEqual(res, { r: 'saved', parts: 3, same: true });
  const writes = await calls(page, 'CabinaFiles', 'write');
  assert.deepEqual(writes.map((c) => c.opts.append), [false, true, true]);
  const [save] = await calls(page, 'CabinaFiles', 'save');
  assert.deepEqual(save.opts, { name: '.._квиток_октябрь.pdf', mime: 'application/pdf' });
  // человек закрыл окно «Сохранить как…» — это не ошибка
  assert.equal(await page.evaluate(async () => { window.__saveDeclined = true; return (await import('./js/ui.js')).saveToDevice(new Blob(['x']), 'a.txt'); }), 'declined');
  await page.evaluate(() => { window.__saveDeclined = false; });

  // резервная копия: «Отправить копию себе» → окно «Поделиться» с файлом из временной папки
  await seed(page, { trips: [{ id: 't1', start: '2026-10-14T06:00', end: '2026-10-14T15:30', routeLabel: 'Сосновка → Ольховка' }] });
  await openSettings(page, 'set-data');
  assert.match(await page.locator('#bk-send').innerText(), /Отправить копию себе/);
  await page.locator('#bk-send').click();
  await page.getByRole('button', { name: 'Сохранить копию' }).click();
  await page.waitForFunction(() => window.__calls.some((c) => c.plugin === 'Share'));
  const [bk] = await calls(page, 'Share', 'share');
  assert.equal(bk.opts.title, 'Резервная копия CABINA');
  assert.match(bk.opts.files[0], /^file:\/\/\/data\/user\/0\/ru\.cabinaapp\/cache\/share\/cabina-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const name = bk.opts.files[0].split('/').pop();
  const json = await page.evaluate((n) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(window.__files[n].join('')), (c) => c.charCodeAt(0)))), name).catch(() => null);
  // куски base64 склеиваются, только если каждый — целые тройки байт (768 КБ делится на 3)
  assert.equal(json?.app, 'CABINA');
  assert.equal(json.data.trips.length, 1);
  await page.locator('.toast').filter({ hasText: 'Резервная копия готова' }).waitFor();

  // отмена «Поделиться» — молча, без сообщения об ошибке
  await page.evaluate(() => { window.__shareFails = 'Share canceled'; });
  const canceled = await page.evaluate(async () => { try { await navigator.share({ text: 'x' }); return 'ok'; } catch (e) { return e.name; } });
  assert.equal(canceled, 'AbortError');
  assert.deepEqual(errors, []);
  await context.close();
});

test('Android: системная «Назад» — окно, экран, вкладка «Главная», затем приложение сворачивается', async () => {
  const { page, errors, context } = await open();
  const back = () => page.evaluate(() => window.__fire('App', 'backButton', { canGoBack: false }));
  await openSettings(page, 'set-look');
  // окно поверх экрана закрывается первым
  await page.evaluate(async () => { const u = await import('./js/ui.js'); u.openLayer(u.sheet({ title: 'Проверка', body: '<p>окно</p>' })); });
  await page.locator('#layers .layer').waitFor();
  await back();
  await waitNoLayers(page);
  assert.ok(await page.locator('.screen[data-page=set-look]').count(), 'экран остался');
  await back();
  await page.locator('.screen[data-page=settings]').waitFor();
  await back();
  await page.waitForFunction(() => window.__cabina.V.pages.length === 0 && window.__cabina.V.tab === 'profile');
  await back();
  await page.waitForFunction(() => window.__cabina.V.tab === 'home');
  assert.equal((await calls(page, 'App', 'minimizeApp')).length, 0);
  await back();
  assert.equal((await calls(page, 'App', 'minimizeApp')).length, 1, 'с главной — свернуть, а не закрыть');
  // «Ещё» → заметки: своя кнопка «Назад» в шапке
  await page.locator('.tab[data-tab=extra]').click();
  await page.locator('[data-act=extra-notes]').click();
  await page.locator('.page-head [data-act=extra-back]').waitFor();
  await back();
  await page.locator('#extra-list').waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('сайт: без Capacitor всё как раньше — ссылки от адреса страницы, «Магазин» и «Установка на экран» на месте', async () => {
  const { page, errors, context } = await openApp(env);
  const r = await page.evaluate(async () => {
    const n = await import('./js/native.js');
    return { native: n.isNative(), os: n.nativeOS(), share: (await import('./js/share.js')).shareUrl('zA'), platform: (await import('./js/auth.js')).PLATFORM };
  });
  assert.deepEqual(r, { native: false, os: 'web', share: `${env.url.replace(/\/$/, '')}/#t=zA`, platform: 'web' });
  await page.locator('.tab[data-tab=extra]').click();
  assert.equal(await page.locator('[data-act=extra-shop]').count(), 1);
  await openSettings(page);
  assert.equal(await page.locator('#set-install-row').count(), 1);
  assert.ok(!(await page.evaluate(() => document.documentElement.classList.contains('native'))));
  assert.deepEqual(errors, []);
  await context.close();
});

test('Android: размер текста — по системному «Размеру шрифта», пока человек не выбрал свой; экран не шире телефона', async () => {
  const { page, errors, context } = await open();
  const size = () => page.evaluate(() => document.documentElement.getAttribute('data-text') || 'm');
  assert.equal(await size(), 'm', 'обычный шрифт телефона — обычный текст');
  await seed(page, { trips: [{ id: 't-fs', routeLabel: 'Сортировочная → Узловая', start: '2026-10-20T07:08', end: '2026-10-20T11:21', restType: 'turnaround' }] });
  for (const [scale, want] of [['1.15', 'l'], ['1.3', 'xl'], ['1.5', 'xl'], ['0.9', 'm']]) {
    await page.evaluate((v) => localStorage.setItem('test-font-scale', v), scale);
    await page.reload(); await page.waitForSelector('.screen');
    await page.waitForFunction((w) => (document.documentElement.getAttribute('data-text') || 'm') === w, want);
    assert.equal(await page.evaluate(() => localStorage.getItem('cabina-text')), want, 'запомнено для следующего запуска');
  }
  // следующий запуск — сразу нужного размера: прежний ответ телефона берётся до отрисовки
  await page.evaluate(() => localStorage.setItem('test-font-scale', '1.3'));
  await page.reload(); await page.waitForSelector('.screen');
  await page.waitForFunction(() => document.documentElement.getAttribute('data-text') === 'xl');
  await page.reload(); await page.waitForSelector('.screen');
  assert.equal(await size(), 'xl', 'первый кадр уже крупный — экран не перестраивается');
  // крупный текст телефона — ничего не вылезает: карточка поездки, месяц, заголовок списка (360 и 320 px)
  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await page.locator('.tab[data-tab=home]').click();
    await page.locator('.trip').first().waitFor();
    assert.ok(await fits(page), `${width} px: без прокрутки вбок`);
    const clash = await page.evaluate(() => {
      const t = document.querySelector('.trip'); const r = t.getBoundingClientRect();
      const kids = [...t.querySelectorAll('.trip-time, .dur, .trip-right')].map((e) => e.getBoundingClientRect());
      return kids.some((k) => k.right > r.right + 1);
    });
    assert.equal(clash, false, `${width} px: время и часы поездки внутри карточки`);
  }
  // человек сам выбрал «Обычный» — системный размер больше не мешает
  await openSettings(page, 'set-look');
  await page.locator('#text-seg [data-v=m]').click();
  await page.locator('#text-seg [data-v=m][aria-pressed=true]').waitFor();
  await page.waitForFunction(async () => (await import('./js/store.js')).S.settings.textSize === 'm');
  await page.waitForTimeout(300);
  await page.reload(); await page.waitForSelector('.screen');
  await page.waitForTimeout(300);
  assert.equal(await size(), 'm');
  assert.deepEqual(errors, []);
  await context.close();
});
