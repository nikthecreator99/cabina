// Главная: один и тот же локомотив не повторяется просто номером (просьба Никиты 08.12.2026). Данные выдуманные.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locoChips } from '../../js/store.js';

const T = (extra) => ({ id: 't', start: '2026-10-20T05:00', end: '2026-10-20T15:00', kind: 'freight', locoType: '2ЭС5К', locoNumber: '355', ...extra });
const L = (start, extra) => ({ id: 'l' + start, start: '2026-10-20T' + start, locoType: '2ЭС5К', locoNumber: '355', ...extra });
const show = (t) => locoChips(t).map((c) => `${c.type} ${c.number}${c.kindLabel ? ' · ' + c.kindLabel : ''}`);

test('один локомотив без смены — без вида движения', () => {
  assert.deepEqual(show(T()), ['2ЭС5К 355']);
});
test('тот же локомотив, тот же вид (сменился только участок) — один значок', () => {
  assert.deepEqual(show(T({ legs: [L('09:00', { routeId: 'x' })] })), ['2ЭС5К 355']);
  assert.deepEqual(show(T({ legs: [L('09:00', { locoType: '2эс5к', locoNumber: ' 355 ' })] })), ['2ЭС5К 355'], 'регистр и пробелы не важны');
});
test('тот же локомотив — грузом, потом резервом: у каждого мелко вид', () => {
  assert.deepEqual(show(T({ legs: [L('09:00', { kind: 'reserve' })] })), ['2ЭС5К 355 · груз', '2ЭС5К 355 · резерв']);
});
test('разные локомотивы одного вида — без вида; разного — с видом', () => {
  assert.deepEqual(show(T({ legs: [L('09:00', { locoNumber: '700' })] })), ['2ЭС5К 355', '2ЭС5К 700']);
  assert.deepEqual(show(T({ kind: 'reserve', legs: [L('09:00', { locoNumber: '700', kind: 'shunt' })] })), ['2ЭС5К 355 · резерв', '2ЭС5К 700 · манёвры']);
});
test('вид у смены берётся из поездки, если своего нет; без локомотива — пропускается', () => {
  assert.deepEqual(show(T({ kind: 'passenger', legs: [L('09:00')] })), ['2ЭС5К 355']);
  assert.deepEqual(show(T({ locoType: '', locoNumber: '', legs: [L('09:00', { kind: 'reserve' })] })), ['2ЭС5К 355']);
});
