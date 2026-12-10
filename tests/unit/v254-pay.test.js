// Сервис оплаты «CABINA Плюс» (server/pay): адреса ЮKassa, что уходит в ЮKassa, проверка платежа и уведомлений.
// Сеть подменена: ни ЮKassa, ни базы здесь нет. Все номера — выдуманные.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ipAllowed, parseNotice, paymentRequest, paymentMatches } from '../../server/pay/core.mjs';
import { create, check, notify } from '../../server/pay/server.mjs';

const ORDER = '0b5e7c1a-2d3f-4a5b-8c9d-0e1f2a3b4c5d';
const PAY = '2f1e3d4c-000f-5000-9000-1d2f3a4b5c6d';
const TOKEN = 'aaa.bbb.ccc';
const YK_IP = '185.71.76.5';

test('уведомления — только с адресов ЮKassa', () => {
  for (const ip of ['185.71.76.0', '185.71.76.31', '185.71.77.10', '77.75.153.127', '77.75.156.11', '77.75.156.35',
    '77.75.154.200', '::ffff:185.71.76.3', '2a02:5180:0:1::5']) assert.ok(ipAllowed(ip), ip);
  for (const ip of ['185.71.76.32', '77.75.153.128', '77.75.156.12', '8.8.8.8', '', 'abc', '2a02:5181::1', '999.1.1.1', '127.0.0.1'])
    assert.ok(!ipAllowed(ip), ip);
});

test('в ЮKassa уходит только сумма, название срока и номер заказа', () => {
  const r = paymentRequest({ id: ORDER, amount: 699, title: 'CABINA Плюс на 6 месяцев' }, 'https://cabina-app.ru/data/plus.html');
  assert.deepEqual(r, {
    amount: { value: '699.00', currency: 'RUB' }, capture: true,
    confirmation: { type: 'redirect', return_url: `https://cabina-app.ru/data/plus.html?order=${ORDER}` },
    description: 'CABINA Плюс на 6 месяцев, заказ № 0B5E7C1A', metadata: { order: ORDER },
  });
  assert.ok(!('receipt' in r), 'чек самозанятого ЮKassa больше не регистрирует — без receipt');
  assert.equal(paymentRequest({ id: ORDER, amount: 149, title: 'x' }, 'https://cabina-app.ru/data/plus.html', true).confirmation.return_url,
    `https://cabina-app.ru/data/plus.html?order=${ORDER}&app=1`);
});

test('разбор уведомления и проверка платежа', () => {
  assert.equal(parseNotice(null), null);
  assert.equal(parseNotice({ type: 'notification', event: 'payment.succeeded', object: { id: '../x' } }), null);
  assert.deepEqual(parseNotice({ type: 'notification', event: 'payment.succeeded', object: { id: PAY } }), { event: 'payment.succeeded', id: PAY });
  assert.equal(parseNotice({ type: 'notification', event: 'payment.waiting_for_capture', object: { id: PAY } }).skip, true);
  const order = { id: ORDER, payment: PAY, amount: 149 };
  const p = { id: PAY, metadata: { order: ORDER }, amount: { value: '149.00', currency: 'RUB' }, test: false };
  assert.ok(paymentMatches(p, order, false));
  assert.ok(!paymentMatches(p, order, true), 'тестовый магазин не включает настоящий Плюс и наоборот');
  assert.ok(!paymentMatches({ ...p, amount: { value: '1.00', currency: 'RUB' } }, order, false));
  assert.ok(!paymentMatches({ ...p, metadata: { order: 'x' } }, order, false));
});

// Подменная сеть: база и ЮKassa в памяти
function fakes({ mode = 'live', payStatus = 'succeeded', testShop = false } = {}) {
  const log = [];
  const order = { id: ORDER, status: 'new', payment: null, amount: 149, days: 30, test: testShop, title: 'CABINA Плюс на 1 месяц' };
  const yk = () => ({ id: PAY, status: payStatus, paid: payStatus === 'succeeded', amount: { value: '149.00', currency: 'RUB' },
    metadata: { order: ORDER }, test: testShop, confirmation: { confirmation_url: 'https://yoomoney.ru/checkout/payments/v2/contract?orderId=x' } });
  const cfg = {
    mode, shop: '123', secret: 'test_x', dbToken: 'svc.tok.en', returnUrl: 'https://cabina-app.ru/data/plus.html',
    rest: async (fn, body, token) => {
      log.push([fn, token === 'svc.tok.en' ? 'svc' : 'user', body]);
      if (fn === 'plus_order_new') return { ok: true, data: { id: ORDER, amount: 149, days: 30, title: order.title } };
      if (fn === 'pay_attach') { order.payment = body.p_payment; order.status = 'pending'; return { ok: true, data: null }; }
      if (fn === 'plus_order_mine') return { ok: true, data: { id: ORDER, status: order.status, payment: order.payment } };
      if (fn === 'pay_order') return { ok: true, data: { ...order } };
      if (fn === 'pay_paid') { order.status = 'paid'; return { ok: true, data: { until: '2027-01-06T12:00:00Z' } }; }
      if (fn === 'pay_canceled') { order.status = 'canceled'; return { ok: true, data: null }; }
      if (fn === 'pay_refunded') return { ok: true, data: null };
      return { ok: false, status: 404, data: null };
    },
    ykCreate: async (body, key) => { log.push(['yk:create', key, body]); return { ok: true, data: yk() }; },
    ykGet: async (kind, id) => {
      log.push(['yk:get', kind, id]);
      return { ok: true, data: kind === 'refunds' ? { id, status: 'succeeded', payment_id: PAY } : yk() };
    },
  };
  return { cfg, log, order };
}

