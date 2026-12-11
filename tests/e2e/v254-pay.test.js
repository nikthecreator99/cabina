// 2.54 (готовится к ЮKassa, 07.12.2026): оплата «CABINA Плюс» через сервер, «Мой Плюс», оплаты администратора с чеками.
// Сервер и ЮKassa подменены. PAY_LIVE = false: обычным людям оплата закрыта, администратор платит, когда сервер включён.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const ORDER = '0b5e7c1a-2d3f-4a5b-8c9d-0e1f2a3b4c5d';
const RECEIPT = 'https://lknpd.nalog.ru/api/v1/receipt/123456789012/20abc3def4/print';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ACCESS = `${b64({ alg: 'HS256' })}.${b64({ sub: 'u-1', exp: 4102444800 })}.sig`;

async function plusPage({ width = 390, theme = 'dark', text = 'm', role = 'user', mode = 'test', plus = null, query = '', check = 'paid', account = true, standalone = false } = {}) {
  const context = await env.browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', serviceWorkers: 'block' });
  await context.addInitScript(([t, x, access, acc, sa]) => {
    localStorage.setItem('cabina-theme', t); localStorage.setItem('cabina-text', x);
    if (acc) localStorage.setItem('cabina-account', JSON.stringify({ access, refresh: 'r', exp: 4102444800000, email: 'ivan@example.com', sub: 'u-1' }));
    if (sa) { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => /standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q); }
  }, [theme, text, ACCESS, account, standalone]);
  const log = [];
  const state = { plus, receipt: '' };
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  await context.route('https://api.cabina-app.ru/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    const body = req.postData() ? JSON.parse(req.postData()) : null;
    log.push([path, body, req.headers().authorization || '']);
    const json = (data, status = 200) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(data) });
    if (path === '/rest/v1/profiles') return json([{ role }]);
    if (path === '/pay/v1/status') return json({ mode });
    if (path === '/rest/v1/rpc/my_plus') return json(state.plus || { until: null, active: false, orders: [] });
    if (path === '/pay/v1/create') return json({ order: ORDER, url: 'https://yoomoney.ru/checkout/payments/v2/contract?orderId=t1' });
    if (path === '/pay/v1/check') {
      if (check === 'paid') state.plus = { until: '2027-06-05T12:00:00Z', active: true, orders: [
        { id: ORDER, no: '0B5E7C1A', days: 180, amount: 699, status: 'paid', test: true, paid_at: '2026-12-08T09:00:00Z', receipt: null }] };
      return json({ status: check });
    }
    if (path === '/rest/v1/rpc/admin_plus_orders') return json({ month: 699, year: 699, no_receipt: state.receipt ? 0 : 1, orders: [
      { id: ORDER, no: '0B5E7C1A', days: 180, amount: 699, status: 'paid', test: true, paid_at: '2026-12-08T09:00:00Z', receipt: state.receipt || null, orphan: false },
      { id: 'bad', no: '<img src=x onerror=alert(1)>', days: 7, amount: 1, status: 'paid' }] });
    if (path === '/rest/v1/rpc/admin_plus_receipt') { state.receipt = body.p_url; return json(null); }
    return json({ message: 'not found' }, 404);
  });
  await context.route('https://yoomoney.ru/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<title>ЮKassa</title>Оплата' }));
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
  await page.goto(env.url + 'data/plus.html' + query);
  return { context, page, errors, log, state };
}

test('обычный человек: оплата пока закрыта (PAY_LIVE = false), даже если сервер включён; «Моего Плюса» нет', async () => {
  const { context, page, errors, log } = await plusPage({ role: 'user', mode: 'live' });
  await page.waitForFunction(() => true);
  await page.waitForTimeout(300);
  await page.locator('.plus-buy').scrollIntoViewIfNeeded(); // 2.54.5: кнопка оплаты появляется у тарифов
  await page.locator('#plus-pay').click();
  assert.match(await page.locator('#plus-status').innerText(), /подключается/);
  assert.ok(!log.some((x) => x[0] === '/pay/v1/create'), 'платёж не создаётся');
  assert.ok(await page.locator('#plus-mine').isHidden());
  assert.ok(await page.locator('#plus-adm').isHidden(), 'оплат администратора не видно');
  assert.deepEqual(errors, []);
  await context.close();
});

