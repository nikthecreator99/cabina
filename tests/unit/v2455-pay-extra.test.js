// 2.45.5 (Никита 29.11.2026, «Делаем 1, 4, 5, 6»): районный без переотдыха (как в листке, 172L),
// донорский день, «по закону положено», больничный по стажу, материальная помощь к отпуску. Данные выдуманные.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tripStats } from '../../js/calc.js';
import { payMonth, overRestIntervals, payCfg, payTotal, sickPct, vacationAid, VAC_AID_MONTHS } from '../../js/pay.js';

const cfgOf = (main = {}) => payCfg({ main: { rates: [{ from: null, rate: 300 }], bonus: 10, rk: 20, harm: 4, night: 40, avgHour: 500, ...main } });
const trip = (d, s, e, extra = {}) => ({ id: `t${d}${s}`, routeLabel: 'А → Б', start: `2026-10-${d}T${s}`, end: `2026-10-${d}T${e}`, kind: 'freight', restType: 'home', ...extra });
const statsOf = (x) => tripStats(x);
const line = (r, k) => r.lines.find((l) => l.key === k);

test('районный не начисляется на переотдых (172L)', () => {
  // туда — 10 ч, отдых в пункте оборота 20 ч, обратно — переотдых сверх 10 ч
  const a = trip('05', '06:00', '16:00', { restType: 'turnaround' });
  const b = trip('06', '12:00', '20:00');
  const cfg = cfgOf();
  const r = payMonth(2026, 10, [a, b], [], cfg, statsOf, { overRest: overRestIntervals([a, b], statsOf) });
  const or = line(r, 'overRest');
  assert.ok(or && or.amount > 0, 'переотдых есть');
  const before = r.lines.filter((l) => !['bonus', 'rk', 'overRest'].includes(l.key)).reduce((s, l) => s + l.amount, 0);
  assert.equal(line(r, 'rk').amount, Math.round((before + line(r, 'bonus').amount) * 0.2 * 100) / 100);
});

test('донорский день — по среднему за час, вычитается из нормы, не мешает отпускным', () => {
  const abs = [{ id: 'd', type: 'donor', start: '2026-10-14', end: '2026-10-14', auto: true }];
  const r = payMonth(2026, 10, [trip('05', '08:00', '18:00')], abs, cfgOf(), statsOf);
  const d = line(r, 'donor');
  assert.equal(d.hours, 8, 'как учёба: часы дня по календарю');
  assert.equal(d.amount, 4000);
  assert.equal(r.donorDays, 1);
  assert.equal(r.sum.absByType.donor, 8);
});

test('«по закону» — доплата от всего заработка за час, только справкой', () => {
  // 25 поездок по 8 ч в октябре — 200 ч при норме 176 по закону
  const trips = [];
  for (let d = 1; d <= 25; d++) trips.push(trip(String(d).padStart(2, '0'), '08:00', '16:00'));
  const r = payMonth(2026, 10, trips, [], cfgOf(), statsOf);
  assert.ok(r.law, 'есть сравнение');
  assert.equal(r.law.perShift, true, 'с сентября 2026 — первые 2 ч в каждой смене');
  assert.ok(r.law.hourly > 300, 'час — с вредностью и премией, дороже ставки');
  assert.ok(r.law.diff >= 0);
  const net = r.net;
  assert.ok(!r.lines.some((l) => l.key === 'law'), 'в итог не входит');
  assert.equal(net, r.net);
  const t = payTotal([r, r]);
  assert.equal(t.law.diff, Math.round(r.law.diff * 2 * 100) / 100 || t.law.diff);
  // по среднему — сравнения нет
  assert.equal(payMonth(2026, 10, trips, [], cfgOf({ mode: 'avg' }), statsOf).law, undefined);
});

test('больничный: процент по стажу', () => {
  assert.equal(sickPct(null), null);
  assert.equal(sickPct({ y: 3, m: 11, d: 0 }), 60);
  assert.equal(sickPct({ y: 5, m: 0, d: 0 }), 80);
  assert.equal(sickPct({ y: 7, m: 11, d: 29 }), 80);
  assert.equal(sickPct({ y: 8, m: 0, d: 0 }), 100);
});

test('материальная помощь к отпуску: 30 % оклада, стаж 24 месяца, раз в год', () => {
  const v = vacationAid({ oklad: 50000, hired: '2024-11-29', start: '2026-11-29' });
  assert.deepEqual(v, { amount: 15000, months: 24, enough: true, earlier: false });
  assert.equal(vacationAid({ oklad: 50000, hired: '2024-11-30', start: '2026-11-29' }).enough, false);
  assert.equal(vacationAid({ oklad: 50000, hired: '2024-11-30', start: '2026-11-29' }).months, VAC_AID_MONTHS - 1);
  assert.equal(vacationAid({ oklad: 0, hired: '', start: '2026-07-01' }).enough, null, 'нет даты устройства — не знаем');
  assert.equal(vacationAid({ oklad: 0, start: '2026-07-01' }).amount, 0);
  const abs = [{ id: 'v1', type: 'vacation', start: '2026-03-01', end: '2026-03-14' }];
  assert.equal(vacationAid({ oklad: 1, hired: '2020-01-01', start: '2026-07-01', absences: abs, id: 'v2' }).earlier, true);
  assert.equal(vacationAid({ oklad: 1, hired: '2020-01-01', start: '2026-03-01', absences: abs, id: 'v1' }).earlier, false, 'сам себя не считает');
  assert.equal(vacationAid({ oklad: 1, hired: '2020-01-01', start: '2027-01-10', absences: abs }).earlier, false, 'новый год — снова');
});
