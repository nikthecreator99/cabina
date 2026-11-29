// 2.45.5 (Никита 29.11.2026): приехали пассажиром, на другой локомотив не пересели — время от прибытия
// пассажиром до окончания работы считается ожиданием следования (018M): голый тариф, без премии и без доплат за тяжёлый поезд.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tripStats, afterPassWait } from '../../js/calc.js';
import { payMonth, tripPay, payCfg } from '../../js/pay.js';

const T = (extra = {}) => ({ id: 't', routeId: 'r1', routeLabel: 'А → Б', start: '2026-10-14T06:00', end: '2026-10-14T21:30', kind: 'freight', ...extra });
// 12 ч на локомотиве, ожидание 1 ч, пассажиром 2 ч, потом полчаса до сдачи
const back = () => T({
  waiting: [{ id: 'w', start: '2026-10-14T18:00', end: '2026-10-14T19:00' }],
  passenger: [{ id: 'p', start: '2026-10-14T19:00', end: '2026-10-14T21:00' }],
});

test('хвост после следования пассажиром — ожидание, а не работа на локомотиве', () => {
  const t = back();
  assert.deepEqual(afterPassWait(t), { id: 'after-pass', start: '2026-10-14T21:00', end: '2026-10-14T21:30' });
  const st = tripStats(t);
  assert.equal(st.work, 15.5 * 60);
  assert.equal(st.pass, 120);
  assert.equal(st.wait, 90, 'час ожидания + полчаса после прибытия');
  assert.equal(st.work - st.wait - st.pass, 12 * 60, 'на локомотиве — 12 ч');
});

test('когда хвоста нет', () => {
  // ехали пассажиром на явку, потом работали — это работа на локомотиве
  const first = T({ passenger: [{ id: 'p', start: '2026-10-14T06:00', end: '2026-10-14T08:00' }] });
  assert.equal(afterPassWait(first), null);
  assert.equal(tripStats(first).wait, 0);
  // приехали пассажиром и пересели на другой локомотив
  const legs = { ...back(), legs: [{ id: 'l', start: '2026-10-14T21:05', routeId: 'r1' }] };
  assert.equal(afterPassWait(legs), null);
  // следование до самого конца поездки или после него
  assert.equal(afterPassWait(T({ passenger: [{ id: 'p', start: '2026-10-14T19:00', end: '2026-10-14T21:30' }] })), null);
  assert.equal(afterPassWait(T({ passenger: [{ id: 'p', start: '2026-10-14T21:30', end: '2026-10-14T23:00' }] })), null);
  // без следования
  assert.equal(afterPassWait(T()), null);
  // следование без окончания у законченной поездки заканчивается вместе с ней
  assert.equal(afterPassWait(T({ passenger: [{ id: 'p', start: '2026-10-14T19:00', end: '' }] })), null);
});

test('ожидание: голый тариф + районный, без премии и без доплаты за тяжёлый поезд', () => {
  const cfg = { ...payCfg({ main: { rates: [{ from: null, rate: 300 }], bonus: 10, rk: 20, harm: 4, heavy: 15, night: 0 } }), norms: { r1: { weight: 5199, length: 59 } } };
  const t = { ...back(), weight: 6000 };
  const r = payMonth(2026, 10, [t], [], cfg, (x) => tripStats(x));
  const line = (k) => r.lines.find((l) => l.key === k);
  assert.equal(line('wait').hours, 1.5);
  assert.equal(line('wait').amount, 450);
  assert.equal(line('heavy').hours, 12, 'тяжёлый — только часы на локомотиве');
  assert.equal(line('harm').hours, 15.5, 'вредность — на все часы, и на ожидание');
  const work = r.lines.filter((l) => !['bonus', 'rk', 'ndfl', 'union', 'pension', 'alimony'].includes(l.key) && l.key !== 'sick' && l.key !== 'study').reduce((s, l) => s + l.amount, 0);
  assert.equal(line('bonus').amount, Math.round((work - 450) * 0.1 * 100) / 100, 'премия без ожидания');
  assert.equal(line('rk').amount, Math.round((work + line('bonus').amount) * 0.2 * 100) / 100, 'районный — и на ожидание');
  // за поездку — так же
  const p = tripPay(t, tripStats(t), cfg);
  assert.ok(Math.abs(p.gross - ((work - 450) * 1.1 + 450) * 1.2) < 0.02, `поездка: ${p.gross}`);
});
