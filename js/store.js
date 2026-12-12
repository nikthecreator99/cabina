// Состояние приложения в памяти + сохранение в IndexedDB.
import * as db from './db.js';
import { tripStats, parseLocal, MIN, legsOf, hasLegs, PENDING_MAX } from './calc.js';
import { payCfg, overRestIntervals } from './pay.js';
import { bonusRecordId, isBonusRecord, meanBonus, summarizeBonus, isSheetRecord, sheetRecordId, cleanSheet } from './payslip-bonus.js';
import { emptyLearn, normalizeLearn } from './learn-state.js';
import { setNormWeek, normWeekOf } from './calendar.js';

// minRest — общий минимальный отдых в пункте оборота (с 2.47 по умолчанию 3 ч — приказ № 339, п. 45; просьба Никиты), minShiftRest — минимальный междусменный отдых (мин).
// houses — свой минимум для домов отдыха: { [ключ станции]: { name, minRest } }.
// pay — наборы тарифных ставок: { assistant: {...}, driver: {...} } (см. pay.js).
// normWeek — по какой неделе считать норму и отвлечения (2.24.9): 5 — пятидневка (по умолчанию с 2.55.1), 6 — шестидневка.
// week5 — отметка, что настройки уже переведены на пятидневку (2.55.1, решение Никиты 12.12.2026: «всем вруби пятидневку»).
export const DEFAULT_SETTINGS = { id: 'settings', theme: 'dark', minRest: 180, minShiftRest: 16 * 60, dayOffMin: 60 * 60, tz: 'Europe/Moscow', houses: {}, pay: {}, normWeek: 5, week5: 1 };
export const DEFAULT_PROFILE = { id: 'profile', name: '', role: 'assistant', depot: '', klass: '', photo: '', phone: '' };

export const S = {
  trips: [], absences: [], routes: [], notes: [], files: [],
  settings: { ...DEFAULT_SETTINGS },
  profile: { ...DEFAULT_PROFILE },
  backup: { id: 'backup', lastAt: 0, since: 0, snoozeUntil: 0 },
  locoTypes: [],
  daysOff: [], // дни, отмеченные в календаре как «Выходной» ('YYYY-MM-DD'): только отметка, на норму и заработок не влияет
  contacts: [], // записная книжка «Телефоны»: [{ id, group, name, who, phones: [], note, createdAt, updatedAt }], только в этом телефоне
  contactGroups: [], // названия групп «Телефонов», запоминаются для следующих номеров
  newsSaved: [], // «Сохранённые» новости (11.12.2026, просьба Никиты): копии новостей с сервера, только в этом телефоне и в копии
  learn: emptyLearn(), // «Обучение» (2.23.0): прогресс курсов, серия, заморозки — только в этом телефоне (learn-state.js)
  bonusRecords: [], bonusEstimate: null, payslips: [],
  onboarded: false,
};

const listeners = new Set();
export const onChange = (fn) => listeners.add(fn);
export const offChange = (fn) => listeners.delete(fn);
export const emit = () => listeners.forEach((fn) => fn());

const clean = (o) => { const c = { ...o }; delete c._stats; delete c._statsAt; return c; };

