// Поездки из «Блокнота машиниста» (2.44, просьба Никиты 28.11.2026): человек выгружает там файл базы (.sqlite)
// и выбирает его в CABINA. Файл читается только в телефоне (sqlite-read.js), на сервер ничего не уходит.
// Дальше — то же окно выбора, что у поездок от напарника и из таблицы: уже записанные отмечены и не выбраны.
//
// Что внутри файла (проверено по настоящей выгрузке, схема версии 43):
// - common_table — поездка: yavka_time_stamp / sdacha_time_stamp — настоящее время в мс (UTC), num_lok — номер
//   локомотива, deleted — удалена в Блокноте;
// - train_list — части поездки (common_id): type → traffic_type (1 грузовой, 2 пассажирский, 3 резерв, 4 манёвры,
//   5 толкач, 6 хоз. работы, 7 пересылка, 8 рабочий поезд, 9 — следование пассажиром), uchastok → hauls,
//   weight, os (оси), train_ud (длина, усл. ваг.), st_start / st_end, у пассажиром — departure / arrival (часто 0),
//   seria_lok → loco (серия, обычно 0 — не указана; line — номер части по порядку), number — номер поезда;
// - hauls — участок «А - Б» и length_of_haul (км).
// Заработок, топливо, заметки, серию (её там почти нет) и номер грузового поезда не переносим — решение Никиты 28.11.2026.
// Следование пассажиром: со временем — по нему; без времени и без работы на локомотиве — вся поездка пассажиром.
import { S, nowLocal } from './store.js';
import { parseLocal, fmtLocal, validateTrip } from './calc.js';
import { uid, toast } from './ui.js';
import { openImportPreview } from './share.js';
import { openSqlite } from './sqlite-read.js';

export const BLOCKNOT_MAX = 3000;
const MIN = 60000; const DAY = 1440 * MIN;
const KIND = { 1: 'freight', 2: 'passenger', 3: 'reserve', 4: 'shunt', 5: 'freight', 6: 'freight', 7: 'freight', 8: 'freight' };
const PASS = 9;

const p2 = (n) => String(n).padStart(2, '0');
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// «малошуйка» → «Малошуйка»: в Блокноте одна станция бывает записана и с маленькой буквы
const station = (v) => { const s = clean(v, 60); return s && s[0] === s[0].toLowerCase() ? s[0].toUpperCase() + s.slice(1) : s; };
const posNum = (v, max) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n) : null; };
const trainNo = (v) => String(v ?? '').toUpperCase().replace(/[^0-9A-ZА-ЯЁ]/g, '').slice(0, 8);

