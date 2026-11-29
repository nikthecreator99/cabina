// 2.48.1 (просьба Никиты): «Заполнить по расчётному листку» находит и удержания — профсоюз, корп. пенсию, алименты.
// Процент — от «Всего начислено» (алименты — от начисленного за вычетом НДФЛ), как CABINA их и считает. Данные выдуманные.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { slipValues } from '../../js/tariff-slip.js';
import { parsePayslip } from '../../js/payslip-parse.js';
import { typesFor } from '../../js/forms.js';

const SLIP = [
  'Расчетный листок за октябрь месяц 2026 года',
  'Оклад/Тариф 291,50',
  'октябрь Оплата 004L 150,00/ 43725,00',
  'октябрь РайонКоэф 026A 20,00 10000,00',
  'Всего начислено 61304,00',
  'октябрь ВзносПрофсоюз 902A 613,04',
  'октябрь УдержВзносКорпПенсия 921A 1226,08',
  'октябрь Алименты 951A 13333,62',
  'сентябрь Алименты 951A 500,00',
  'Справочно НДФЛ',
  'Удержано 13% 7969,52',
].join('\n');

test('удержания из листка — процентом от начисленного, алименты — после НДФЛ', () => {
  const f = slipValues(parsePayslip(SLIP));
  const ded = Object.fromEntries(f.items.filter((x) => x.ded).map((x) => [x.k, x.value]));
  assert.deepEqual(ded, { union: 1, pension: 2, alimony: 25 });
  assert.equal(f.items.find((x) => x.k === 'alimony').sum, 13333.62, 'строки прошлых месяцев не берём');
  assert.equal(f.items.find((x) => x.k === 'rate').value, 291.5);
});

test('странный процент удержания (больше разумного) не предлагаем', () => {
  const f = slipValues(parsePayslip(['Расчетный листок за октябрь месяц 2026 года', 'Всего начислено 1000,00', 'октябрь ВзносПрофсоюз 902A 500,00'].join('\n')));
  assert.equal(f.items.some((x) => x.k === 'union'), false);
});

test('типы локомотива: без ввода — 4 самых частых, с вводом — совпадения', () => {
  const trip = (t) => ({ locoType: t, locoNumber: '1', start: '2026-10-01T08:00', end: '2026-10-01T10:00' });
  const trips = [...Array(5)].map(() => trip('2ЭС5К')).concat([trip('ВЛ80С'), trip('ВЛ80С'), trip('ВЛ80С'), trip('3ЭС5К'), trip('3ЭС5К'), trip('ВЛ10'), trip('ВЛ11М')]);
  const types = ['ВЛ11М', 'ВЛ10', '3ЭС5К', 'ВЛ80С', '2ЭС5К', '2ТЭ10М'];
  const top = typesFor(types, '', trips);
  assert.equal(top.length, 4);
  assert.deepEqual(top.slice(0, 3), ['2ЭС5К', 'ВЛ80С', '3ЭС5К']);
  assert.ok(typesFor(types, '2ТЭ10М', trips).includes('2ТЭ10М'), 'выбранный — среди четырёх');
  assert.deepEqual(typesFor(types, 'вл', trips).sort(), ['ВЛ10', 'ВЛ11М', 'ВЛ80С']);
  assert.deepEqual(typesFor(types, 'тэ', trips), ['2ТЭ10М']);
});