export async function loadAll() {
  const [trips, absences, routes, notes, files, meta] = await Promise.all(
    ['trips', 'absences', 'routes', 'notes', 'files', 'meta'].map((s) => db.getAll(s).catch(() => [])));
  S.trips = trips; S.absences = absences; S.routes = routes; S.notes = notes; S.files = files;
  const m = Object.fromEntries(meta.map((x) => [x.id, x]));
  readBonusRecords(meta);
  S.settings = { ...DEFAULT_SETTINGS, ...(m.settings || {}) };
  // 2.0: вариант «Как в системе» убран, тема по умолчанию — тёмная
  if (S.settings.theme !== 'light' && S.settings.theme !== 'dark') S.settings.theme = 'dark';
  if (!S.settings.houses || typeof S.settings.houses !== 'object') S.settings.houses = {};
  if (!S.settings.pay || typeof S.settings.pay !== 'object') S.settings.pay = {};
  // 2.55.1: всем один раз — пятидневка (выбор шестидневки до 2.55.1 не отличить от умолчания); дальше человек выбирает сам
  if (m.settings && !m.settings.week5) {
    S.settings.normWeek = 5; S.settings.week5 = 1;
    try { await db.put('meta', S.settings); } catch {}
  }
  S.settings.normWeek = normWeekOf(S.settings.normWeek);
  setNormWeek(S.settings.normWeek);
  S.profile = { ...DEFAULT_PROFILE, ...(m.profile || {}) };
  S.backup = { id: 'backup', lastAt: 0, since: 0, snoozeUntil: 0, ...(m.backup || {}) };
  S.locoTypes = m.locoTypes?.list || [];
  S.daysOff = Array.isArray(m.daysOff?.list) ? m.daysOff.list.filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)) : [];
  S.contacts = Array.isArray(m.contacts?.list) ? m.contacts.list.filter((c) => c && typeof c === 'object' && c.id) : [];
  S.contactGroups = Array.isArray(m.contacts?.groups) ? m.contacts.groups.filter((g) => typeof g === 'string' && g.trim()).map((g) => g.trim().slice(0, 60)).slice(0, 50) : [];
  S.newsSaved = Array.isArray(m.newsSaved?.list) ? m.newsSaved.list.filter((x) => x && typeof x === 'object').slice(0, 300) : [];
  S.learn = normalizeLearn(m.learn);
  S.onboarded = !!m.onboarded;
  S.trips.forEach(normalizeTrip);
  S.trips.forEach((t) => { t._stats = null; statsOf(t); });
  try { localStorage.setItem('cabina-theme', S.settings.theme); localStorage.setItem('cabina-text', textSize()); } catch {}
}

// Поездки из версий 1.x: полный отдых считался и сразу показывался на главной — считаем это выбором «Полный отдых».
function normalizeTrip(t) {
  // до 2.8 вид отдыха был всегда; поле без значения у старой записи — отдых в пункте оборота
  if (t.restType === undefined) t.restType = 'turnaround';
  if (t.restType === 'home' && t.homeRest?.ids?.length && t.homeChoice === undefined) t.homeChoice = 'full';
  if (t.restType !== 'home') t.homeChoice = null;
  if (t.end == null) t.end = '';
}

export const isLive = (t) => !!t && !t.end;
export const refreshLive = () => S.trips.forEach((t) => { if (isLive(t)) statsOf(t); });

// Набор ставок для должности из профиля и отдых сверх нормы по поездкам (минуты)
// norms — нормы веса и длины маршрутов: по ним видно тяжёлый и длинносоставный поезд
export function myPay() {
  const cfg = payCfg(S.settings.pay, S.profile.role, S.bonusEstimate);
  cfg.norms = Object.fromEntries(S.routes.map((r) => [r.id, { weight: r.weightNorm, length: r.lengthNorm, distanceKm: r.distanceKm }]));
  if (cfg.shiftTest) cfg.homeShifts = homeShiftHistory(S.trips);
  return cfg;
}
export function overRestByTrip() {
  const m = new Map();
  for (const x of overRestIntervals(S.trips, statsOf)) m.set(x.trip.id, (m.get(x.trip.id) || 0) + (x.e - x.s) / MIN);
  return m;
}
export const liveTrip = () => S.trips.find(isLive) || null;
// Поездка без окончания, начало которой ещё не наступило: «Ждёт явки»
export const isPending = (t, now = nowLocal()) => isLive(t) && parseLocal(t.start) > now;

// Поездка, которая идёт сейчас или вот-вот начнётся (2.26.2, просьба Никиты: статус поездки важнее любого отдыха).
// Кроме «в пути» и «ждёт явки» — и поездка, записанная сразу с окончанием: идёт сейчас (явка прошла, окончание впереди)
// или явка в ближайшие 3 суток. { trip, soon } или null; soon — явка ещё впереди.
export function tripNow(now = nowLocal()) {
  const live = liveTrip();
  if (live) return { trip: live, soon: isPending(live, now) };
  let next = null;
  for (const t of S.trips) {
    const st = statsOf(t);
    if (!Number.isFinite(st.start) || !Number.isFinite(st.end)) continue;
    if (st.start <= now && now < st.end) return { trip: t, soon: false };
    if (st.start > now && st.start - now <= PENDING_MAX * MIN && (!next || st.start < statsOf(next).start)) next = t;
  }
  return next ? { trip: next, soon: true } : null;
}

