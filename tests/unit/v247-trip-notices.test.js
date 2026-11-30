// Отметки «Анна недавно начала новую поездку / завершила поездку» (просьба Никиты 29.11.2026; с 2.49.1 — проще):
// только в телефоне, обо всех, кто показывает мне статус, можно убрать отдельных коллег, без станции и времени.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normTn, tnStep, tnMute, tnText, phaseOf, TN_TTL } from '../../js/trip-notices.js';

const SUB = '6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d';
const A = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const B = '11111111-2222-4333-8444-555555555555';
const T0 = Date.UTC(2026, 10, 29, 9);
const fresh = () => normTn(null, SUB);

test('фаза: поездка и оборот — «в отъезде», дома и выходной — «дома»', () => {
  for (const k of ['trip', 'rest', 'wait']) assert.equal(phaseOf(k), 'away');
  for (const k of ['soon', 'between', 'dayoff', 'abs']) assert.equal(phaseOf(k), 'home');
  assert.equal(phaseOf(''), '');
  assert.equal(phaseOf('???'), '');
});

test('без переключателей: первый снимок только запоминает, дальше — «начала» и «завершила», оборот не считается', () => {
  let st = tnStep(fresh(), [{ id: A, kind: 'between' }], { now: T0 });
  assert.equal(st.items.length, 0);
  st = tnStep(st, [{ id: A, kind: 'trip' }], { now: T0 + 1 });
  assert.deepEqual(st.items.map((i) => [i.k, i.seen]), [['go', false]]);
  assert.equal('dest' in st.items[0], false, 'станции в отметке нет');
  st = tnStep(st, [{ id: A, kind: 'rest' }], { now: T0 + 2 });
  st = tnStep(st, [{ id: A, kind: 'trip' }], { now: T0 + 3 });
  assert.equal(st.items.length, 1, 'отдых в пункте оборота и обратный путь — та же поездка');
  st = tnStep(st, [{ id: A, kind: 'between' }], { now: T0 + 4 });
  assert.deepEqual(st.items.map((i) => i.k), ['back'], 'одна отметка на коллегу — последняя');
});

test('убранный коллега: отметок нет, его отметка сразу пропадает, вернули — снова будут', () => {
  let st = tnStep(fresh(), [{ id: A, kind: 'between' }, { id: B, kind: 'between' }], { now: T0 });
  st = tnStep(st, [{ id: A, kind: 'trip' }, { id: B, kind: 'between' }], { now: T0 + 1 });
  assert.equal(st.items.length, 1);
  st = tnMute(st, A, true);
  assert.equal(st.items.length, 0);
  st = tnStep(st, [{ id: A, kind: 'between' }, { id: B, kind: 'trip' }], { now: T0 + 2 });
  assert.deepEqual(st.items.map((i) => i.id), [B]);
  assert.equal(st.ph[A], 'home', 'где он — запоминаем и у убранного');
  assert.equal(st.mute[A], true);
  st = tnMute(st, A, false);
  st = tnStep(st, [{ id: A, kind: 'trip' }, { id: B, kind: 'trip' }], { now: T0 + 3 });
  assert.deepEqual(st.items.map((i) => i.id).sort(), [A, B].sort());
});

test('статус пропал — ничего не знаем, отметки нет; отметки старше суток и бывших коллег уходят', () => {
  let st = tnStep(fresh(), [{ id: A, kind: 'between' }], { now: T0 });
  st = tnStep(st, [{ id: A, kind: '' }], { now: T0 + 1 });
  st = tnStep(st, [{ id: A, kind: 'between' }], { now: T0 + 2 });
  assert.equal(st.items.length, 0);
  st = tnStep(st, [{ id: A, kind: 'trip' }], { now: T0 + 3 });
  assert.equal(st.items.length, 1);
  assert.equal(tnStep(st, [{ id: A, kind: 'trip' }], { now: T0 + 3 + TN_TTL }).items.length, 0, 'сутки прошли');
  assert.equal(tnStep(st, [], { now: T0 + 4 }).items.length, 0, 'больше не коллега');
});

test('текст: по персонажу — «начала» / «начал», иначе без рода', () => {
  assert.equal(tnText('go', 'Анна', 'f'), 'Анна недавно начала новую поездку');
  assert.equal(tnText('back', 'Анна', 'f'), 'Анна недавно завершила поездку');
  assert.equal(tnText('go', 'Олег', 'm'), 'Олег недавно начал новую поездку');
  assert.equal(tnText('back', 'Олег', 'm'), 'Олег недавно завершил поездку');
  for (const sex of ['', 'robot', 'horse', undefined]) {
    assert.equal(tnText('go', 'Саша', sex), 'Саша: новая поездка');
    assert.equal(tnText('back', 'Саша', sex), 'Саша: поездка завершена');
  }
});

test('хранилище: чужой аккаунт и мусор не читаются, состояние 2.48.0 читается без переключателей и станций', () => {
  assert.deepEqual(normTn({ sub: 'другой', mute: { [A]: true } }, SUB).mute, {});
  const old = normTn({ sub: SUB, watch: { [A]: true }, inv: { [B]: -1 }, ph: { [A]: 'away', bad: 'away', [B]: 'x' },
    items: [{ id: A, k: 'go', at: T0, dest: 'Ольховка' }, { id: 'x', k: 'go', at: T0 }, { id: B, k: '??', at: T0 }], mute: { [B]: 'yes' } }, SUB);
  assert.deepEqual(old, { sub: SUB, mute: {}, ph: { [A]: 'away' }, items: [{ id: A, k: 'go', at: T0, seen: false }] });
  assert.equal(normTn('мусор', SUB).items.length, 0);
});