test('администратор в тестовом режиме: оплата уходит на ЮKassa, срок — с сервера, возврат проверяет оплату', async () => {
  const { context, page, errors, log } = await plusPage({ role: 'admin', mode: 'test' });
  await page.locator('#plus-adm h2').waitFor();
  assert.match(await page.locator('#plus-adm').innerText(), /тестовый магазин ЮKassa[\s\S]*для всех пока закрыта/);
  assert.equal(await page.locator('#plus-adm img').count(), 0, 'чужой текст с сервера не становится разметкой');
  await page.locator('.plus-plan', { hasText: '1 год' }).click();
  await page.locator('.plus-buy').scrollIntoViewIfNeeded(); // 2.54.5: кнопка оплаты появляется у тарифов
  await Promise.all([page.waitForURL(/yoomoney\.ru/), page.locator('#plus-pay').click()]);
  const create = log.find((x) => x[0] === '/pay/v1/create');
  assert.deepEqual(create[1], { days: 365 });
  assert.match(create[2], /^Bearer /);
  await context.close();

  // вернулись с ЮKassa: ?order=… → проверка → «Мой Плюс» до даты, адрес очищен
  const back = await plusPage({ role: 'admin', mode: 'test', query: `?order=${ORDER}` });
  await back.page.locator('#plus-status', { hasText: 'Оплачено' }).waitFor();
  assert.equal(new URL(back.page.url()).search, '');
  await back.page.locator('#plus-mine:not([hidden])').waitFor();
  const mine = await back.page.locator('#plus-mine').innerText();
  assert.match(mine, /Действует до[\s\S]*5 июня 2027/);
  assert.match(mine, /6 месяцев · 699 ₽[\s\S]*тест[\s\S]*чек готовится/);
  assert.deepEqual(back.errors, []);
  await back.context.close();
  assert.deepEqual(errors, []);
});

test('оплата не прошла — честно, денег нет', async () => {
  const { context, page } = await plusPage({ role: 'admin', query: `?order=${ORDER}`, check: 'canceled' });
  await page.locator('#plus-status', { hasText: 'не прошла' }).waitFor();
  assert.ok(await page.locator('#plus-mine').isHidden());
  await context.close();
});

test('администратор: ссылка на чек — только «Мой налог»; покупатель видит «Чек»', async () => {
  const { context, page, state } = await plusPage({ role: 'admin' });
  const input = page.locator('#plus-adm input[data-order]');
  await input.waitFor();
  await input.fill('https://evil.example/print');
  await page.locator('.plus-adm-save').click();
  assert.equal(await page.locator('.plus-adm-save').innerText(), 'Не та ссылка');
  assert.equal(state.receipt, '');
  await input.fill(RECEIPT);
  await page.locator('.plus-adm-save').click();
  await page.locator('.plus-adm-save', { hasText: 'Сохранено' }).waitFor();
  assert.equal(state.receipt, RECEIPT);
  await context.close();

  const buyer = await plusPage({ plus: { until: '2027-06-05T12:00:00Z', active: true, orders: [
    { id: ORDER, no: '0B5E7C1A', days: 180, amount: 699, status: 'paid', test: false, paid_at: '2026-12-08T09:00:00Z', receipt: RECEIPT },
    { id: 'x', no: '1', days: 30, amount: 149, status: 'paid', test: false, paid_at: '2026-12-08T09:00:00Z', receipt: 'javascript:alert(1)' }] } });
  const rc = buyer.page.locator('#plus-mine a.plus-o-rc');
  await rc.first().waitFor();
  assert.equal(await rc.count(), 1, 'ссылка не с nalog.ru не показывается');
  assert.equal(await rc.getAttribute('href'), RECEIPT);
  assert.equal(await rc.getAttribute('rel'), 'noopener noreferrer');
  await buyer.context.close();
});

