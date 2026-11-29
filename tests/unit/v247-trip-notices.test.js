// Отметки «коллега в поездке / поездка закончилась» (просьба Никиты 29.11.2026): только в телефоне, взаимно, без времени.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normTn, tnStep, tnInvites, phaseOf, tnWhen, TN_TTL, TN_LATER } from '../../js/trip-notices.js';

const SUB = '6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d';
const A = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const B = '11111111-2222-4333-8444-555555555555';
const T0 = Date.UTC(2026, 10, 29, 9);
const all = () => true;
const fresh = (watch = {}) => ({ ...normTn(null, SUB), watch });

test('фаза: поездка и оборот — «в отъезде», дома и выходной — «дома»', () => {
  for (const k of ['trip', 'rest', 'wait']) assert.equal(phaseOf(k), 'away');
  for (const k of ['soon', 'between', 'dayoff', 'abs']) assert.equal(phaseOf(k), 'home');
  assert.equal(phaseOf(''), '');
  assert.equal(phaseOf('???'), '');
});

test('первый снимок только запоминает, отметок нет; дальше — «в поездке» со станцией и «поездка закончилась»', () => {
  let st = tnStep(fresh({ [A]: true }), [{ id: A, kind: 'between' }], { now: T0, mutual: all });
  assert.equal(st.items.length, 0);
  st = tnStep(st, [{ id: A, kind: 'trip', dest: 'Ольховка' }], { now: T0 + 1, mutual: all });
  assert.deepEqual(st.items.map((i) => [i.k, i.dest, i.seen]), [['go', 'Ольховка', false]]);
  // в обороте и обратно — та же поездка, новых отметок нет
  st = tnStep(st, [{ id: A, kind: 'rest' }], { now: T0 + 2, mutual: all });
  st = tnStep(st, [{ id: A, kind: 'trip', dest: 'Сосновка' }], { now: T0 + 3, mutual: all });
  assert.equal(st.items.length, 1);
  st = tnStep(st, [{ id: A, kind: 'between' }], { now: T0 + 4, mutual: all });
  assert.deepEqual(st.items.map((i) => [i.k, i.dest]), [['back', '']], 'одна отметка на коллегу — последняя');
});

test('без своего переключателя или без взаимности отметок нет, но место запоминается', () => {
  let st = tnStep(fresh({ [A]: true }), [{ id: A, kind: 'between' }, { id: B, kind: 'between' }], { now: T0, mutual: all });
  st = tnStep(st, [{ id: A, kind: 'trip' }, { id: B, kind: 'trip' }], { now: T0 + 1, mutual: (id) => id === B });
  assert.equal(st.items.length, 0, 'A: я ему статус не показываю; B: не включал');
  assert.equal(st.ph[A], 'away');
});

test('статус пропал — ничего не знаем, отметки нет; отметки старше суток и бывших коллег уходят', () => {
  let st = tnStep(fresh({ [A]: true }), [{ id: A, kind: 'between' }], { now: T0, mutual: all });
  st = tnStep(st, [{ id: A, kind: '' }], { now: T0 + 1, mutual: all });
  assert.equal(st.ph[A], 'home');
  st = tnStep(st, [{ id: A, kind: 'trip' }], { now: T0 + 2, mutual: all });
  assert.equal(st.items.length, 1);
  assert.equal(tnStep(st, [{ id: A, kind: 'trip' }], { now: T0 + 2 + TN_TTL, mutual: all }).items.length, 0);
  const gone = tnStep(st, [], { now: T0 + 3, mutual: all });
  assert.equal(gone.items.length, 0);
  assert.deepEqual(gone.watch, {});
});

test('приглашение: он мне показывает, я ему нет; «Не сейчас» — месяц, «Больше не предлагать» — навсегда', () => {
  const cols = [{ id: A, kind: 'trip' }, { id: B, kind: '' }];
  const st = fresh();
  assert.deepEqual(tnInvites(st, cols, { now: T0, mutual: () => false }).map((c) => c.id), [A], 'B статус не показывает');
  assert.equal(tnInvites(st, cols, { now: T0, mutual: all }).length, 0);
  st.inv[A] = T0 + TN_LATER;
  assert.equal(tnInvites(st, cols, { now: T0 + 1 }).length, 0);
  assert.equal(tnInvites(st, cols, { now: T0 + TN_LATER + 1 }).length, 1);
  st.inv[A] = -1;
  assert.equal(tnInvites(st, cols, { now: T0 + 10 * TN_LATER }).length, 0);
});

test('из хранилища — только проверенное и только своего аккаунта', () => {
  assert.deepEqual(normTn({ sub: 'другой', watch: { [A]: true } }, SUB).watch, {});
  const x = normTn({ sub: SUB, watch: { [A]: true, '<b>': true, [B]: 1 }, ph: { [A]: 'away', [B]: 'x' }, inv: { [A]: -1, [B]: 'x' },
    items: [{ id: A, k: 'go', at: T0, dest: 'Ст\u0000анция'.repeat(20) }, { id: 'x', k: 'go', at: 1 }, { id: A, k: 'evil', at: 1 }] }, SUB);
  assert.deepEqual(Object.keys(x.watch), [A]);
  assert.deepEqual(x.ph, { [A]: 'away' });
  assert.deepEqual(x.inv, { [A]: -1 });
  assert.equal(x.items.length, 1);
  assert.ok(x.items[0].dest.length <= 60 && !x.items[0].dest.includes('\u0000'));
});

test('«сегодня» и «вчера» — по часовому поясу из настроек, без времени', () => {
  const off = 3 * 3600e3;
  assert.equal(tnWhen(T0, T0 + 3600e3, off), 'сегодня');
  assert.equal(tnWhen(T0 - 864e5, T0, off), 'вчера');
  assert.equal(tnWhen(T0 - 3 * 864e5, T0, off), '');
});
