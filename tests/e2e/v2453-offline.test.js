// 2.45.3 (просьба Никиты 28.11.2026): без интернета «Магазин» не зависает, а обновление свайпом не висит вечно жёлтым светофором.
// Сервер «Коллег» подменён (mock-colleagues.js), все люди — выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, text } from './helpers.js';
import { ready, CUR, ME, ANNA } from './mock-colleagues.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const netErr = (e) => /net::ERR_|Failed to (fetch|load resource)|api\.cabina-app\.ru|aborted/i.test(e);

async function drag(page, { x = 195, y0 = 200, y1 = 420, steps = 12 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (y) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(y0) });
  for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y0 + ((y1 - y0) * i) / steps) }); await wait(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test('без интернета «Ещё» → «Магазин» не уходит со страницы и говорит проверить подключение', async () => {
  const { context, page, errors } = await openApp(env);
  await page.locator('.tab[data-tab=extra]').click();
  await context.setOffline(true);
  await page.locator('#extra-list > .row[data-key=shop]').click();
  await page.locator('.toast.err').waitFor();
  assert.match(await text(page, '.toast.err'), /только с интернетом\. Проверьте подключение к интернету/);
  assert.doesNotMatch(page.url(), /shop\.html/);
  assert.ok(await page.locator('#extra-list').isVisible(), 'приложение живо, «Ещё» на месте');
  assert.deepEqual(errors.filter((e) => !netErr(e)), []);
  await context.close();
});

test('связь пропала по дороге в магазин — страница «Нет интернета» с кнопкой назад, а не белый экран', async () => {
  for (const scheme of ['dark', 'light']) {
    const own = await startEnv(); // свой сайт: его «выключим» — запросы service worker настройка offline в Chromium не трогает
    const { context, page } = await openApp(own, { sw: true });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload(); await page.waitForSelector('.screen'); // страница под service worker
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 320, height: 640 });
    own.server.close(); own.server.closeAllConnections(); // сайт не отвечает — как без интернета
    await page.goto(own.url + 'data/shop.html');
    assert.equal(await page.locator('h1').innerText(), 'Нет интернета');
    assert.match(await page.locator('main').innerText(), /Проверьте подключение к интернету/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
    await page.getByRole('link', { name: 'Вернуться в CABINA' }).click();
    await page.waitForSelector('.screen');
    assert.ok(await page.locator('.tabbar').isVisible(), 'приложение открылось из памяти телефона');
    await context.close();
    await own.browser.close();
  }
});

test('страница магазина без ответа сервера — «Нет связи», а не пустое ожидание', async () => {
  const context = await env.browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'ru-RU', serviceWorkers: 'block' });
  await context.route('https://api.cabina-app.ru/**', (r) => r.abort('internetdisconnected'));
  const page = await context.newPage();
  await page.goto(env.url + 'data/shop.html');
  await page.locator('#status:not(:empty)').waitFor();
  assert.equal(await page.locator('#status').innerText(), 'Нет связи. Проверьте подключение к интернету.');
  await context.close();
});

test('свайп вниз без интернета: светофор красный, «Проверьте подключение к интернету», индикатор прячется', async () => {
  const { context, page, errors } = await openApp(env);
  await context.setOffline(true);
  await drag(page);
  await page.locator('.ptr.fail').waitFor({ state: 'attached', timeout: 4000 });
  assert.match(await text(page, '.toast.err'), /Проверьте подключение к интернету/);
  await page.waitForFunction(() => !document.querySelector('.ptr.on'), null, { timeout: 4000 });
  assert.deepEqual(errors.filter((e) => !netErr(e)), []);
  await context.close();
});

test('свайп вниз, а сервер молчит: через 12 с светофор гаснет и просит проверить подключение', async () => {
  const { context, page, errors } = await openApp(env);
  await ready(context, page, { consents: [{ document: CUR, withdrawn_at: null }], links: [{ from_id: ME, to_id: ANNA, state: 'accepted' }] });
  await wait(1500); // первая загрузка коллег после входа
  await context.route('https://api.cabina-app.ru/rest/v1/**', () => {}); // ответа нет совсем
  const t0 = Date.now();
  await drag(page);
  await page.locator('.ptr.loading').waitFor({ state: 'attached' });
  await page.locator('.ptr.fail').waitFor({ state: 'attached', timeout: 16000 });
  const took = Date.now() - t0;
  assert.ok(took > 11000 && took < 15500, `ждали ${took} мс`);
  assert.match(await text(page, '.toast.err'), /Проверьте подключение к интернету/);
  await page.waitForFunction(() => !document.querySelector('.ptr.on'), null, { timeout: 4000 });
  assert.deepEqual(errors.filter((e) => !netErr(e)), []);
  await context.close();
});