test('320 px с очень крупным текстом в обеих темах: «Мой Плюс» и оплаты администратора не вылезают', async () => {
  for (const theme of ['dark', 'light']) {
    const { context, page, errors } = await plusPage({ width: 320, theme, text: 'xl', role: 'admin', plus: { until: '2027-06-05T12:00:00Z', active: true, orders: [
      { id: ORDER, no: '0B5E7C1A', days: 365, amount: 1190, status: 'paid', test: false, paid_at: '2026-12-08T09:00:00Z', receipt: RECEIPT }] } });
    await page.locator('#plus-adm input').waitFor();
    await page.locator('#plus-mine:not([hidden])').waitFor();
    const bad = await page.evaluate(() => {
      const r = [];
      if (document.documentElement.scrollWidth > innerWidth + 1) r.push('страница ' + document.documentElement.scrollWidth);
      for (const el of document.querySelectorAll('#plus-mine, #plus-adm, .plus-orders li')) if (el.scrollWidth > el.clientWidth + 1) r.push(el.id || el.className);
      return r;
    });
    assert.deepEqual(bad, [], theme);
    if (process.env.CABINA_SHOTS) {
      await page.locator('#plus-mine').screenshot({ path: `${process.env.CABINA_SHOTS}/mine-${theme}-320.png` });
      await page.locator('#plus-adm').screenshot({ path: `${process.env.CABINA_SHOTS}/adm-${theme}-320.png` });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('платили из приложения с экрана «Домой», ЮKassa вернула в браузер — «Вернитесь в приложение CABINA», пустой CABINA нет', async () => {
  for (const width of [390, 320]) for (const theme of ['dark', 'light']) {
    const { context, page, errors, log } = await plusPage({ width, theme, account: false, query: `?order=${ORDER}&app=1` });
    await page.locator('#plus-ret').waitFor();
    assert.match(await page.locator('#plus-ret').innerText(), /Вернитесь в приложение CABINA[\s\S]*Плюс включится там сам[\s\S]*Готово/);
    assert.ok(await page.locator('.plus-back').isHidden(), 'стрелки в «пустую» CABINA нет');
    assert.ok(await page.locator('#plus-pay').isHidden(), 'тарифов и кнопки оплаты нет');
    assert.equal(new URL(page.url()).search, '', 'номер заказа убран из адреса');
    assert.ok(!log.some((x) => x[0] === '/pay/v1/check'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `без прокрутки вбок, ${width} ${theme}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('с экрана «Домой»: заказ помечен для ЮKassa (app), после возвращения в приложение оплата проверяется сама', async () => {
  const { context, page, errors, log } = await plusPage({ role: 'admin', mode: 'live', standalone: true });
  await page.locator('#plus-adm h2').waitFor();
  await page.locator('.plus-buy').scrollIntoViewIfNeeded(); // 2.54.5: кнопка оплаты появляется у тарифов
  await page.locator('#plus-pay').click();
  await page.waitForURL(/yoomoney\.ru/);
  const create = log.find((x) => x[0] === '/pay/v1/create');
  assert.equal(create[1].app, true);
  await page.goto(env.url + 'data/plus.html');   // закрыли окно ЮKassa — снова приложение, без ?order=
  await page.locator('#plus-mine:not([hidden])').waitFor();
  assert.match(await page.locator('#plus-status').innerText(), /Оплачено/);
  assert.equal(await page.evaluate(() => localStorage.getItem('cabina-plus-pending')), null);
  assert.ok(await page.locator('#plus-ret').isHidden());
  assert.deepEqual(errors, []);
  await context.close();
});
