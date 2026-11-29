// 2.47: «Режим труда и отдыха» — сверка поездок с приказом Минтранса № 339 (только в телефоне)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rtoCheck, continuousMin } from '../../js/rto.js';
import { tripStats, parseLocal } from '../../js/calc.js';

const keys = new Set(['2026-11']);
const now = parseLocal('2026-11-30T12:00');
const T = (id, start, end, extra = {}) => ({ id, start, end, passenger: [], waiting: [], restType: 'turnaround', ...extra });
const run = (trips) => rtoCheck(trips, (t) => tripStats(t), { keys, now });

test('без нарушений — пустые списки', () => {
  const R = run([
    T('a', '2026-11-02T08:00', '2026-11-02T16:00'),
    T('b', '2026-11-03T00:00', '2026-11-03T08:00', { restType: 'home' }),
    T('c', '2026-11-06T09:00', '2026-11-06T17:00', { restType: 'home' }),
  ]);
  assert.equal(R.trips, 3);
  for (const k of ['cont', 'turn', 'home', 'night', 'week']) assert.deepEqual(R[k], [], k);
});

test('непрерывная работа больше 12 ч, возвращение пассажиром не считается (п. 16, 17)', () => {
  const long = T('a', '2026-11-02T06:00', '2026-11-02T19:30', { restType: 'home' });
  const back = T('b', '2026-11-05T06:00', '2026-11-05T19:30', { restType: 'home', passenger: [{ id: 'p', start: '2026-11-05T15:00', end: '2026-11-05T19:30' }] });
  assert.equal(continuousMin(back, tripStats(back)), 9 * 60);
  const R = run([long, back]);
  assert.equal(R.cont.length, 1);
  assert.equal(R.cont[0].min, 13 * 60 + 30);
  assert.equal(R.cont[0].over, 90);
});

test('отдых в обороте меньше половины работы или 3 ч (п. 45)', () => {
  const R = run([
    T('a', '2026-11-02T06:00', '2026-11-02T16:00'),            // 10 ч работы — нужно 5 ч
    T('b', '2026-11-02T20:00', '2026-11-03T02:00', { restType: 'home' }), // отдых 4 ч
    T('c', '2026-11-05T06:00', '2026-11-05T10:00'),            // 4 ч работы — нужно 3 ч
    T('d', '2026-11-05T13:00', '2026-11-05T17:00', { restType: 'home' }), // ровно 3 ч — нормально
  ]);
  assert.equal(R.turn.length, 1);
  assert.equal(R.turn[0].min, 240);
  assert.equal(R.turn[0].need, 300);
});

test('домашний отдых меньше 16 ч (п. 43) и перерыв дольше 48 ч в обороте не проверяется', () => {
  const R = run([
    T('a', '2026-11-02T06:00', '2026-11-02T14:00', { restType: 'home' }),
    T('b', '2026-11-03T04:00', '2026-11-03T10:00'), // через 14 ч
    T('c', '2026-11-06T04:00', '2026-11-06T10:00', { restType: 'home' }), // после оборота прошло больше 48 ч
  ]);
  assert.equal(R.home.length, 1);
  assert.equal(R.home[0].min, 14 * 60);
  assert.equal(R.turn.length, 0);
});

test('ночью (0–5 ч) больше двух дней подряд (п. 19)', () => {
  const R = run([
    T('a', '2026-11-10T23:00', '2026-11-11T06:00', { restType: 'home' }),
    T('b', '2026-11-12T01:00', '2026-11-12T08:00', { restType: 'home' }),
    T('c', '2026-11-13T02:00', '2026-11-13T09:00', { restType: 'home' }),
  ]);
  assert.equal(R.night.length, 1);
  assert.equal(R.night[0].from, '2026-11-11');
  assert.equal(R.night[0].to, '2026-11-13');
  assert.equal(R.night[0].days, 3);
});

test('неделя без 42 ч непрерывного отдыха (п. 40)', () => {
  // неделя 16–22 ноября: поездки каждые сутки, самый долгий перерыв — 16 ч
  const trips = [];
  for (let d = 15; d <= 23; d++) trips.push(T(`t${d}`, `2026-11-${d}T08:00`, `2026-11-${d}T16:00`, { restType: 'home' }));
  const R = run(trips);
  const w = R.week.find((x) => new Date(x.at).getUTCDate() === 16);
  assert.ok(w, 'неделя 16–22 ноября отмечена');
  assert.equal(w.min, 16 * 60);
});

test('поездки других месяцев и «в пути» не считаются', () => {
  const R = run([
    T('a', '2026-10-02T06:00', '2026-10-02T19:30'),
    T('b', '2026-11-29T06:00', '', { restType: null }),
  ]);
  assert.equal(R.trips, 0);
  assert.equal(R.cont.length, 0);
});
