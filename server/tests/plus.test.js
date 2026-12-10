// Сервер, шаг 19: «CABINA Плюс» — заказы, оплата через ЮKassa, срок Плюса.
// Главные вопросы: можно ли включить Плюс себе без оплаты? Видит ли чужой мои оплаты? Может ли сервис оплаты
// что-то кроме отметок оплаты? Видит ли администратор почту или id покупателя? Все данные — выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb } from './db.js';

let db;
before(async () => { db = await startDb(); q("update private.config set value = 'on' where key = 'plus_open'"); });
after(async () => { await db?.stop(); });

const q = (text, who) => {
  const r = db.sql(text, who);
  assert.ok(r.ok, `ожидался успех: ${r.err}\n${text}`);
  return r.rows;
};
const fails = (text, who, re) => {
  const r = db.sql(text, who);
  assert.ok(!r.ok, `ожидался отказ:\n${text}`);
  assert.match(r.err, re);
};
const json = (text, who) => JSON.parse(q(text, who)[0]);
const pay = (text) => q(`set local role cabina_pay; ${text}`);
const payFails = (text, re) => fails(`set local role cabina_pay; ${text}`, undefined, re);

let n = 0;
function account({ admin = false } = {}) {
  const code = `PLS${++n}`.padEnd(10, 'X');
  q(`insert into private.invites (code_hash) values (private.hash_code('${code}'))`);
  const r = db.sql(`insert into auth.users (email, raw_user_meta_data)
    values ('p${n}@example.test', '{"consent":"privacy-8","invite":"${code}","platform":"web","version":"2.54.0"}'::jsonb) returning id`, 'auth');
  assert.ok(r.ok, r.err);
  const id = r.rows[0];
  if (admin) q(`update public.profiles set role = 'admin' where id = '${id}'`);
  return id;
}
let pn = 0;
const payId = () => `2f${String(++pn).padStart(6, '0')}-000f-5000-9000-1d2f3a4b5c6d`;
const order = (who, days = 30, testShop = false) => json(`select public.plus_order_new(${days}, ${testShop})`, who);
const mine = (who) => json('select public.my_plus()', who);
function paidOrder(who, days = 30) {
  const o = order(who, days);
  const p = payId();
  pay(`select public.pay_attach('${o.id}', '${p}')`);
  pay(`select public.pay_paid('${o.id}', '${p}', ${o.amount}, false)`);
  return { ...o, payment: p };
}

test('цены на сервере — как в оферте; чужого срока не бывает', () => {
  const me = account();
  assert.deepEqual([30, 90, 180, 365].map((d) => order(me, d).amount), [149, 399, 699, 1190]);
  fails('select public.plus_order_new(31)', me, /bad term/);
  fails('select public.plus_order_new(30)', 'anon', /permission denied|not signed in/);
});

test('включить Плюс себе нельзя: таблицы закрыты, функции сервиса оплаты — только у его роли', () => {
  const me = account();
  const o = order(me);
  for (const t of ['private.plus', 'private.plus_orders', 'private.plus_terms']) {
    fails(`select count(*) from ${t}`, me, /permission denied/);
    fails(`select count(*) from ${t}`, 'anon', /permission denied/);
  }
  fails(`insert into private.plus (user_id, until) values ('${me}', now() + interval '1 year')`, me, /permission denied/);
  fails(`select public.pay_attach('${o.id}', '${payId()}')`, me, /permission denied/);
  fails(`select public.pay_paid('${o.id}', null, 149, false)`, me, /permission denied/);
  fails(`select public.pay_refunded('x')`, me, /permission denied/);
  assert.equal(mine(me).active, false);
  // и сервис оплаты не видит ничего, кроме своих функций
  payFails('select count(*) from public.cards', /permission denied/);
  payFails('select count(*) from private.plus', /permission denied/);
  payFails(`select public.plus_order_new(30)`, /permission denied/);
  payFails(`select public.admin_plus_orders()`, /permission denied/);
});

test('оплата: срок прибавляется, повтор уведомления ничего не меняет, сумма и платёж должны совпасть', () => {
  const me = account();
  const o = order(me, 30);
  const p = payId();
  pay(`select public.pay_attach('${o.id}', '${p}')`);
  payFails(`select public.pay_attach('${o.id}', '${payId()}')`, /bad order/);
  payFails(`select public.pay_paid('${o.id}', '${payId()}', 149, false)`, /payment mismatch/);
  payFails(`select public.pay_paid('${o.id}', '${p}', 1, false)`, /amount mismatch/);
  payFails(`select public.pay_paid('${o.id}', '${p}', 149, true)`, /amount mismatch/);
  pay(`select public.pay_paid('${o.id}', '${p}', 149, false)`);
  const first = mine(me);
  assert.equal(first.active, true);
  const days = (Date.parse(first.until) - Date.now()) / 864e5;
  assert.ok(days > 29.9 && days <= 30, `30 дней: ${days}`);
  pay(`select public.pay_paid('${o.id}', '${p}', 149, false)`);
  assert.equal(mine(me).until, first.until, 'повтор уведомления не продлевает');
  paidOrder(me, 90);
  const both = (Date.parse(mine(me).until) - Date.now()) / 864e5;
  assert.ok(both > 119.9 && both <= 120, `к оставшимся дням прибавилось 90: ${both}`);
  assert.equal(mine(me).orders.filter((x) => x.status === 'paid').length, 2);
});

test('отмена и возврат: отменённый не включает, после возврата Плюс заканчивается', () => {
  const me = account();
  const o = order(me);
  const p = payId();
  pay(`select public.pay_attach('${o.id}', '${p}')`);
  pay(`select public.pay_canceled('${o.id}', '${p}')`);
  payFails(`select public.pay_paid('${o.id}', '${p}', 149, false)`, /bad order/);
  assert.equal(mine(me).active, false);
});

