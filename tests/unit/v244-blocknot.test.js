// CABINA 2.44: поездки из «Блокнота машиниста» — свой читатель SQLite и перевод в поездки CABINA.
// Файл — выдуманный (tests/fixtures/make-blocknot.py), с той же схемой, что у настоящей выгрузки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openSqlite, columnsOf } from '../../js/sqlite-read.js';
import { readBlocknot, wallClock } from '../../js/blocknot.js';
import { parseLocal, validateTrip } from '../../js/calc.js';

const FILE = readFileSync(new URL('../fixtures/blocknot-sample.sqlite', import.meta.url));
const NOW = parseLocal('2026-10-20T12:00');
const opts = { nowMs: NOW, tz: 'Europe/Moscow', mine: [] };

test('читатель: таблицы на многих страницах, rowid, страницы переполнения, вещественные числа', () => {
  const db = openSqlite(FILE);
  const trips = db.all('common_table');
  assert.equal(trips.length, 408);
  assert.equal(trips[0]._id, 1, 'INTEGER PRIMARY KEY — это rowid');
  const long = trips.find((t) => String(t.notes || '').length > 3000);
  assert.ok(long, 'длинная заметка собрана из страниц переполнения');
  assert.ok(long.notes.endsWith('длинная '));
  assert.equal(trips[0].payment, 1234.5);
  assert.equal(db.all('train_list').length, 411);
  assert.equal(db.all('нет такой').length, 0);
  assert.deepEqual(columnsOf('CREATE TABLE x(_id INTEGER PRIMARY KEY , a TEXT, "b c" INT DEFAULT (1), FOREIGN KEY (a) REFERENCES y(z))').map((c) => [c.name, c.rowid]), [['_id', true], ['a', false], ['b c', false]]);
});

test('читатель: не база, обрезанный и испорченный файл — понятная ошибка, без зависания', () => {
  assert.throws(() => openSqlite(new TextEncoder().encode('просто текст'.repeat(100))), /не файл базы/);
  assert.throws(() => openSqlite(FILE.subarray(0, 3000)), /повреждён/);
  const bad = new Uint8Array(FILE); bad.fill(0xff, 1024 * 3, 1024 * 6);
  assert.throws(() => openSqlite(bad).all('common_table'));
  assert.equal(readBlocknot(new Uint8Array(10), opts).error, 'Это не файл базы данных.');
});

test('поездки: время по МСК, участки, вес, оси, длина, номер, виды движения', () => {
  const r = readBlocknot(FILE, opts);
  assert.equal(r.error, null);
  assert.equal(r.total, 407, 'удалённая в Блокноте не считается');
  assert.equal(r.skipped, 1, 'будущая поездка пропущена');
  assert.equal(r.items.length, 406);
  const by = (s) => r.items.find((it) => it.trip.start === s);
  const a = by('2026-10-01T08:00');
  assert.deepEqual([a.weightNorm, a.lengthNorm], [5999, 71], 'тяжёлый с 6000 т, длинный — больше 71');
  assert.deepEqual([a.trip.end, a.from, a.to, a.km, a.trip.weight, a.trip.axles, a.trip.length, a.trip.locoNumber, a.trip.locoType, a.trip.kind],
    ['2026-10-01T16:30', 'Сосновка', 'Ольховка', 120, 6100, 240, 60, '0123', '2ЭС5К', undefined]);
  assert.equal(a.trip.note, undefined, 'заметки не переносим');
  assert.equal(JSON.stringify(a).includes('1234'), false, 'заработок Блокнота не переносим');
  assert.equal(by('2026-10-03T20:00').trip.kind, 'reserve');
  for (const it of r.items) assert.equal(validateTrip(it.trip), null);
  assert.equal(new Set(r.items.map((it) => it.trip.id)).size, r.items.length, 'id уникальны');
  assert.ok(r.items.every((it) => it.trip.restType === null && it.trip.homeChoice === null));
  // другой часовой пояс в настройках — время переводится в него
  assert.ok(readBlocknot(FILE, { ...opts, tz: 'Asia/Yekaterinburg' }).items.some((it) => it.trip.start === '2026-10-01T10:00'));
  assert.equal(wallClock('Europe/Moscow')(Date.UTC(2026, 0, 1, 21, 5)), '2026-01-02T00:05');
});

test('следование пассажиром: вся поездка, со временем, без времени — с пометкой', () => {
  const r = readBlocknot(FILE, opts);
  const by = (s) => r.items.find((it) => it.trip.start === s);
  const only = by('2026-10-05T10:00');
  assert.deepEqual(only.trip.passenger.map((p) => [p.start, p.end, p.train]), [['2026-10-05T10:00', '2026-10-05T14:00', '6515']]);
  assert.equal(only.from, '', 'без участка — километры не считаются работой на локомотиве');
  assert.equal(only.trip.routeLabel, 'Сосновка → Ольховка');
  const timed = by('2026-10-07T06:00');
  assert.deepEqual(timed.trip.passenger.map((p) => [p.start, p.end, p.train]), [['2026-10-07T06:30', '2026-10-07T09:00', '144']]);
  assert.deepEqual([timed.from, timed.to, timed.trip.weight], ['Ольховка', 'Сосновка', 5500]);
  assert.equal(timed.warn, undefined);
  const none = by('2026-10-09T06:00');
  assert.equal(none.trip.passenger.length, 0);
  assert.match(none.warn, /пассажиром \(поезд 8809\) без времени — впишите сами/);
});

test('несколько участков на локомотиве: смена по километрам с пометкой, вид движения у части', () => {
  const it = readBlocknot(FILE, opts).items.find((x) => x.trip.start === '2026-10-11T00:00');
  assert.equal(it.trip.legs.length, 1);
  assert.equal(it.trip.legs[0].start, '2026-10-11T12:00', '120 км из 200 — 12 ч из 20');
  assert.equal(it.trip.legs[0].kind, 'shunt');
  assert.deepEqual(it.legs, [{ from: 'Ольховка', to: 'Берёзово', km: 80, weightNorm: 5999, lengthNorm: 71 }]);
  assert.match(it.warn, /время смены примерное/);
});

test('уже записанные поездки отмечены и не выбраны; повтор того же файла — всё «уже есть»', () => {
  const first = readBlocknot(FILE, opts).items.map((it) => it.trip);
  const again = readBlocknot(FILE, { ...opts, mine: first });
  assert.ok(again.items.every((it) => it.dup));
  const one = readBlocknot(FILE, { ...opts, mine: [{ id: 'x', start: '2026-10-01T09:00', end: '2026-10-01T10:00' }] });
  assert.deepEqual(one.items.filter((it) => it.dup).map((it) => it.trip.start), ['2026-10-01T08:00']);
});

test('чужой файл SQLite без таблиц Блокнота — понятная ошибка', () => {
  const db = openSqlite(FILE);
  assert.ok(db.has('common_table'));
  const r = readBlocknot(FILE.subarray(0, 0), opts);
  assert.ok(r.error);
});