// Статистика поездки. Поездка «в пути» пересчитывается раз в минуту до текущего момента.
export function statsOf(t) {
  if (isLive(t)) {
    const now = nowLocal();
    if (!t._stats || t._statsAt !== now) { t._stats = tripStats(t, now); t._statsAt = now; }
    return t._stats;
  }
  return t._stats || (t._stats = tripStats(t));
}

// ---- Время «сейчас» в выбранном часовом поясе ----
export function nowLocal() {
  const tz = S.settings.tz === 'auto' ? undefined : S.settings.tz;
  try {
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const g = (t) => +parts.find((p) => p.type === t).value;
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
  } catch {
    const d = new Date();
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
  }
}

// ---- Маршруты и локомотивы ----
// Нормативное время маршрута (2.11), в минутах: от явки до начала приёмки в депо, всего от явки до отправления,
// от окончания сдачи до окончания работы (walkMin). Только для справки: на часы и заработок не влияет.
// handMin (сдача после прибытия) убрано в 2.11.1 по просьбе Никиты и больше не показывается.
// У поездки со сменой локомотива приёмка и отправление — по маршруту первого локомотива, окончание работы — по последнему.
export const TIME_NORMS = ['acceptMin', 'departMin', 'walkMin'];
export function timeNorms(trip) {
  if (!trip) return null;
  const route = (x) => (x?.routeId && S.routes.find((r) => r.id === x.routeId)) || null;
  const first = route(trip);
  const last = hasLegs(trip) ? route(trip.legs[trip.legs.length - 1]) : first;
  const n = { accept: first?.acceptMin || 0, depart: first?.departMin || 0, walk: last?.walkMin || 0 };
  // 2.21.2 (Никита): поездка началась следованием пассажиром — локомотив сейчас не принимаем,
  // приёмка и отправление по нормативу не нужны (остаётся только «от окончания сдачи»)
  if ((n.accept || n.depart) && startsAsPassenger(trip, Math.max(n.accept, n.depart))) n.accept = n.depart = 0;
  return n.accept > 0 || n.depart > 0 || n.walk > 0 ? n : null;
}
// Следование пассажиром начинается не позже отправления по нормативу (от явки + norm минут)
export function startsAsPassenger(trip, norm = 0) {
  const s = parseLocal(trip?.start || '');
  if (!Number.isFinite(s)) return false;
  return (trip.passenger || []).some((p) => {
    const ps = parseLocal(p?.start || '');
    return Number.isFinite(ps) && ps >= s && ps <= s + Math.max(norm, 0) * MIN;
  });
}
export const routeText = (r) => (r ? `${r.from} → ${r.to}` : '');
export const stationKey = (name) => String(name || '').trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
export const sameSt = (a, b) => stationKey(a) === stationKey(b);