test('создание платежа: заказ — от имени человека, привязка — ролью сервиса; выключено — 503', async () => {
  const { cfg, log } = fakes();
  const r = await create(TOKEN, { days: 30 }, cfg);
  assert.equal(r.status, 200);
  assert.match(r.body.url, /^https:\/\/yoomoney\.ru\//);
  assert.deepEqual(log.map((x) => x.slice(0, 2)), [['plus_order_new', 'user'], ['yk:create', ORDER], ['pay_attach', 'svc']]);
  assert.equal(log[0][2].p_test, false);
  assert.equal((await create(TOKEN, { days: 31 }, cfg)).status, 400);
  assert.equal((await create('', { days: 30 }, cfg)).status, 401);
  assert.equal((await create(TOKEN, { days: 30 }, { ...cfg, mode: 'off' })).status, 503);
  assert.equal((await create(TOKEN, { days: 30 }, { ...cfg, secret: '' })).status, 503);
  // тестовый режим: в базу — p_test, и платёж от боевого магазина не принимается
  const t = fakes({ mode: 'test' });
  assert.equal((await create(TOKEN, { days: 30 }, t.cfg)).status, 502);
  assert.equal(t.log[0][2].p_test, true);
});

test('уведомление: чужой адрес — 403; платёж перепроверяется у ЮKassa; повтор безопасен', async () => {
  const { cfg, log, order } = fakes();
  await create(TOKEN, { days: 30 }, cfg);
  const body = { type: 'notification', event: 'payment.succeeded', object: { id: PAY, status: 'succeeded' } };
  assert.equal((await notify('8.8.8.8', body, cfg)).status, 403);
  assert.equal(order.status, 'pending');
  const r = await notify(YK_IP, body, cfg);
  assert.equal(r.status, 200);
  assert.equal(order.status, 'paid');
  assert.ok(log.some((x) => x[0] === 'yk:get' && x[2] === PAY), 'спросили ЮKassa');
  // «оплачено» в уведомлении, а у ЮKassa — нет: не включаем
  const f = fakes({ payStatus: 'pending' });
  await create(TOKEN, { days: 30 }, f.cfg);
  await notify(YK_IP, body, f.cfg);
  assert.equal(f.order.status, 'pending');
  // неизвестный платёж — 200 без действий
  const g = fakes();
  assert.equal((await notify(YK_IP, body, g.cfg)).status, 200);
  assert.ok(!g.log.some((x) => x[0] === 'pay_paid'));
});

test('возврат и отмена; «проверить мой заказ»', async () => {
  const a = fakes({ payStatus: 'canceled' });
  await create(TOKEN, { days: 30 }, a.cfg);
  assert.equal((await check(TOKEN, { order: ORDER }, a.cfg)).body.status, 'canceled');
  const b = fakes();
  await create(TOKEN, { days: 30 }, b.cfg);
  assert.equal((await check(TOKEN, { order: 'x' }, b.cfg)).status, 400);
  assert.equal((await check(TOKEN, { order: ORDER }, b.cfg)).body.status, 'paid');
  const r = await notify(YK_IP, { type: 'notification', event: 'refund.succeeded', object: { id: PAY } }, b.cfg);
  assert.equal(r.status, 200);
  assert.ok(b.log.some((x) => x[0] === 'pay_refunded' && x[2].p_payment === PAY));
});

test('цены на странице Плюса, в оферте и на сервере — одни и те же', () => {
  const sql = readFileSync(new URL('../../server/migrations/0019_plus.sql', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../../data/plus.html', import.meta.url), 'utf8');
  const server = [...sql.matchAll(/\((\d+), (\d+), 'CABINA Плюс/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.deepEqual(server, [[30, 149], [90, 399], [180, 699], [365, 1190]]);
  const page = [...html.matchAll(/data-price="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(page, server.map((x) => x[1]));
  const days = [...html.matchAll(/data-days="(\d+)"/g)].map((m) => Number(m[1]));
  assert.deepEqual(days, server.map((x) => x[0]), 'у каждого тарифа на странице — data-days, как на сервере');
});

test('редакция оферты в заказе — та, что на странице оферты', () => {
  const sql = readFileSync(new URL('../../server/migrations/0019_plus.sql', import.meta.url), 'utf8');
  const oferta = readFileSync(new URL('../../data/oferta.html', import.meta.url), 'utf8');
  const [, y, m, d] = /'plus_offer', '(\d{4})-(\d{2})-(\d{2})'/.exec(sql);
  const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  assert.match(oferta, new RegExp(`Редакция от ${Number(d)} ${months[Number(m) - 1]} ${y} г\\.`));
});
