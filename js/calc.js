// Расчёты CABINA. Время хранится как «настенное» локальное время пользователя
// в строке 'YYYY-MM-DDTHH:mm' и переводится в миллисекунды как UTC-наивное время,
// поэтому полночь, месяц и ночные часы всегда считаются по фактическим датам.
import { dayInfo, isHoliday, monthNorm, normDay } from './calendar.js';

const REST_KINDS = new Set(['holiday', 'off', 'weekend']);

export const MIN = 60000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export function parseLocal(s) {
  if (!s || typeof s !== 'string') return NaN;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return NaN;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

const p2 = (n) => String(n).padStart(2, '0');
export function fmtLocal(ms) {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}T${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`;
}
export const dateKeyOf = (ms) => fmtLocal(ms).slice(0, 10);
export const monthKeyOf = (ms) => fmtLocal(ms).slice(0, 7);

export function mergeIntervals(list) {
  const arr = list.filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s).sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of arr) {
    const last = out[out.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else out.push([s, e]);
  }
  return out;
}

// Следование пассажиром без окончания (2.19.7, просьба Никиты): «едем пассажиром сейчас». Пока поездка «в пути»,
// оно идёт до текущего момента, а когда у поездки появится окончание — заканчивается вместе с ней.
export const closePass = (list, end) => (list || []).map((p) => (p.end ? p : { ...p, end: end || '' }));

// Интервалы рабочего времени: поездка, следование пассажиром и ожидание следования пассажиром.
// withWait: false — без ожидания (чтобы отдельно посчитать время ожидания).
export function tripIntervals(trip, { withWait = true } = {}) {
  const list = [[parseLocal(trip.start), parseLocal(trip.end)]];
  for (const p of closePass(trip.passenger, trip.end)) list.push([parseLocal(p.start), parseLocal(p.end)]);
  if (withWait) for (const p of trip.waiting || []) list.push([parseLocal(p.start), parseLocal(p.end)]);
  return mergeIntervals(list);
}

// ---- Смена локомотива в поездке (2.19.7, просьба Никиты: «за поездку два плеча обслужили») ----
// Сама поездка — первый локомотив: её routeId, routeLabel, locoType, locoNumber, weight, axles, length — как раньше.
// legs — следующие локомотивы: [{ id, start ('YYYY-MM-DDTHH:mm' — когда сменили), routeId, routeLabel, stFrom, stTo, locoType,
// locoNumber, weight, axles, length }]. Плечо длится до следующей смены или до окончания поездки; вид движения общий.
// Поездки без смены и прежние версии приложения видят только первый локомотив — как обычную поездку.
export const LEGS_MAX = 4;
export const LEG_NAMES = ['Второй', 'Третий', 'Четвёртый', 'Пятый'];
const LEG_FIELDS = ['routeId', 'routeLabel', 'stFrom', 'stTo', 'locoType', 'locoNumber', 'weight', 'axles', 'length', 'solo'];
// «В одно лицо» (2.51, просьба Никиты): машинист без помощника — у грузового, пассажирского и манёвров (не у резерва); поле solo: true у поездки или локомотива
export const isSolo = (l) => l?.solo === true && l.kind !== 'reserve';
export const hasLegs = (t) => Array.isArray(t?.legs) && t.legs.length > 0;
// Все плечи по порядку: [{ start, end, kind, routeId, … }]; первое — сама поездка
export function legsOf(t) {
  const first = { id: t.id, start: t.start };
  for (const k of LEG_FIELDS) first[k] = t[k];
  const all = [first, ...(hasLegs(t) ? t.legs : [])];
  return all.map((l, i) => ({ ...l, kind: l.kind ?? t.kind, end: i + 1 < all.length ? all[i + 1].start : t.end }));
}

// [s, e] минус интервалы off (уже объединённые и отсортированные)
function cutOut(s, e, off) {
  const out = [];
  let cur = s;
  for (const [a, b] of off) {
    if (b <= cur || a >= e) continue;
    if (a > cur) out.push([cur, a]);
    cur = Math.max(cur, b);
    if (cur >= e) break;
  }
  if (cur < e) out.push([cur, e]);
  return out;
}
// Работа на каждом локомотиве (плече) без следования и ожидания пассажиром, по месяцам.
// Нужна для доплаты за тяжёлый поезд: у каждого локомотива свой поезд и своя норма.
// 2.45.5 (Никита 29.11.2026): приехали пассажиром и на другой локомотив не пересели — время от прибытия пассажиром
// до окончания работы (дошли до депо, сдались) — тоже ожидание следования (018M), а не работа на локомотиве.
// Следование — в конце поездки: до него работы на локомотиве больше, чем после него (иначе ехали пассажиром
// на явку и потом работали — тогда хвост и есть работа). Смена локомотива после начала следования — хвоста нет.
export function afterPassWait(t) {
  const s = parseLocal(t?.start || ''); const e = parseLocal(t?.end || '');
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return null;
  const pass = closePass(t.passenger, t.end).map((p) => [parseLocal(p.start), parseLocal(p.end)])
    .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a);
  if (!pass.length) return null;
  const [ps, pe] = pass.reduce((m, x) => (x[1] > m[1] ? x : m));
  if (pe >= e || pe <= s || ps < s) return null;
  if ((t.legs || []).some((l) => parseLocal(l.start) >= ps)) return null;
  const off = mergeIntervals([...pass, ...(t.waiting || []).map((w) => [parseLocal(w.start), parseLocal(w.end)])]);
  const before = cutOut(s, ps, off).reduce((n, [a, b]) => n + b - a, 0);
  const after = cutOut(pe, e, off).reduce((n, [a, b]) => n + b - a, 0);
  if (!after || before <= after) return null;
  return { id: 'after-pass', start: fmtLocal(pe), end: t.end };
}

function legsDrive(t) {
  const s = parseLocal(t.start); const e = parseLocal(t.end);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return t.legs.map(() => ({ work: 0, byMonth: {} })).concat({ work: 0, byMonth: {} });
  const cuts = [s];
  for (const l of t.legs) {
    const x = parseLocal(l.start);
    cuts.push(Math.min(e, Math.max(cuts[cuts.length - 1], Number.isFinite(x) ? x : e)));
  }
  cuts.push(e);
  const off = mergeIntervals([...t.passenger, ...(t.waiting || [])].map((p) => [parseLocal(p.start), parseLocal(p.end)]));
  return cuts.slice(0, -1).map((a, i) => {
    const res = { work: 0, byMonth: {} };
    for (const [x, y] of cutOut(a, cuts[i + 1], off)) {
      let cur = x;
      while (cur < y) {
        const stop = Math.min(y, nextMonthStart(cur));
        const mk = monthKeyOf(cur);
        const m = (stop - cur) / MIN;
        res.byMonth[mk] = (res.byMonth[mk] || 0) + m;
        res.work += m;
        cur = stop;
      }
    }
    return res;
  });
}

// Минуты объединения интервалов [{start, end}] по месяцам: { 'YYYY-MM': минуты }
function minutesByMonth(list = []) {
  const out = {};
  const iv = mergeIntervals(list.map((p) => [parseLocal(p.start), parseLocal(p.end)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && b > a));
  for (const [s, e] of iv) {
    let cur = s;
    while (cur < e) { const stop = Math.min(e, nextMonthStart(cur)); const mk = monthKeyOf(cur); out[mk] = (out[mk] || 0) + (stop - cur) / MIN; cur = stop; }
  }
  return out;
}

const ov = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c));

function nightIn(s, e) {
  let total = 0;
  const first = Math.floor(s / DAY) - 1;
  const last = Math.floor(e / DAY);
  for (let d = first; d <= last; d++) {
    const ws = d * DAY + 22 * HOUR;
    total += ov(s, e, ws, ws + 8 * HOUR);
  }
  return total;
}

function holidayIn(s, e) {
  let total = 0;
  for (let d = Math.floor(s / DAY); d * DAY < e; d++) {
    if (isHoliday(dateKeyOf(d * DAY))) total += ov(s, e, d * DAY, (d + 1) * DAY);
  }
  return total;
}

// Время в выходные и праздничные дни по календарю (для оплаты переработки в выходные)
function restDayIn(s, e) {
  let total = 0;
  for (let d = Math.floor(s / DAY); d * DAY < e; d++) {
    if (REST_KINDS.has(dayInfo(dateKeyOf(d * DAY)).kind)) total += ov(s, e, d * DAY, (d + 1) * DAY);
  }
  return total;
}

function monthStart(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
}
function nextMonthStart(ms) {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
}

// Возвращает минуты: { work, night, holiday, restDay, wait, pass, start, end, byMonth: { 'YYYY-MM': {work, night, holiday, restDay, wait, pass} } }
// restDay — время в выходные и праздничные дни по производственному календарю.
// pass — следование пассажиром, wait — ожидание следования, не совпавшее со следованием (оба входят в work).
// Остальное — работа на локомотиве. У поездки со сменой локомотива ещё legs: [{ work, byMonth: { mk: минуты } }] —
// работа на каждом локомотиве (без следования и ожидания), в сумме — та же работа на локомотиве.
// Поездка «в пути» (без окончания) считается до момента liveEnd, если он передан.
export function tripStats(trip, liveEnd) {
  const t0 = !trip.end && Number.isFinite(liveEnd) && liveEnd > parseLocal(trip.start) ? { ...trip, end: fmtLocal(liveEnd) } : trip;
  const t = { ...t0, passenger: closePass(t0.passenger, t0.end) };
  const tail = afterPassWait(t);
  if (tail) t.waiting = [...(t.waiting || []), tail];
  const iv = tripIntervals(t);
  const res = { work: 0, night: 0, holiday: 0, restDay: 0, wait: 0, pass: 0, byMonth: {}, start: NaN, end: NaN, intervals: iv, live: !trip.end };
  if (!iv.length) { res.start = parseLocal(trip.start); return res; }
  res.start = iv[0][0];
  res.end = iv[iv.length - 1][1];
  for (const [s, e] of iv) {
    let cur = s;
    while (cur < e) {
      const stop = Math.min(e, nextMonthStart(cur));
      const mk = monthKeyOf(cur);
      const b = res.byMonth[mk] || (res.byMonth[mk] = { work: 0, night: 0, holiday: 0, restDay: 0, wait: 0, pass: 0 });
      const w = (stop - cur) / MIN;
      const n = nightIn(cur, stop) / MIN;
      const h = holidayIn(cur, stop) / MIN;
      const r = restDayIn(cur, stop) / MIN;
      b.work += w; b.night += n; b.holiday += h; b.restDay += r;
      res.work += w; res.night += n; res.holiday += h; res.restDay += r;
      cur = stop;
    }
  }
  // Следование и ожидание пассажиром, вписанные человеком, важнее времени поездки: если они совпали
  // с поездкой, эти часы идут строкой «Следование пассажиром» / «Ожидание…», а не «работой на локомотиве».
  const pass = minutesByMonth(t.passenger);
  const passWait = minutesByMonth([...(t.passenger || []), ...(t.waiting || [])]);
  for (const [mk, b] of Object.entries(res.byMonth)) {
    b.pass = Math.min(b.work, pass[mk] || 0);
    b.wait = Math.max(0, Math.min(b.work, passWait[mk] || 0) - b.pass);
    res.pass += b.pass; res.wait += b.wait;
  }
  if (hasLegs(t)) res.legs = legsDrive(t);
  return res;
}

// { live: true } — разрешить поездку без окончания: «в пути» или «ждёт явки» (явка не дальше чем через 3 суток).
export const PENDING_MAX = 3 * 24 * 60;
export function validateTrip(trip, { live = false, now } = {}) {
  const s = parseLocal(trip.start);
  const e = parseLocal(trip.end);
  if (!Number.isFinite(s)) return 'Укажите дату и время начала поездки.';
  if (!trip.end && live) {
    if (Number.isFinite(now) && s > now + PENDING_MAX * MIN) return 'Явку можно указать не больше чем за 3 суток вперёд. Проверьте дату начала.';
  } else {
    if (!Number.isFinite(e)) return 'Укажите дату и время окончания поездки.';
    if (e < s) return 'Окончание поездки раньше начала. Проверьте даты и время.';
    if (e === s) return 'Поездка не может длиться 0 минут. Проверьте время окончания.';
  }
  let open = 0;
  for (const [i, p] of (trip.passenger || []).entries()) {
    const ps = parseLocal(p.start);
    const pe = parseLocal(p.end);
    const n = i + 1;
    if (!Number.isFinite(ps)) return `Заполните начало следования пассажиром №${n} или удалите его.`;
    // без окончания: едут пассажиром сейчас; когда поездка закончится, следование закончится вместе с ней
    if (!p.end) {
      if (++open > 1) return 'Без окончания можно оставить только одно следование пассажиром — то, что идёт сейчас.';
      if (trip.end && Number.isFinite(e) && ps >= e) return `Следование пассажиром №${n}: укажите окончание — оно началось после окончания поездки.`;
      continue;
    }
    if (!Number.isFinite(pe)) return `Заполните окончание следования пассажиром №${n} или удалите его.`;
    if (pe <= ps) return `Следование пассажиром №${n}: окончание должно быть позже начала.`;
  }
  for (const [i, p] of (trip.waiting || []).entries()) {
    const ps = parseLocal(p.start);
    const pe = parseLocal(p.end);
    const n = i + 1;
    if (!Number.isFinite(ps) || !Number.isFinite(pe)) return `Заполните начало и окончание ожидания следования пассажиром №${n} или удалите его.`;
    if (pe <= ps) return `Ожидание следования пассажиром №${n}: окончание должно быть позже начала.`;
  }
  // смена локомотива: каждая — позже предыдущей (или начала поездки) и раньше окончания
  const legs = Array.isArray(trip.legs) ? trip.legs : [];
  if (legs.length > LEGS_MAX) return `В одной поездке — не больше ${LEGS_MAX + 1} локомотивов.`;
  let prev = s;
  for (const [i, l] of legs.entries()) {
    const name = `${LEG_NAMES[i]} локомотив`;
    const x = parseLocal(l?.start);
    if (!Number.isFinite(x)) return `${name}: укажите дату и время смены локомотива или удалите его.`;
    if (x <= prev) return i ? `${name}: смена должна быть позже, чем на ${LEG_NAMES[i - 1].toLowerCase()}.` : `${name}: смена должна быть позже начала поездки.`;
    if (trip.end && Number.isFinite(e) && x >= e) return `${name}: смена должна быть раньше окончания поездки.`;
    if (!trip.end && Number.isFinite(now) && x > now) return `${name}: время смены ещё не наступило. Проверьте дату и время.`;
    prev = x;
  }
  return null;
}

// ---- Отвлечения ----
export function eachDate(startKey, endKey, fn) {
  let t = Date.UTC(+startKey.slice(0, 4), +startKey.slice(5, 7) - 1, +startKey.slice(8, 10));
  const end = Date.UTC(+endKey.slice(0, 4), +endKey.slice(5, 7) - 1, +endKey.slice(8, 10));
  let guard = 0;
  while (t <= end && guard++ < 3700) { fn(dateKeyOf(t)); t += DAY; }
}

// w — неделя (6 или 5); без неё — выбранная в Настройках
export function autoAbsenceHours(startKey, endKey, w) {
  const byMonth = {};
  eachDate(startKey, endKey, (k) => {
    const mk = k.slice(0, 7);
    byMonth[mk] = (byMonth[mk] || 0) + normDay(k, w).hours;
  });
  return byMonth;
}

// Расшифровка «Из нормы вычтется» для формы отвлечения: «7 + 7 + 5 + 6, выходной и праздник — 0»
// (часы дней — по той же неделе, что и норма: normDay).
// Длинный период — сгруппированно: «20 × 8 + 1 × 7».
export function absenceBreakdown(startKey, endKey) {
  const hours = [];
  let weekends = 0, holidays = 0;
  eachDate(startKey, endKey, (k) => {
    const d = normDay(k);
    if (d.hours > 0) hours.push(d.hours);
    else if (d.kind === 'holiday') holidays++;
    else weekends++;
  });
  const fmt = (h) => String(h).replace('.', ',');
  let work = '';
  if (hours.length > 10) {
    const groups = new Map();
    for (const h of hours) groups.set(h, (groups.get(h) || 0) + 1);
    work = [...groups].sort((a, b) => b[0] - a[0]).map(([h, n]) => `${n} × ${fmt(h)}`).join(' + ');
  } else work = hours.map(fmt).join(' + ');
  const off = [weekends ? (weekends > 1 ? 'выходные' : 'выходной') : '', holidays ? (holidays > 1 ? 'праздники' : 'праздник') : ''].filter(Boolean).join(' и ');
  return [work, off ? `${off} — 0` : ''].filter(Boolean).join(', ');
}

export function absenceMonths(startKey, endKey) {
  const set = new Set();
  eachDate(startKey, endKey, (k) => set.add(k.slice(0, 7)));
  return [...set];
}

// Вычитает ли отвлечение часы из нормы (2.47): «За свой счёт» — никогда (решение Никиты 29.11.2026: часы из нормы
// не уходят, поэтому за недоработку по этим дням доплаты не будет), «Другое» — по выбору человека (`norm: false`)
export const ABS_NAME_MAX = 40;
export const absCutsNorm = (a) => !!a && a.type !== 'unpaid' && !(a.type === 'other' && a.norm === false);
export function absenceHoursByMonth(a, w) {
  if (!absCutsNorm(a)) return Object.fromEntries(absenceMonths(a.start, a.end).map((mk) => [mk, 0]));
  if (a.auto !== false) return autoAbsenceHours(a.start, a.end, w);
  const out = {};
  for (const mk of absenceMonths(a.start, a.end)) out[mk] = Math.max(0, Number(a.monthHours?.[mk]) || 0);
  return out;
}

export function validateAbsence(a, others) {
  if (!a.start) return 'Укажите дату начала.';
  if (!a.end) return 'Укажите дату окончания.';
  if (a.end < a.start) return 'Дата окончания не может быть раньше даты начала.';
  if (a.auto === false) {
    for (const mk of absenceMonths(a.start, a.end)) {
      const v = Number(a.monthHours?.[mk]);
      if (a.monthHours?.[mk] === '' || a.monthHours?.[mk] == null || !Number.isFinite(v)) return 'Укажите количество часов для каждого месяца.';
      if (v < 0) return 'Количество часов не может быть отрицательным.';
    }
  }
  const clash = others.find((o) => o.id !== a.id && o.start <= a.end && a.start <= o.end);
  if (clash) return 'Этот период пересекается с другим отвлечением. Измените даты.';
  return null;
}

// ---- Месяц ----
export function monthSummary(y, m, trips, absences) {
  const mk = `${y}-${p2(m)}`;
  const base = monthNorm(y, m).hours;
  let work = 0, night = 0, holiday = 0, restDay = 0, wait = 0, pass = 0;
  const monthTrips = [];
  for (const t of trips) {
    const st = t._stats || tripStats(t);
    const b = st.byMonth[mk];
    if (b && b.work > 0) {
      work += b.work; night += b.night; holiday += b.holiday; restDay += b.restDay || 0; wait += b.wait || 0; pass += b.pass || 0;
      monthTrips.push(t);
    } else if (st.live && monthKeyOf(st.start) === mk) monthTrips.push(t); // только что начатая поездка «в пути»
  }
  const absByType = { sick: 0, vacation: 0, medical: 0, study: 0, donor: 0, biz: 0, tech: 0, unpaid: 0, other: 0 };
  const monthAbs = [];
  for (const a of absences) {
    const h = absenceHoursByMonth(a)[mk];
    if (h === undefined) continue;
    monthAbs.push({ a, hours: h });
    absByType[a.type] = (absByType[a.type] || 0) + h;
  }
  const absTotal = Object.values(absByType).reduce((s, v) => s + v, 0);
  const norm = Math.max(0, base - absTotal);
  const normMin = Math.round(norm * 60);
  const pct = normMin > 0 ? work / normMin : null;
  const overtime = normMin > 0 || work > 0 ? Math.max(0, work - normMin) : 0;
  // Оплата переработки (2.43.2, по расчётным листкам Никиты май–октябрь 2026): в листке «Норма часов (по закону)» —
  // всегда по пятидневке, отвлечения вычитаются по ней же. На экране норма остаётся по выбранной неделе.
  const lawBase = monthNorm(y, m, 5).hours;
  let lawAbs = 0;
  for (const { a } of monthAbs) lawAbs += absenceHoursByMonth(a, 5)[mk] || 0;
  const lawNormMin = Math.round(Math.max(0, lawBase - lawAbs) * 60);
  const payOvertime = lawNormMin > 0 || work > 0 ? Math.max(0, work - lawNormMin) : 0;
  return { mk, base, absTotal, norm, normMin, work, night, holiday, restDay, wait, pass, overtime, lawBase, lawNormMin, payOvertime, absByType, pct, monthTrips, monthAbs };
}

// Недоработка в статистике: только завершённый месяц, за который есть записи.
export function finishedMonthShortfall(sum, currentMonth) {
  if (sum.mk >= currentMonth || !(sum.monthTrips.length || sum.monthAbs.length)) return 0;
  return Math.max(0, sum.normMin - sum.work);
}

// Норма на сегодня (2.24.9, как нарастающий итог на листке в депо): часы дней с 1-го числа по `todayKey`
// включительно, без дней отвлечений. Не больше нормы месяца с учётом отвлечений.
export function normSoFar(y, m, todayKey, absences, monthNormH) {
  const mk = `${y}-${p2(m)}`;
  if (!todayKey || todayKey.slice(0, 7) !== mk) return null;
  const absent = new Set();
  for (const a of absences) {
    if (!a?.start || !a?.end || a.start > todayKey || a.end < `${mk}-01` || !absCutsNorm(a)) continue;
    eachDate(a.start < `${mk}-01` ? `${mk}-01` : a.start, a.end > todayKey ? todayKey : a.end, (k) => absent.add(k));
  }
  let h = 0;
  eachDate(`${mk}-01`, todayKey, (k) => { if (!absent.has(k)) h += normDay(k).hours; });
  return monthNormH == null ? h : Math.min(h, monthNormH);
}

// ---- Отдых ----
export function turnaroundRest(workMin, endMs, minRestMin) {
  const rest = Math.max(Math.round(workMin / 2), minRestMin);
  return { rest, until: endMs + rest * MIN };
}

// Полный (домашний) отдых по одной или нескольким поездкам (статистика tripStats).
// (сумма рабочего времени всех поездок) × 2,6 − отдых между поездками.
// Вычитается только ПЕРВЫЙ промежуток (отдых в первом доме отдыха): второй и следующие не вычитаются
// (Никита, 10.11.2026: «если отдыхали в домах отдыха 2 раза, второй отдых не вычитается»).
// Для двух поездок это ровно формула ТЗ. Окончание считается от конца самой поздней поездки.
export function homeRestMulti(list) {
  const arr = [...list].filter((x) => Number.isFinite(x.end)).sort((a, b) => a.end - b.end);
  const work = arr.reduce((s, x) => s + x.work, 0);
  const gaps = [];
  for (let i = 1; i < arr.length; i++) gaps.push(Math.max(0, (arr[i].start - arr[i - 1].end) / MIN));
  const gap = gaps.length ? gaps[0] : 0; // вычитается
  const kept = gaps.slice(1).reduce((s, g) => s + g, 0); // не вычитается
  const full = Math.round(work * 2.6 - gap);
  const late = arr[arr.length - 1];
  return {
    list: arr, early: arr[0], late, gaps, gap, kept, work, count: arr.length,
    valid: arr.length >= 1 && full > 0,
    full,
    fullUntil: late.end + full * MIN,
    withDayOff: full + 24 * 60,
    withDayOffUntil: late.end + (full + 24 * 60) * MIN,
  };
}
export const homeRest = (sa, sb) => homeRestMulti([sa, sb]);

// ---- Форматирование ----
export function fmtDur(min, { short = false } = {}) {
  const sign = min < 0 ? '−' : '';
  const v = Math.round(Math.abs(min));
  const h = Math.floor(v / 60);
  const m = v % 60;
  if (short) return `${sign}${h} ч${m ? ` ${p2(m)}` : ''}`;
  return `${sign}${h} ч ${p2(m)} мин`;
}
export function fmtHours(hours) {
  const min = Math.round(hours * 60);
  return min % 60 ? fmtDur(min) : `${min / 60} ч`;
}