// ---- Участки (2.25, просьба Никиты: «маршруты» → «участки» со станциями по порядку) ----
// Участок — прежний маршрут: { id, from, to, distanceKm, нормы…, stations: ['Нименга', …] } — промежуточные станции
// от from к to по порядку (без концов). Поездка (и каждый локомотив после смены) может проехать часть участка:
// stFrom/stTo — станции отправления и прибытия на этом участке (в любую сторону). Нет stFrom/stTo — весь участок от А к Б.
// routeLabel у такой поездки — «Малошуйка → Поньга»: так её поймут прежние версии и она переживёт удаление участка.
export const STATIONS_MAX = 60;
export const sectionText = (r) => (r ? `${r.from} — ${r.to}` : '');
export const stationsList = (r) => (r ? [r.from, ...(Array.isArray(r.stations) ? r.stations : []), r.to] : []);
// Номер станции на участке (-1 — нет такой)
export const stationIdx = (r, name) => stationsList(r).findIndex((x) => sameSt(x, name));
// Часть участка: станции есть на участке и разные — { from, to, i, j }, иначе null
export function segOf(r, a, b) {
  if (!r || !a || !b) return null;
  const i = stationIdx(r, a); const j = stationIdx(r, b);
  return i >= 0 && j >= 0 && i !== j ? { from: stationsList(r)[i], to: stationsList(r)[j], i, j } : null;
}
// Весь участок от А к Б — тогда stFrom/stTo не храним
export const isWhole = (r, a, b) => !!r && sameSt(a, r.from) && sameSt(b, r.to);
const legSection = (x) => (x?.routeId && S.routes.find((y) => y.id === x.routeId)) || null;
// Маршрут одного плеча (или поездки без смены локомотива): по участку или подпись
export function legRoute(x) {
  const e = legSection(x) && legEnds(x);
  return e ? `${e.from} → ${e.to}` : x?.routeLabel || '';
}
// Концы плеча: станции на участке, весь участок или подпись «А → Б». null — маршрут не указан.
export function legEnds(x) {
  const r = legSection(x);
  if (r) return x.stFrom && x.stTo ? { from: x.stFrom, to: x.stTo } : { from: r.from, to: r.to };
  const m = String(x?.routeLabel || '').split(/\s*(?:→|—|->)\s*/);
  return m.length === 2 && m[0] && m[1] ? { from: m[0].trim(), to: m[1].trim() } : null;
}
// Одна явка охватывает все записи до домашнего отдыха, включая манёвры и отдых в ПО.
export function homeShiftHistory(trips, now = nowLocal()) {
  const ordered = trips.filter(t => parseLocal(t.start) <= now).sort((a, b) => a.start.localeCompare(b.start));
  const shifts = [];
  const depots = [];
  let shift, candidate = '', streak = 0, runStart = 0;
  for (const t of ordered) {
    if (!shift) {
      shift = { month: t.start.slice(0, 7), from: stationKey(legEnds(t)?.from) };
      shifts.push(shift);
    }
    if (t.restType !== 'home' || !t.end || !(parseLocal(t.end) <= now)) continue;
    const name = legEnds(t.legs?.at(-1) || t)?.to;
    const station = stationKey(name);
    if (station !== candidate) {
      candidate = station;
      streak = 0;
      runStart = shifts.length - 1;
    }
    if (station && ++streak === 3 && station !== depots.at(-1)?.station) {
      // При переводе первая поездка на новую станцию ещё могла начаться в старом депо.
      const firstDeparture = runStart + (shifts[runStart].from === station ? 0 : 1);
      depots.push({ start: depots.length ? firstDeparture : 0, station, name });
    }
    shift = null;
  }
  const months = {};
  let depotIndex = 0;
  shifts.forEach((s, i) => {
    if (i === depots[depotIndex + 1]?.start) depotIndex++;
    const depot = depots[depotIndex];
    const month = months[s.month] ??= { count: 0, missingRoute: false };
    if (!s.from) month.missingRoute = true;
    if (depot && s.from === depot.station) month.count++;
  });
  return { home: depots.at(-1)?.name || '', months };
}

// Километры плеча: весь участок — его длина; часть — длина участка / число перегонов × проеханные перегоны.
// Станции, которых на участке больше нет, — 0 (не угадываем).
export function legKm(x) {
  const r = legSection(x);
  const km = Number(r?.distanceKm) || 0;
  if (!(km > 0)) return 0;
  if (!(x.stFrom && x.stTo)) return km;
  const s = segOf(r, x.stFrom, x.stTo);
  const n = stationsList(r).length - 1;
  return s && n > 0 ? Math.round((km * Math.abs(s.j - s.i)) / n * 10) / 10 : 0;
}
// Ключ «того же пути» для сравнения времени (рекорд скорости): участок и его часть
export const legKey = (x) => (x?.routeId ? `${x.routeId}${x.stFrom && x.stTo ? `|${stationKey(x.stFrom)}|${stationKey(x.stTo)}` : ''}` : legRoute(x).toLowerCase());
// Станции поездки по порядку: у смены локомотива — «А → Б → А». null — где-то нет маршрута или плечи не стыкуются.
export function stationsOf(trip) {
  const ends = legsOf(trip).map(legEnds);
  if (!ends.every(Boolean) || ends.some((e, i) => i > 0 && !sameSt(ends[i - 1].to, e.from))) return null;
  return [ends[0].from, ...ends.map((e) => e.to)];
}
export function routeOf(trip) {
  if (!hasLegs(trip)) return legRoute(trip);
  const st = stationsOf(trip);
  return st ? st.join(' → ') : legsOf(trip).map(legRoute).filter(Boolean).join(', ');
}
// Плечо, на котором едут в момент ms (у поездки «в пути»)
export function legAt(trip, ms) {
  const legs = legsOf(trip);
  let cur = legs[0];
  for (const l of legs.slice(1)) if (parseLocal(l.start) <= ms) cur = l;
  return cur;
}
// Маршрут есть в поездке — у первого локомотива или после смены
export const usesRoute = (trip, id) => !!id && legsOf(trip).some((l) => l.routeId === id);
// Локомотивы поездки по порядку — только те, где указан тип или номер: [{ type, number }]
export const locosOf = (trip) => legsOf(trip).filter((l) => String(l.locoType || '').trim() || normNum(l.locoNumber))
  .map((l) => ({ type: l.locoType || '', number: l.locoNumber || '' }));
