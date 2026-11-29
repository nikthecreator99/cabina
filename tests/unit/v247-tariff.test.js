// 2.47: «Заполнить по расчётному листку», «За свой счёт» и «Другое» в норме
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slipValues, ratesWith } from '../../js/tariff-slip.js';
import { parsePayslip } from '../../js/payslip-parse.js';
import { absCutsNorm, absenceHoursByMonth } from '../../js/calc.js';

const SLIP = [
  'Расчетный листок за октябрь месяц 2026 года',
  'Оклад/Тариф 291,50',
  'октябрь Оплата 004L 150,00/ 43725,00',
  'октябрь ДоплНочн 023L 50,00/ 40,00 5830,00',
  'октябрь ДоплВредн 057L 150,00/ 4,00 1749,00',
  'октябрь РайонКоэф 026A 20,00 10000,00',
  'сентябрь ДоплНочн 023L 2,00/ 35,00 100,00',
].join('\n');

test('из листка — ставка с 1-го числа его месяца и проценты доплат этого месяца', () => {
  const f = slipValues(parsePayslip(SLIP));
  assert.equal(f.from, '2026-10-01');
  assert.deepEqual(Object.fromEntries(f.items.map((x) => [x.k, x.value])), { rate: 291.5, night: 40, harm: 4, rk: 20 });
});

test('пустой или чужой листок — ничего не подставляем', () => {
  assert.deepEqual(slipValues(parsePayslip('просто текст')).items, []);
  assert.deepEqual(slipValues(null).items, []);
});

test('ставка из листка ложится в историю, старые месяцы не меняются', () => {
  assert.deepEqual(ratesWith([], 300, '2026-10-01'), [{ from: null, rate: 300 }]);
  const r = ratesWith([{ from: null, rate: 280 }, { from: '2026-10-01', rate: 290 }], 300, '2026-10-01');
  assert.deepEqual(r, [{ from: null, rate: 280 }, { from: '2026-10-01', rate: 300 }]);
  assert.equal(ratesWith([{ from: null, rate: 280 }], 300, '2026-11-01').length, 2);
});

test('«За свой счёт» и «Другое» без вычета не уменьшают норму', () => {
  assert.equal(absCutsNorm({ type: 'unpaid' }), false);
  assert.equal(absCutsNorm({ type: 'other', norm: false }), false);
  assert.equal(absCutsNorm({ type: 'other', norm: true }), true);
  assert.equal(absCutsNorm({ type: 'biz' }), true);
  assert.deepEqual(absenceHoursByMonth({ type: 'unpaid', start: '2026-11-02', end: '2026-11-03' }), { '2026-11': 0 });
  assert.ok(absenceHoursByMonth({ type: 'biz', start: '2026-11-02', end: '2026-11-03' })['2026-11'] > 0);
});
