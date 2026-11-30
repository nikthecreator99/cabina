// CABINA 2.51: «в одно лицо» (машинист без помощника) — поле solo у поездки и локомотива, доплата cfg.solo % × ставка × часы
// на локомотиве, статистика, передача напарнику, таблица. Все данные выдуманные.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S } from '../../js/store.js';
import { tripStats, legsOf, isSolo, parseLocal } from '../../js/calc.js';
import { tripPay, payMonth, payCfg, soloMin } from '../../js/pay.js';
import { encodeTrips, decodeShare } from '../../js/share.js';

const NOW = parseLocal('2026-10-20T12:00');
const T = (id, start, end, extra = {}) => ({ id, start, end, passenger: [], waiting: [], restType: 'turnaround', routeId: null, routeLabel: '', locoType: '', locoNumber: '', kind: 'freight', ...extra });

beforeEach(() => {
  S.trips = []; S.routes = []; S.absences = []; S.notes = [];
  S.settings = { ...S.settings, tz: 'Europe/Moscow' };
});

const cfgWith = (solo) => payCfg({ main: { rates: [{ from: null, rate: 400 }], bonus: 0, rk: 0, sn: 0, night: 0, harm: 0, heavy: 0, ...(solo == null ? {} : { solo }) } }, 'driver');

test('isSolo: грузовой, пассажирский и манёвры — да, резерв — нет; без поля — нет', () => {
  assert.equal(isSolo({ kind: 'freight', solo: true }), true);
  assert.equal(isSolo({ solo: true }), true, 'без вида — грузовой');
  assert.equal(isSolo({ kind: 'passenger', solo: true }), true);
  assert.equal(isSolo({ kind: 'shunt', solo: true }), true);
  assert.equal(isSolo({ kind: 'reserve', solo: true }), false);
  assert.equal(isSolo({ kind: 'freight' }), false);
  assert.equal(isSolo({ kind: 'freight', solo: 'true' }), false, 'только настоящее true');
});

test('доплата: процент × ставка × часы на локомотиве (без следования пассажиром), пусто — ничего', () => {
  const t = T('a', '2026-10-14T08:00', '2026-10-14T18:00', { solo: true, passenger: [{ id: 'p', start: '2026-10-14T16:00', end: '2026-10-14T18:00' }] });
  const st = tripStats(t);
  assert.equal(soloMin(t, st), 8 * 60, 'пассажиром — не в одно лицо');
  assert.equal(tripPay(t, st, cfgWith(20)).gross - tripPay(t, st, cfgWith(null)).gross, 640, '20% × 400 × 8 ч');
  const m = payMonth(2026, 10, [t], [], cfgWith(20), tripStats);
  assert.deepEqual((({ amount, pct, hours }) => ({ amount, pct, hours }))(m.lines.find((l) => l.key === 'solo')), { amount: 640, pct: 20, hours: 8 });
  assert.equal(payMonth(2026, 10, [t], [], cfgWith(null), tripStats).lines.some((l) => l.key === 'solo'), false);
});

test('смена локомотива: доплата только за часы того локомотива, где работали в одно лицо', () => {
  const t = T('b', '2026-10-14T05:00', '2026-10-14T17:00', { solo: true, legs: [{ id: 'l', start: '2026-10-14T11:00', kind: 'freight' }] });
  assert.deepEqual(legsOf(t).map((l) => l.solo === true), [true, false]);
  assert.equal(soloMin(t, tripStats(t)), 6 * 60);
});

test('напарнику: «в одно лицо» уходит и приходит, у резерва — нет', async () => {
  globalThis.location = { origin: 'https://cabina-app.ru', pathname: '/' };
  const code = await encodeTrips([
    T('c', '2026-10-14T05:00', '2026-10-14T11:00', { kind: 'shunt', solo: true, legs: [{ id: 'l', start: '2026-10-14T08:00', kind: 'passenger', solo: true }] }),
    T('d', '2026-10-15T05:00', '2026-10-15T11:00', { kind: 'reserve', solo: true }),
  ]);
  const { items } = await decodeShare(code, NOW);
  const [c, d] = items.map((x) => x.trip).sort((a, b) => a.start.localeCompare(b.start));
  assert.equal(c.kind, 'shunt'); assert.equal(c.solo, true);
  assert.equal(c.legs[0].kind, 'passenger'); assert.equal(c.legs[0].solo, true);
  assert.equal(d.kind, 'reserve'); assert.ok(!d.solo);
});