// Локомотивы для карточки поездки на главной (просьба Никиты 08.12.2026): тот же локомотив подряд с тем же видом — одним значком;
// если в поездке разные виды движения (тот же локомотив — грузом, потом резервом) — у каждого значка мелко вид: [{ type, number, kind }]
export const KIND_SHORT = { freight: 'груз', passenger: 'пасс.', reserve: 'резерв', shunt: 'манёвры' };
export function locoChips(trip) {
  const out = [];
  for (const l of legsOf(trip)) {
    if (!(String(l.locoType || '').trim() || normNum(l.locoNumber))) continue;
    const kind = KIND_SHORT[l.kind] ? l.kind : 'freight';
    const last = out[out.length - 1];
    if (last && last.kind === kind && locoKey(last.type, last.number) === locoKey(l.locoType, l.locoNumber)) continue;
    out.push({ type: l.locoType || '', number: l.locoNumber || '', kind });
  }
  const mixed = new Set(out.map((c) => c.kind)).size > 1;
  return out.map((c) => ({ ...c, kindLabel: mixed ? KIND_SHORT[c.kind] : '' }));
}
export const locosText = (trip) => locosOf(trip).map((l) => locoLabel(l.type, l.number)).join(', ');

const LAT2CYR = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', Y: 'У' };
export const normType = (t) => String(t || '').trim().toUpperCase().replace(/\s+/g, '').replace(/[ABCEHKMOPTXY]/g, (c) => LAT2CYR[c]);
export const normNum = (n) => String(n || '').trim().replace(/^№\s*/, '').replace(/\s+/g, '').toUpperCase();
export const locoKey = (type, num) => `${normType(type)}|${normNum(num)}`;
export function locoLabel(type, num) {
  const t = String(type || '').trim();
  const n = normNum(num);
  if (t && n) return `${t} №${n}`;
  if (t) return t;
  if (n) return `№${n}`;
  return '';
}

export function knownTypes() {
  const seen = new Map();
  const add = (t, w) => { const k = normType(t); if (!k) return; if (!seen.has(k) || seen.get(k).w < w) seen.set(k, { label: String(t).trim(), w }); };
  S.locoTypes.forEach((t, i) => add(t, -1000 + i));
  S.trips.forEach((t) => { const w = parseLocal(t.start) || 0; for (const l of locosOf(t)) add(l.type, w); });
  S.notes.forEach((n) => add(n.type, n.createdAt || 0));
  return [...seen.values()].sort((a, b) => b.w - a.w).map((x) => x.label);
}

export const notesFor = (type, num) => {
  const k = locoKey(type, num);
  return S.notes.filter((n) => locoKey(n.type, n.number) === k).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
};