test('возврат прекращает Плюс', () => {
  const me = account();
  const o = paidOrder(me);
  assert.equal(mine(me).active, true);
  pay(`select public.pay_refunded('${o.payment}')`);
  assert.equal(mine(me).active, false);
  assert.equal(mine(me).orders[0].status, 'refunded');
});

test('тестовый магазин — только администратор', () => {
  const me = account();
  const adm = account({ admin: true });
  fails('select public.plus_order_new(30, true)', me, /forbidden/);
  const o = order(adm, 30, true);
  const p = payId();
  pay(`select public.pay_attach('${o.id}', '${p}')`);
  payFails(`select public.pay_paid('${o.id}', '${p}', 149, false)`, /amount mismatch/);
  pay(`select public.pay_paid('${o.id}', '${p}', 149, true)`);
  assert.equal(mine(adm).orders[0].test, true);
});

test('пока оплата не открыта для всех — настоящий заказ только у администратора', () => {
  const me = account();
  const adm = account({ admin: true });
  q("update private.config set value = 'off' where key = 'plus_open'");
  try {
    fails('select public.plus_order_new(30, false)', me, /forbidden/);
    assert.equal(order(adm, 30, false).amount, 149);
  } finally {
    q("update private.config set value = 'on' where key = 'plus_open'");
  }
  assert.equal(order(me, 30, false).amount, 149);
});

test('чужой не видит мои оплаты; лимит заказов в день', () => {
  const a = account();
  const b = account();
  const o = paidOrder(a);
  assert.equal(mine(b).orders.length, 0);
  assert.equal(q(`select public.plus_order_mine('${o.id}')`, b)[0] ?? '', '');
  assert.equal(json(`select public.plus_order_mine('${o.id}')`, a).payment, o.payment);
  const c = account();
  for (let i = 0; i < 10; i++) order(c);
  fails('select public.plus_order_new(30)', c, /limit/);
});

test('администратор: оплаты без почты и id, чек — только ссылка «Мой налог»', () => {
  const adm = account({ admin: true });
  const me = account();
  const o = paidOrder(me, 180);
  fails('select public.admin_plus_orders()', me, /forbidden/);
  const list = json('select public.admin_plus_orders()', adm);
  const txt = JSON.stringify(list);
  assert.ok(!txt.includes(me) && !txt.includes('@example.test'), 'ни id, ни почты');
  assert.ok(list.year >= 699 && list.no_receipt >= 1);
  fails(`select public.admin_plus_receipt('${o.id}', 'https://evil.example/print')`, adm, /bad receipt/);
  fails(`select public.admin_plus_receipt('${o.id}', 'javascript:alert(1)')`, adm, /bad receipt/);
  fails(`select public.admin_plus_receipt('${o.id}', 'https://lknpd.nalog.ru/api/v1/receipt/123456789012/20abc3def4/print')`, me, /forbidden/);
  q(`select public.admin_plus_receipt('${o.id}', 'https://lknpd.nalog.ru/api/v1/receipt/123456789012/20abc3def4/print')`, adm);
  assert.match(mine(me).orders[0].receipt, /^https:\/\/lknpd\.nalog\.ru\//);
});

test('премиум-персонаж в карточке — только с Плюсом или у администратора', () => {
  const av = `'{"sex":"robot","hat":"peaked","bg":"ocean","mazut":true,"hair":"short"}'::jsonb`;
  const card = (who) => json(`select avatar from public.cards where user_id = '${who}'`, who);
  const me = account();
  q(`select public.save_card('Пётр', 'driver', null, ${av}, false)`, me);
  assert.deepEqual(card(me), { hair: 'short' });
  paidOrder(me);
  q(`select public.save_card('Пётр', 'driver', null, ${av}, false)`, me);
  assert.equal(card(me).sex, 'robot');
  const adm = account({ admin: true });
  q(`select public.save_card('Админ', 'driver', null, ${av}, false)`, adm);
  assert.equal(card(adm).hat, 'peaked');
});

test('удаление аккаунта: срок стирается, оплаченный заказ остаётся без связи с человеком; выгрузка — со своими оплатами', () => {
  const me = account();
  const o = paidOrder(me, 365);
  const ex = json('select public.export_my_data()', me);
  assert.equal(ex.plus.orders.length, 1);
  assert.match(ex.plus.orders[0].offer, /^2026-12-\d\d$/);
  q('select public.delete_my_account()', me);
  assert.equal(Number(q(`select count(*) from private.plus where user_id = '${me}'`)[0]), 0);
  assert.equal(q(`select user_id is null from private.plus_orders where id = '${o.id}'`)[0], 't');
  // неоплаченные старше 30 дней стираются
  const b = account();
  const old = order(b);
  q(`update private.plus_orders set created_at = now() - interval '31 days' where id = '${old.id}'`);
  q('select private.cleanup_logs()');
  assert.equal(Number(q(`select count(*) from private.plus_orders where id = '${old.id}'`)[0]), 0);
  assert.equal(Number(q(`select count(*) from private.plus_orders where id = '${o.id}'`)[0]), 1);
});

test('оплата пришла, а аккаунт уже удалён — заказ помечен для возврата, Плюс никому не включается', () => {
  const me = account();
  const o = order(me);
  const p = payId();
  pay(`select public.pay_attach('${o.id}', '${p}')`);
  q('select public.delete_my_account()', me);
  const r = JSON.parse(pay(`select public.pay_paid('${o.id}', '${p}', 149, false)`)[0]);
  assert.equal(r.orphan, true);
});