// Настоящее время (мс UTC) → «настенное» в часовом поясе из настроек ('YYYY-MM-DDTHH:mm')
export function wallClock(tz) {
  let f = null;
  try { f = new Intl.DateTimeFormat('en-GB', { timeZone: tz === 'auto' ? undefined : tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); } catch { f = null; }
  return (ms) => {
    if (!Number.isFinite(ms) || ms <= 0) return null;
    if (!f) { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`; }
    const g = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return `${g.year}-${g.month}-${g.day}T${p2(+g.hour % 24)}:${g.minute}`;
  };
}

// Это выгрузка Блокнота? (таблицы поездок и их частей)
export const isBlocknot = (db) => db.has('common_table') && db.has('train_list');

// База → { items, skipped, total, error } для окна выбора
export function blocknotItems(db, { nowMs, tz = S.settings.tz, mine = S.trips } = {}) {
  if (!isBlocknot(db)) return { items: [], skipped: 0, total: 0, error: 'В файле нет поездок «Блокнота машиниста». Выберите файл, который Блокнот сохраняет при выгрузке (он заканчивается на .sqlite).' };
  const wall = wallClock(tz);
  const hauls = new Map(db.all('hauls').map((h) => [h._id, h]));
  const locos = new Map((db.has('loco') ? db.all('loco') : []).map((l) => [l._id, clean(l.line, 20)]));
  const parts = new Map();
  for (const t of db.all('train_list')) {
    if (!parts.has(t.common_id)) parts.set(t.common_id, []);
    parts.get(t.common_id).push(t);
  }
  const trips = db.all('common_table').filter((c) => Number(c.deleted) !== 1)
    .sort((a, b) => (Number(a.yavka_time_stamp) || 0) - (Number(b.yavka_time_stamp) || 0));
  const items = []; let skipped = 0;
  const taken = [];
  for (const c of trips.slice(-BLOCKNOT_MAX)) {
    const start = wall(Number(c.yavka_time_stamp)); const end = wall(Number(c.sdacha_time_stamp));
    const s = parseLocal(start); const e = parseLocal(end);
    if (!start || !end || !(e > s) || e > nowMs || e - s > 3 * DAY) { skipped++; continue; }
    const legs = (parts.get(c._id) || []).sort((a, b) => a._id - b._id);
    const ends = (l) => {
      const h = hauls.get(l.uchastok);
      const name = clean(h?.haul, 130).split(/\s+[-–—]\s+/);
      const from = station(l.st_start) || station(name.length === 2 ? name[0] : '');
      const to = station(l.st_end) || station(name.length === 2 ? name[1] : '');
      if (!from || !to || from.toLowerCase() === to.toLowerCase()) return null;
      const x = { from, to, km: posNum(h?.length_of_haul, 5000) };
      // нормы участка: в Блокноте «5200» — тяжёлый с 5200 т, «59» — длинный с 60 усл. ваг. (подтвердил Никита 28.11.2026);
      // в CABINA тяжёлый — больше нормы, поэтому вес − 1, длина как есть
      const wn = posNum(h?.weight_norm, 20000); if (wn > 1) x.weightNorm = wn - 1;
      const ln = posNum(h?.train_length_norm, 1000); if (ln) x.lengthNorm = ln;
      return x;
    };
    const work = legs.filter((l) => Number(l.type) !== PASS);
    const pass = legs.filter((l) => Number(l.type) === PASS);
    const warn = [];
    const type = locos.get(Number(work[0]?.seria_lok)) || '';
    const trip = { id: uid(), routeId: null, routeLabel: '', start, end, passenger: [], waiting: [], locoType: type, locoNumber: clean(c.num_lok, 12).replace(/^№\s*/, ''),
      restType: null, homeRest: null, homeChoice: null, createdAt: Date.now() };
    const item = { trip, from: '', to: '', km: null, dup: false, src: 'blocknot' };
    const cargo = (x, l) => {
      const w = posNum(l.weight, 20000); if (w) x.weight = w;
      const ax = posNum(l.os, 2000); if (ax) x.axles = ax;
      const len = posNum(l.train_ud, 1000); if (len) x.length = len;
    };
    // следование пассажиром: со временем — как есть, вся поездка пассажиром — целиком, иначе просим вписать
    for (const l of pass) {
      const ps = wall(Number(l.departure)); const pe = wall(Number(l.arrival));
      const one = { id: uid(), start: '', end: '' };
      const tn = trainNo(l.number); if (tn) one.train = tn;
      if (!work.length && pass.length === 1) { one.start = start; one.end = end; }
      else if (ps && pe && parseLocal(ps) >= s && parseLocal(pe) <= e && parseLocal(pe) > parseLocal(ps)) { one.start = ps; one.end = pe; }
      else { warn.push(`Следование пассажиром${tn ? ` (поезд ${tn})` : ''} без времени — впишите сами`); continue; }
      trip.passenger.push(one);
    }
    if (work.length) {
      const k = KIND[Number(work[0].type)] || 'freight';
      if (k !== 'freight') trip.kind = k;
      cargo(trip, work[0]);
      const e0 = ends(work[0]);
      if (e0) Object.assign(item, e0);
      // ещё части на локомотиве — смены локомотива; времени смены в Блокноте нет, делим поездку по километрам
      if (work.length > 1) {
        const km = work.map((l) => ends(l)?.km || 1);
        const total = km.reduce((a, b) => a + b, 0);
        trip.legs = []; item.legs = [];
        let acc = km[0];
        for (const [i, l] of work.slice(1, 5).entries()) {
          const at = s + Math.round((e - s) * acc / total / MIN) * MIN;
          acc += km[i + 1];
          const leg = { id: uid(), start: fmtLocal(at), routeId: null, routeLabel: '', locoType: locos.get(Number(l.seria_lok)) || type, locoNumber: trip.locoNumber };
          const lk = KIND[Number(l.type)] || 'freight';
          if (lk !== (trip.kind || 'freight')) leg.kind = lk;
          cargo(leg, l);
          trip.legs.push(leg);
          item.legs.push(ends(l));
        }
        warn.push('Несколько участков: время смены примерное');
      }
    } else {
      // только пассажиром — без участка, иначе километры посчитались бы как работа на локомотиве
      const a = pass.length ? ends(pass[0]) : null; const z = pass.length ? ends(pass[pass.length - 1]) : null;
      if (a && z) trip.routeLabel = `${a.from} → ${z.to}`;
    }
    if (validateTrip(trip)) { skipped++; continue; }
    item.dup = mine.some((t) => { const ts = parseLocal(t.start); const te = t.end ? parseLocal(t.end) : ts; return ts < e && te > s; })
      || taken.some(([a, b]) => a < e && b > s);
    taken.push([s, e]);
    if (warn.length) item.warn = warn.join('. ');
    items.push(item);
  }
  skipped += Math.max(0, trips.length - BLOCKNOT_MAX);
  return { items, skipped, total: trips.length, error: null };
}

// Файл → то же, что blocknotItems; ошибки чтения — понятным текстом
export function readBlocknot(buf, opts) {
  let db;
  try { db = openSqlite(buf); } catch (ex) { return { items: [], skipped: 0, total: 0, error: ex?.message || 'Не удалось прочитать файл.' }; }
  return blocknotItems(db, opts);
}

// ---- окно ----
export const FILE_MAX = 30 * 1024 * 1024;
export async function importBlocknotFile(file) {
  if (!file) return false;
  if (file.size > FILE_MAX) { toast('Файл слишком большой', { error: true }); return false; }
  let buf;
  try { buf = await file.arrayBuffer(); } catch { toast('Не удалось прочитать файл', { error: true }); return false; }
  const res = readBlocknot(buf, { nowMs: nowLocal() });
  if (res.error) { toast(res.error, { error: true, ms: 7000 }); return false; }
  if (!res.items.length) { toast('В файле нет законченных поездок', { error: true }); return false; }
  openImportPreview(res, { title: 'Поездки из «Блокнота машиниста»', months: true,
    notice: '<b>Проверьте поездки:</b> они взяты из файла как есть. Где стоит пометка — проверьте её. Добавленные можно изменить или удалить как обычные. Заработок CABINA посчитает по вашим ставкам, вид отдыха после поездки выберите сами.' });
  return true;
}