// ---- Сохранение ----
// «Ещё»: порядок строк (2.21, settings.extraOrder). Сохранённое — сначала, новые пункты — в конец; неизвестное отбрасываем.
// 'shop' — «Магазин» (2.42.4), с 2.52 — «CABINA Плюс» (страница data/plus.html; ключ прежний — порядок у людей сохранён). В будущем iOS-приложении строки быть не должно
// (App Store 3.1.1: ни кнопки оплаты, ни ссылки на неё).
// «Помощь и поддержка» — первой (решение Никиты 26.11.2026); у тех, кто сам менял порядок, остаётся их порядок
// 2.53 (Никита 04.12.2026): «CABINA Плюс» — первой строкой, сразу под CABINA AI и расчётным листком. Кто уже двигал строки
// до этого, у того «Плюс» поднимается наверх один раз: пока человек снова не поменял порядок сам (тогда ставится plusTop).
// 'news' (2.55) — «Новости CABINA» сразу под «CABINA Плюс»; у кого порядок сохранён — встаёт туда же один раз
export const EXTRA_KEYS = ['shop', 'news', 'help', 'notes', 'docs', 'phones', 'fix', 'vu45', 'ideas'];
export function extraOrder(saved = S.settings.extraOrder, plusTop = S.settings.extraPlusTop) {
  let mine = Array.isArray(saved) ? saved.filter((k, i) => EXTRA_KEYS.includes(k) && saved.indexOf(k) === i) : [];
  if (mine.length && plusTop !== true) mine = ['shop', ...mine.filter((k) => k !== 'shop')];
  if (mine.includes('shop') && !mine.includes('news')) mine.splice(mine.indexOf('shop') + 1, 0, 'news');
  return [...mine, ...EXTRA_KEYS.filter((k) => !mine.includes(k))];
}

// Размер текста (2.21.6): 'm' обычный, 'l' крупный, 'xl' очень крупный
export const TEXT_SIZES = [{ id: 'm', name: 'Обычный' }, { id: 'l', name: 'Крупный' }, { id: 'xl', name: 'Очень крупный' }];
export const textSize = (v = S.settings?.textSize) => (TEXT_SIZES.some((x) => x.id === v) ? v : 'm');

function readBonusRecords(meta) {
  S.bonusRecords = meta.filter(r => isBonusRecord(r.id));
  S.bonusEstimate = meanBonus(S.bonusRecords);
  S.payslips = meta.filter(r => isSheetRecord(r.id) && cleanSheet(r.sheet)).sort((a, b) => (a.id < b.id ? 1 : -1));
}

// Сохранённые листки (2.53.4): один на месяц, новый за тот же месяц заменяет старый. Свои данные — без подписки тоже.
export async function savePayslipSheet(sheet, ocr = false) {
  const clean = cleanSheet(sheet), id = sheetRecordId(clean?.period);
  if (!id || !clean.rows.length) return null;
  try {
    await db.put('meta', { id, sheet: clean, ocr: !!ocr, savedAt: new Date().toISOString() });
    readBonusRecords(await db.getAll('meta'));
  } catch { return null; }
  return id;
}
export async function forgetPayslipSheet(id) {
  if (!isSheetRecord(id)) return;
  await db.write([{ store: 'meta', del: id }]);
  readBonusRecords(await db.getAll('meta'));
}

export async function rememberPayslipBonus(sheet, replacedPeriod = null) {
  const record = summarizeBonus(sheet);
  const oldId = bonusRecordId(replacedPeriod);
  const ops = [];
  if (oldId && oldId !== record?.id) ops.push({ store: 'meta', del: oldId });
  if (record) {
    if (record.base || Object.keys(record.premiums).length || Object.keys(record.corrections).length) {
      ops.push({ store: 'meta', put: record });
    } else ops.push({ store: 'meta', del: record.id });
  }
  if (ops.length) {
    // Отчёт остаётся доступным, даже если на устройстве нет места для итогов.
    try {
      await db.write(ops);
      readBonusRecords(await db.getAll('meta'));
    } catch {}
  }
  return S.bonusEstimate;
}

export async function forgetPayslipBonuses() {
  const records = (await db.getAll('meta')).filter(r => isBonusRecord(r.id));
  if (records.length) await db.write(records.map(r => ({ store: 'meta', del: r.id })));
  readBonusRecords(await db.getAll('meta'));
  emit();
}

// «Обучение»: прогресс целиком (уже проверенный learn-state.js), запись meta 'learn'
export async function saveLearn(next) {
  S.learn = next;
  await db.put('meta', { ...next, id: 'learn' });
}

export async function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  if ('normWeek' in patch) {
    S.settings.normWeek = normWeekOf(S.settings.normWeek);
    setNormWeek(S.settings.normWeek);
  }
  await db.put('meta', S.settings);
  try { localStorage.setItem('cabina-theme', S.settings.theme); localStorage.setItem('cabina-text', textSize()); } catch {}
  emit();
}

export async function saveProfile(patch) {
  S.profile = { ...S.profile, ...patch, id: 'profile' };
  await db.put('meta', S.profile);
  emit();
}

export async function saveBackupInfo(patch) {
  S.backup = { ...S.backup, ...patch, id: 'backup' };
  await db.put('meta', S.backup);
}

// Отметка «Выходной» на дне календаря (одна запись в meta)
export async function setDayOff(key, on) {
  const list = S.daysOff.filter((k) => k !== key);
  if (on) list.push(key);
  list.sort();
  await db.put('meta', { id: 'daysOff', list });
  S.daysOff = list;
  emit();
}

// Сохранённые новости — одной записью в meta (как записная книжка): попадают в резервную копию, на сервер не уходят.
// Что внутри — проверяет news.js (cleanNews) при каждом показе.
export async function saveNewsSaved(list) {
  await db.put('meta', { id: 'newsSaved', list });
  S.newsSaved = list;
  emit();
}

// Записная книжка хранится одной записью в meta (как типы локомотивов): попадает в резервную копию без смены схемы базы
const groupKey = (g) => String(g || '').trim().toLowerCase().replace(/ё/g, 'е');
async function putContacts(list, groups) {
  await db.put('meta', { id: 'contacts', list, groups });
  S.contacts = list;
  S.contactGroups = groups;
  emit();
}
// Группа нового номера запоминается: в следующий раз её можно выбрать одним нажатием
export async function saveContact(c) {
  const list = S.contacts.filter((x) => x.id !== c.id);
  list.push(c);
  const g = String(c.group || '').trim();
  const groups = g && !S.contactGroups.some((x) => groupKey(x) === groupKey(g)) ? [...S.contactGroups, g].slice(-50) : S.contactGroups;
  await putContacts(list, groups);
}
export async function deleteContact(id) {
  await putContacts(S.contacts.filter((x) => x.id !== id), S.contactGroups);
}
// Убрать запомненную группу из подсказок (номера в ней остаются, просто без группы)
export async function forgetContactGroup(name) {
  const k = groupKey(name);
  await putContacts(S.contacts.map((c) => (groupKey(c.group) === k ? { ...c, group: '' } : c)), S.contactGroups.filter((g) => groupKey(g) !== k));
}

export async function setOnboarded() {
  S.onboarded = true;
  await db.put('meta', { id: 'onboarded', at: Date.now() });
}

let persistAsked = false;
async function askPersist() {
  if (persistAsked) return;
  persistAsked = true;
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch {}
}

export async function saveTrip(trip, noteOp, photoOps = []) {
  const ops = [{ store: 'trips', put: clean(trip) }, ...photoOps];
  let types = S.locoTypes;
  for (const l of locosOf(trip)) {
    const t = String(l.type || '').trim();
    if (t && !types.some((x) => normType(x) === normType(t))) types = [t, ...types].slice(0, 50);
  }
  if (types !== S.locoTypes) ops.push({ store: 'meta', put: { id: 'locoTypes', list: types } });
  if (noteOp?.put) ops.push({ store: 'notes', put: noteOp.put });
  if (noteOp?.del) ops.push({ store: 'notes', del: noteOp.del });
  await db.write(ops);
  S.locoTypes = types;
  trip._stats = null;
  statsOf(trip);
  const i = S.trips.findIndex((x) => x.id === trip.id);
  if (i >= 0) S.trips[i] = trip; else S.trips.push(trip);
  if (noteOp?.put) { const j = S.notes.findIndex((n) => n.id === noteOp.put.id); if (j >= 0) S.notes[j] = noteOp.put; else S.notes.push(noteOp.put); }
  if (noteOp?.del) S.notes = S.notes.filter((n) => n.id !== noteOp.del);
  askPersist();
  emit();
}

export async function deleteTrip(id) {
  const linked = S.notes.filter((n) => n.tripId === id).map((n) => ({ ...n, tripId: null }));
  const photos = db.isMemoryMode() ? [] : [{ store: 'blobs', del: db.tripPhotoRange(id) }];
  await db.write([{ store: 'trips', del: id }, ...photos, ...linked.map((n) => ({ store: 'notes', put: n }))]);
  S.trips = S.trips.filter((t) => t.id !== id);
  linked.forEach((n) => { const j = S.notes.findIndex((x) => x.id === n.id); if (j >= 0) S.notes[j] = n; });
  emit();
}

async function upsert(store, list, obj) {
  await db.put(store, obj);
  const arr = S[list];
  const i = arr.findIndex((x) => x.id === obj.id);
  if (i >= 0) arr[i] = obj; else arr.push(obj);
  askPersist();
  emit();
}
async function remove(store, list, id) {
  await db.del(store, id);
  S[list] = S[list].filter((x) => x.id !== id);
  emit();
}

export const saveAbsence = (a) => upsert('absences', 'absences', a);
export const deleteAbsence = (id) => remove('absences', 'absences', id);
export const saveRoute = (r) => upsert('routes', 'routes', r);
// Участок со станциями: переименованные станции (renames: [старое, новое]) меняются и в поездках по нему
export async function saveSection(r, renames = []) {
  const ren = (name) => { const m = renames.find(([a]) => sameSt(a, name)); return m ? m[1] : name; };
  const fix = (x) => {
    if (x.routeId !== r.id || !x.stFrom || !x.stTo) return x;
    const a = ren(x.stFrom); const b = ren(x.stTo);
    const y = { ...x, stFrom: a, stTo: b, routeLabel: `${a} → ${b}` };
    if (isWhole(r, a, b)) { delete y.stFrom; delete y.stTo; y.routeLabel = routeText(r); }
    return y;
  };
  const affected = renames.length ? S.trips.filter((t) => usesRoute(t, r.id)).map((t) => ({ ...fix(t), ...(hasLegs(t) ? { legs: t.legs.map(fix) } : {}) }))
    .filter((t) => JSON.stringify(clean(t)) !== JSON.stringify(clean(S.trips.find((x) => x.id === t.id)))) : [];
  await db.write([{ store: 'routes', put: r }, ...affected.map((t) => ({ store: 'trips', put: clean(t) }))]);
  const i = S.routes.findIndex((x) => x.id === r.id);
  if (i >= 0) S.routes[i] = r; else S.routes.push(r);
  affected.forEach((t) => { t._stats = null; statsOf(t); const k = S.trips.findIndex((x) => x.id === t.id); S.trips[k] = t; });
  askPersist();
  emit();
}
export const saveNote = (n) => upsert('notes', 'notes', n);
export const deleteNote = (id) => remove('notes', 'notes', id);

export async function deleteRoute(id) {
  const r = S.routes.find((x) => x.id === id);
  // поездки сохраняют название участка (или своей части) — и у каждого локомотива после смены тоже
  const off = (x) => { if (x.routeId !== id) return x; const { stFrom, stTo, ...y } = x; return { ...y, routeId: null, routeLabel: legRoute(x) || routeText(r) }; };
  const affected = S.trips.filter((t) => usesRoute(t, id)).map((t) => ({ ...off(t), ...(hasLegs(t) ? { legs: t.legs.map(off) } : {}) }));
  await db.write([{ store: 'routes', del: id }, ...affected.map((t) => ({ store: 'trips', put: clean(t) }))]);
  S.routes = S.routes.filter((x) => x.id !== id);
  affected.forEach((t) => { t._stats = null; statsOf(t); const i = S.trips.findIndex((x) => x.id === t.id); S.trips[i] = t; });
  emit();
}

// ---- Файлы ----
export async function addFile(meta, data) {
  await db.write([{ store: 'blobs', put: { id: meta.id, data } }, { store: 'files', put: meta }]);
  S.files.push(meta);
  askPersist();
}
export async function saveFileMeta(meta) {
  await db.put('files', meta);
  const i = S.files.findIndex((f) => f.id === meta.id);
  if (i >= 0) S.files[i] = meta; else S.files.push(meta);
  emit();
}
export async function deleteFiles(ids) {
  const ops = [];
  for (const id of ids) { ops.push({ store: 'files', del: id }); ops.push({ store: 'blobs', del: id }); }
  await db.write(ops);
  const set = new Set(ids);
  S.files = S.files.filter((f) => !set.has(f.id));
  emit();
}
export const getBlob = (id) => db.get('blobs', id);
