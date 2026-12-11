import { tripPhotoFields, bindTripPhotos } from './trip-photos.js';
import { newMeters, meterLabels, meterModes, meterDelta, meterIssues, seriesKey } from './meters.js';
// Формы: поездка, отвлечение, маршрут, заметки о локомотивах.
import { I, esc, openLayer, closeLayer, sheet, confirmDialog, infoDialog, toast, uid, MONTHS, MONTHS_SHORT, MONTHS_PREP, hm, whenShort, dayMonth, dateRange, attachSwipe, plural, small } from './ui.js';
import {
  S, statsOf, nowLocal, normType, routeText, routeOf, knownTypes, notesFor, locoKey, locoLabel, normNum, isLive, isPending, myPay, onChange, offChange,
  saveSettings, saveTrip, deleteTrip, saveAbsence, deleteAbsence, saveRoute, deleteRoute, saveNote, deleteNote, timeNorms, legEnds, stationsOf, locosOf, usesRoute,
  legRoute, segOf, isWhole, stationsList, sectionText, saveSection, legKm, STATIONS_MAX,
} from './store.js';
import {
  tripStats, validateTrip, parseLocal, fmtLocal, fmtDur, fmtHours, turnaroundRest,
  autoAbsenceHours, absenceBreakdown, absenceMonths, validateAbsence, monthSummary, DAY, MIN, LEGS_MAX, legsOf,
  afterPassWait, absCutsNorm, ABS_NAME_MAX, isSolo,
} from './calc.js';
import { normDay } from './calendar.js';
import { routeEnds, sameSt, houseOf, houseMinRest, computeHomeRest, queueUntil, dayOffMin, dayOffUntil, restEndOf, HOME_PICKS, lastFinished } from './rest.js';
import { paySet, tripPay, overRestIntervals, hasRate, sectionPct, fmtRub, vacationPay, VAC_MIN_MONTHS, vacationAid, VAC_AID_PCT, VAC_AID_MONTHS } from './pay.js';
import { careerOf, myOklad } from './career.js';
import { offerMedReminder, lastMedical, medFormHtml, medClick, medChange } from './med.js';
import { openReceive, sectionFor } from './share.js';
import { openRemind } from './remind.js';
import { awardSnapshot, awardNews, celebrate } from './awards.js';
import { locoNotesButton, openLocoNotesSheet as openNotesSheet, shareSwitchHtml, toggleShare, shareTooLong } from './loconotes.js';
import { NOTE_SHARE_MAX } from './colleagues.js';
import { tripOverlap, tripAbsences, absenceTrips, tripLength, LONG_TRIP_MIN } from './checks.js';
import { matesOf, mateKey, MATES_MAX, lastMates } from './mates.js';
import { openMatePicker } from './mate-pick.js';
import { tripFormTour, homeRestButtonTour, homeRestPickTour, absenceTour, waitTour, routeNormsTour, sectionPickTour } from './tours.js';

export { computeHomeRest };

const $ = (root, sel) => root.querySelector(sel);
const setHTML = (node, html) => { if (node && node.__html !== html) { node.innerHTML = html; node.__html = html; } };
const addDays = (key, n) => fmtLocal(parseLocal(`${key}T00:00`) + n * DAY).slice(0, 10);
// Отвлечения, на которые поездка попадать не должна (медкомиссия — с 2.21.7: Никита — «в день медкомиссии поездки быть не может»)
const ABS_CLASH = { sick: 'больничный', vacation: 'отпуск', study: 'учёбу', medical: 'медкомиссию', donor: 'донорский день', unpaid: 'день за свой счёт' };
const timesKey = (t) => JSON.stringify([t?.start || '', t?.end || '', (t?.passenger || []).map((p) => [p.start, p.end]), (t?.waiting || []).map((p) => [p.start, p.end])]);
const daysIn = (a, b) => Math.round((Date.parse(`${b}T00:00Z`) - Date.parse(`${a}T00:00Z`)) / DAY) + 1;
const monthName = (mk) => `${MONTHS[+mk.slice(5, 7) - 1]} ${mk.slice(0, 4)}`;

export let navigateToMonth = () => {};
export const setNavigator = (fn) => { navigateToMonth = fn; };
export let openTariffs = () => {};
export const setTariffsOpener = (fn) => { openTariffs = fn; };

export const ABS_TYPES = {
  sick: { label: 'Больничный', icon: I.sick, cls: 'c-sick', color: 'var(--sick)' },
  vacation: { label: 'Отпуск', icon: I.vacation, cls: 'c-vacation', color: 'var(--vacation)' },
  medical: { label: 'Медкомиссия', icon: I.medical, cls: 'c-medical', color: 'var(--medical)' },
  study: { label: 'Учёба', icon: I.learn, cls: 'c-study', color: 'var(--study)' },
  // 2.45.5 (просьба Никиты 29.11.2026): день отдыха за сдачу крови, ст. 186 ТК — оплачивается по среднему, как учёба
  donor: { label: 'Донорский день', icon: I.donor, cls: 'c-donor', color: 'var(--donor)' },
  // 2.47 (решение Никиты 29.11.2026, по разбору экранов): командировка — по среднему за час (ст. 167 ТК), техучёба —
  // только норма, «За свой счёт» — из нормы НЕ вычитается (за недоработку по этим дням доплаты не будет),
  // «Другое» — своё название и выбор «вычитать из нормы»
  biz: { label: 'Командировка', pick: 'Команди\u00adровка', icon: I.briefcase, cls: 'c-biz', color: 'var(--biz)' },
  tech: { label: 'Техучёба', icon: I.techStudy, cls: 'c-tech', color: 'var(--tech)' },
  unpaid: { label: 'За свой счёт', icon: I.unpaid, cls: 'c-unpaid', color: 'var(--unpaid)' },
  other: { label: 'Другое', icon: I.more, cls: 'c-other', color: 'var(--other-abs)' },
};
// название отвлечения: у «Другого» — то, что вписал человек
export const absLabel = (a) => (a?.type === 'other' && String(a.name || '').trim() ? String(a.name).trim().slice(0, ABS_NAME_MAX) : (ABS_TYPES[a?.type] || ABS_TYPES.sick).label);

function errorBox(msg) { return msg ? `<div class="error-box" role="alert">${I.alert}<span>${esc(msg)}</span></div>` : ''; }
function showError(el, msg) {
  const box = $(el, '[data-error]');
  box.innerHTML = errorBox(msg);
  if (msg) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// =====================================================================
// ПОЕЗДКА
// =====================================================================
export function tripLabelShort(t) {
  const st = statsOf(t);
  if (!Number.isFinite(st.start)) return 'Поездка';
  const d = new Date(st.start);
  return `${d.getUTCDate()} ${MONTHS_SHORT[d.getUTCMonth()]} · ${hm(st.start)} — ${isLive(t) ? 'в пути' : hm(st.end)}`;
}

// Вся поездка «туда и обратно»: эта поездка и предыдущие подряд, после которых был отдых в пункте оборота.
// Цепочка рвётся на домашнем отдыхе, на разрыве больше 48 ч или если маршруты не стыкуются.
export function suggestChain(draft) {
  const ds = tripStats(draft);
  const chain = [{ id: draft.id, trip: draft, stats: ds }];
  const before = S.trips.filter((t) => t.id !== draft.id && !isLive(t)).map((t) => ({ id: t.id, trip: t, stats: statsOf(t) }))
    .filter((x) => Number.isFinite(x.stats.end) && x.stats.end <= ds.start).sort((a, b) => b.stats.end - a.stats.end);
  let cur = chain[0];
  for (const o of before) {
    if (o.trip.restType !== 'turnaround') break;
    if (cur.stats.start - o.stats.end > 48 * 3600000) break;
    const a = routeEnds(o.trip);
    const b = routeEnds(cur.trip);
    if (a && b && !sameSt(a.to, b.from)) break;
    chain.push(o);
    cur = o;
    if (chain.length >= 8) break;
  }
  chain.reverse();
  const ends = chain.map((c) => routeEnds(c.trip));
  // у поездки со сменой локомотива — все её станции: «А → Б → А»
  const sts = chain.map((c) => stationsOf(c.trip));
  const path = sts.every(Boolean) ? [sts[0][0], ...sts.flatMap((x) => x.slice(1))].join(' → ') : '';
  const roundTrip = ends.every(Boolean) && chain.length > 1 && sameSt(ends[0].from, ends[ends.length - 1].to);
  return { chain, path, roundTrip };
}

function homeCandidates(draft, draftValid) {
  const now = nowLocal();
  const others = S.trips.filter((t) => t.id !== draft.id && !isLive(t)).map((t) => ({ id: t.id, trip: t, stats: statsOf(t) }))
    .filter((x) => Number.isFinite(x.stats.end));
  if (draftValid) {
    const ds = tripStats(draft);
    const before = others.filter((x) => x.stats.end <= ds.end && x.stats.end <= Math.max(now, ds.end)).sort((a, b) => b.stats.end - a.stats.end).slice(0, 3);
    return [{ id: draft.id, trip: draft, stats: ds, self: true }, ...before];
  }
  return others.filter((x) => x.stats.end <= now).sort((a, b) => b.stats.end - a.stats.end).slice(0, 4);
}

const statusOf = (now, start, until, { on = 'Отдых ещё продолжается', off = 'Отдых завершён' } = {}) => (now < start ? '<span class="status off">Начнётся после поездки</span>'
  : until > now ? `<span class="status on">● ${on}</span>` : `<span class="status off">${off}</span>`);

export function restBlock(trip, { now = nowLocal(), pool = S.trips } = {}) {
  const st = tripStats(trip);
  if (!Number.isFinite(st.end)) return '';
  if (trip.restType === 'home') {
    const r = computeHomeRest(trip, trip.homeRest?.ids, pool);
    const head = `<div class="calc-head has-info"><span>Полный отдых</span><button type="button" class="info-btn" data-act="full-rest-info" aria-label="Как считается полный отдых">${I.excl}</button></div>`;
    if (!r) return `${head}<div class="calc-row"><span>Выберите поездки для расчёта полного отдыха</span></div>`;
    if (r.missing) return `${head}<div class="calc-row"><span>Одна из выбранных поездок удалена. Выберите поездки заново.</span></div>`;
    if (!r.valid) return `${head}<div class="calc-row"><span>Эти поездки не подходят для расчёта. Выберите другие поездки.</span></div>`;
    // 2.24.8: вычитается только первый отдых в доме отдыха, второй и следующие — нет
    const many = r.gaps.length > 1;
    return `${head}
      <div class="calc-row"><span>${r.count > 1 ? `Поездки${r.count > 2 ? ` (${r.count})` : ''}` : 'Поездка'}</span><b>${r.count > 1 ? `${esc(tripLabelShort(r.earlyTrip).split(' · ')[0])} → ${esc(tripLabelShort(r.lateTrip).split(' · ')[0])}` : esc(tripLabelShort(r.lateTrip))}</b></div>
      <div class="calc-row"><span>${r.count > 1 ? 'Рабочее время всего' : 'Рабочее время'}</span><b>${fmtDur(r.work)}</b></div>
      ${r.count > 1 ? `<div class="calc-row" id="tf-gap"><span>${many ? 'Первый отдых — вычитается' : 'Отдых между ними'}</span><b>${fmtDur(r.gap)}</b></div>` : ''}
      ${many ? `<div class="calc-row" id="tf-gap-kept"><span>${r.gaps.length > 2 ? 'Следующие отдыхи' : 'Второй отдых'} — не вычитается</span><b>${fmtDur(r.kept)}</b></div>` : ''}
      <div class="calc-row main"><span>Полный отдых</span><b>${fmtDur(r.full)}</b></div>
      <div class="calc-note" id="tf-full-formula">${fmtDur(r.work, { short: true })} × 2,6${r.gap ? ` − ${fmtDur(r.gap, { short: true })}` : ''} = ${fmtDur(r.full)}</div>
      <div class="calc-row"><span>Окончание</span><b>${whenShort(r.fullUntil, now)}</b></div>
      <div class="calc-row main"><span>С выходным (+24 ч)</span><b>${fmtDur(r.withDayOff)}</b></div>
      <div class="calc-row"><span>Окончание</span><b>${whenShort(r.withDayOffUntil, now)}</b></div>`;
  }
  const house = houseOf(trip);
  const min = houseMinRest(house);
  const r = turnaroundRest(st.work, st.end, min);
  const custom = house && min !== S.settings.minRest;
  return `<div class="calc-head">Отдых в пункте оборота</div>
    ${house ? `<div class="calc-row"><span>Дом отдыха</span><b>${esc(house)}</b></div>` : ''}
    <div class="calc-row main"><span>Длительность</span><b>${fmtDur(r.rest)}</b></div>
    ${custom ? `<div class="calc-row"><span>Минимум для этого дома отдыха</span><b>${fmtDur(min)}</b></div>` : ''}
    <div class="calc-row"><span>Окончание</span><b>${whenShort(r.until, now)}</b></div>
    <div class="calc-row"><span>Статус</span>${statusOf(now, st.end, r.until)}</div>`;
}

// «!» у полного отдыха (2.24.8, просьба Никиты): все правила расчёта — с формулой и примерами.
// Поменялся расчёт (homeRestMulti в calc.js) — поправить текст здесь и в «Помощи» (rest-full).
export const FULL_REST_RULES = `<div class="rules">
  <p>Полный отдых — отдых дома после поездки или после нескольких поездок подряд с отдыхом в пункте оборота между ними.</p>
  <h3>Формула</h3>
  <p class="rules-f">Полный отдых = рабочее время × 2,6 − первый отдых</p>
  <ul>
    <li><b>Рабочее время</b> — всех отмеченных поездок вместе, от явки до окончания работы, вместе со следованием пассажиром и ожиданием.</li>
    <li><b>Отдых</b> — промежуток между поездками: от окончания одной поездки до явки на следующую.</li>
    <li>Если в домах отдыха отдыхали <b>два раза и больше</b>, вычитается только <b>первый</b> отдых. Второй и следующие не вычитаются.</li>
    <li>Полный отдых отсчитывается от окончания последней поездки.</li>
    <li><b>С выходным</b> — к полному отдыху добавляются 24 часа.</li>
  </ul>
  <h3>Примеры</h3>
  <div class="rules-ex"><b>Одна поездка</b><br>Рабочее время 7 ч.<br>7 ч × 2,6 = <b>18 ч 12 мин</b>.</div>
  <div class="rules-ex"><b>Туда и обратно</b><br>Туда 6 ч, отдых в доме отдыха 6 ч, обратно 6 ч.<br>(6 + 6) × 2,6 = 31 ч 12 мин, минус отдых 6 ч = <b>25 ч 12 мин</b>.<br>Закончили в 02:00 — отдых до 03:12 следующего дня, с выходным — до 03:12 через день.</div>
  <div class="rules-ex"><b>Два дома отдыха</b><br>Туда 6 ч, отдых 6 ч, дальше 5 ч, отдых 7 ч, домой 6 ч.<br>(6 + 5 + 6) × 2,6 = 44 ч 12 мин, минус первый отдых 6 ч = <b>38 ч 12 мин</b>. Второй отдых (7 ч) не вычитается.</div>
  <h3>Какие поездки считаются</h3>
  <p>CABINA сама предлагает всю поездку: предыдущие поездки с отдыхом в пункте оборота, если перерыв между ними не больше 48 часов и станции стыкуются. Отметки можно поменять руками.</p>
  <p>Если по факту отдых дали другой длины, нажмите на отдых на главном экране и поправьте окончание. Расчёт справочный — итог по графику депо.</p>
</div>`;
export function openFullRestInfo() {
  openLayer(sheet({ title: 'Расчёт полного отдыха', tall: true, body: FULL_REST_RULES, foot: '<button class="btn btn-primary" data-close>Понятно</button>' }));
}

// Заработок на руки за поездку (черновик формы): с отдыхом сверх нормы после неё
function draftPay(d, st) {
  const cfg = myPay();
  if (!hasRate(cfg)) return null;
  const pool = [...S.trips.filter((t) => t.id !== d.id), d];
  const or = overRestIntervals(pool, (t) => (t === d ? st : statsOf(t))).filter((x) => x.trip === d).reduce((s, x) => s + (x.e - x.s) / 60000, 0);
  return tripPay(d, st, cfg, { overRestMin: or });
}

// Вид движения. Резерв (одиночно следующий локомотив) в квитке оплачивается отдельной строкой по тарифу.
export const TRIP_KINDS = {
  freight: { label: 'Грузовой', hint: 'Грузовое движение' },
  passenger: { label: 'Пассажирский', hint: 'Пассажирское движение' },
  reserve: { label: 'Резерв', hint: 'Работа на одиночно следующем локомотиве' },
  shunt: { label: 'Манёвры', hint: 'Маневровая работа' },
};
export const kindOf = (t) => (TRIP_KINDS[t?.kind] ? t.kind : 'freight');
// Выбор в форме (2.51, просьба Никиты): у грузового, пассажирского и манёвров — ещё «в одно лицо» (машинист без помощника, поле solo: true)
export const KIND_CHOICES = {
  freight: { kind: 'freight', label: 'Грузовой' },
  'freight-solo': { kind: 'freight', solo: true, label: 'Грузовой (в одно лицо)' },
  passenger: { kind: 'passenger', label: 'Пассажирский' },
  'passenger-solo': { kind: 'passenger', solo: true, label: 'Пассажирский (в одно лицо)' },
  reserve: { kind: 'reserve', label: 'Резерв', hint: 'одиночно следующий локомотив' },
  shunt: { kind: 'shunt', label: 'Манёвры' },
  'shunt-solo': { kind: 'shunt', solo: true, label: 'Манёвры (в одно лицо)' },
};
export const choiceOf = (t) => kindOf(t) + (isSolo({ kind: kindOf(t), solo: t?.solo }) ? '-solo' : '');
export const kindLabel = (t) => KIND_CHOICES[choiceOf(t)].label;
// показываем всем: должность в профиле часто не заполнена, а выбор в поездке ни к чему не обязывает
const kindChoices = () => Object.entries(KIND_CHOICES);
// вид движения по умолчанию — самый частый в последних 20 поездках (при равенстве — из более поздней)
export function usualKind(trips = S.trips) {
  const last = [...trips].sort((a, b) => String(b.start).localeCompare(String(a.start))).slice(0, 20);
  const n = {};
  for (const t of last) n[choiceOf(t)] = (n[choiceOf(t)] || 0) + 1;
  let best = 'freight';
  for (const t of [...last].reverse()) if ((n[choiceOf(t)] || 0) >= (n[best] || 0)) best = choiceOf(t);
  return last.length ? best : 'freight';
}
// вес, оси и условная длина — для грузового (и если уже были введены)

// выбор формы → поля записи: { kind, solo? }
const choiceFields = (c) => { const v = KIND_CHOICES[c] || KIND_CHOICES.freight; return v.solo ? { kind: v.kind, solo: true } : { kind: v.kind, solo: undefined }; };
const posInt = (v, max) => { const n = Math.round(Number(String(v ?? '').replace(',', '.').replace(/\s/g, ''))); return Number.isFinite(n) && n > 0 && n <= max ? n : null; };

export function openTripForm(tripId) {
  const existing = tripId ? S.trips.find((t) => t.id === tripId) : null;
  const now = nowLocal();
  const today = fmtLocal(now).slice(0, 10);
  const base = existing ? JSON.parse(JSON.stringify({ ...existing, _stats: undefined, _statsAt: undefined })) : {
    id: uid(), routeId: null, routeLabel: '', start: '', end: '', passenger: [], waiting: [], locoType: '', locoNumber: '',
    restType: null, homeRest: null, homeChoice: null, ...choiceFields(usualKind()), createdAt: Date.now(),
  };
  const wasLive = existing ? isLive(existing) : false;
  const linkedNote = existing ? S.notes.find((n) => n.tripId === existing.id) : null;
  // 2.47 (разбор экранов, решение Никиты): новая поездка после отдыха в пункте оборота — сразу «обратно»
  // 2.48.1: и у поездки «в пути» / «ждёт явки» без участка; у законченной без участка — только карточка, без выбора
  const noRoute = existing && !legEnds(existing);
  let back = !existing ? backSuggestion(now) : noRoute ? backSuggestion(parseLocal(existing.start), { strict: true, excludeId: existing.id }) : null;
  let backAuto = !existing || (noRoute && isLive(existing)); // можно ли подставить «обратно» самим
  const F = {
    routeId: base.routeId && S.routes.some((r) => r.id === base.routeId) ? base.routeId : null,
    backOn: false, // выбран ли участок из подсказки «обратно»
    // 2.49.1 (Никита: «пусть участок сам подставляется туда, где он выбирается, и рядом маленькая кнопка подтверждения»):
    // 'auto' — обратный участок уже в поле и сохранится (✓ — «да, верно», убирает пометку); 'offer' — у законченной поездки
    // без участка: только показан в поле, войдёт в поездку по ✓; null — подсказки нет или человек ответил
    backSug: null,
    meterOpen: !!base.meters?.sections?.some((row) => Object.values(row || {}).some(Boolean)),
    routeLabel: base.routeLabel || '',
    stFrom: base.stFrom || '', stTo: base.stTo || '', // часть участка (2.25)
    sd: base.start ? base.start.slice(0, 10) : today,
    st: base.start ? base.start.slice(11, 16) : '',
    ed: base.end ? base.end.slice(0, 10) : (base.start ? base.start.slice(0, 10) : today),
    et: base.end ? base.end.slice(11, 16) : '',
    endTouched: !!existing && !wasLive,
    locoType: base.locoType || '', locoNumber: base.locoNumber || '', meters: base.meters,
    kind: choiceOf(base), kindOpen: false,
    weight: base.weight ? String(base.weight) : '', axles: base.axles ? String(base.axles) : '', length: base.length ? String(base.length) : '',
    routeNo: base.routeNo || '', routeNoOpen: !!base.routeNo,
    mates: existing ? matesOf(base) : lastMates(S.trips), // напарник (2.32) — только в этом телефоне; в новой — как в прошлой поездке
    matesAuto: !existing && lastMates(S.trips).length > 0,
    // смена локомотива (2.19.7): следующие локомотивы — карточками под первым
    legs: (Array.isArray(base.legs) ? base.legs : []).slice(0, LEGS_MAX).map((l) => ({
      id: l.id || uid(), sd: String(l.start || '').slice(0, 10), st: String(l.start || '').slice(11, 16),
      routeId: l.routeId && S.routes.some((r) => r.id === l.routeId) ? l.routeId : null, routeLabel: l.routeLabel || '',
      stFrom: l.stFrom || '', stTo: l.stTo || '',
      locoType: l.locoType || '', locoNumber: l.locoNumber || '', meters: l.meters,
      weight: l.weight ? String(l.weight) : '', axles: l.axles ? String(l.axles) : '', length: l.length ? String(l.length) : '', kind: choiceOf({ kind: l.kind ?? base.kind, solo: l.kind == null ? base.solo : l.solo }),
    })),
    passenger: (base.passenger || []).map((p) => ({
      id: p.id || uid(), sd: p.start.slice(0, 10), st: p.start.slice(11, 16), ed: (p.end || p.start).slice(0, 10), et: (p.end || '').slice(11, 16), train: trainNo(p.train),
      // участок следования пассажиром (2.51, просьба Никиты) — только для себя: на часы и деньги не влияет
      routeId: p.routeId && S.routes.some((r) => r.id === p.routeId) ? p.routeId : null, routeLabel: typeof p.routeLabel === 'string' ? p.routeLabel.slice(0, 120) : '', stFrom: p.stFrom || '', stTo: p.stTo || '',
    })),
    waiting: (base.waiting || []).map((p) => ({ id: p.id || uid(), sd: p.start.slice(0, 10), st: p.start.slice(11, 16), ed: p.end.slice(0, 10), et: p.end.slice(11, 16) })),
    note: linkedNote?.text || '',
    noteOpen: !!linkedNote?.text,
    noteShared: linkedNote?.shared === true,
    // вид отдыха выбирается только после окончания поездки: у новой и у поездки «в пути» он не выбран
    restType: wasLive || !base.end ? null : base.restType || null,
    homeSel: base.homeRest?.ids ? [...base.homeRest.ids] : [],
    homeOpen: !!base.homeRest?.ids,
    homeChoice: base.homeChoice || null,
    whole: null, // 2.51.1: id следования, если вся поездка — пассажиром (явка и конец работы берутся из него)
  };
  // 2.53.7: участок на том же локомотиве, что прошлый, — «Локомотив тот же» (без своих полей); показания энергии — только у своего
  F.legs.forEach((l, i) => {
    const p = i ? F.legs[i - 1] : F;
    l.same = !l.meters && l.locoType.trim().toUpperCase() === p.locoType.trim().toUpperCase() && normNum(l.locoNumber) === normNum(p.locoNumber);
  });
  // у сохранённой поездки «вся пассажиром» узнаём по времени: следование (с ожиданием) от явки до конца работы
  if (base.start && base.end) {
    const i = (base.passenger || []).findIndex((p, j) => p.end === base.end && ((base.waiting || [])[j]?.start || p.start) === base.start);
    if (i >= 0) F.whole = F.passenger[i].id;
  }

  const draft = () => {
    const homeRest = F.restType === 'home' && F.homeSel.length >= 1 ? { ids: [...F.homeSel] } : null;
    let homeChoice = F.restType === 'home' ? F.homeChoice : null;
    if ((homeChoice === 'full' || homeChoice === 'fullOff') && !homeRest) homeChoice = null;
    // длительность выходного запоминается в поездке: если потом поменять её в настройках, прошлые выходные не сдвинутся
    const dayOff = homeChoice === 'dayOff' ? (base.homeChoice === 'dayOff' && base.dayOffMin ? base.dayOffMin : dayOffMin()) : undefined;
    const end = F.ed && F.et ? `${F.ed}T${F.et}` : '';
    const at = (d, t) => (d && t ? `${d}T${t}` : '');
    const d = {
      ...base,
      dayOffMin: dayOff,
      ...secFields(F),
      start: at(F.sd, F.st),
      end,
      // пассажиром без окончания: пока поездка «в пути», едут сейчас; у законченной поездки — до её окончания
      passenger: F.passenger.map((p) => {
        const start = at(p.sd, p.st);
        const pe = at(p.ed, p.et) || (start && end && start < end ? end : '');
        const x = { id: p.id, start, end: pe };
        if (trainNo(p.train)) x.train = trainNo(p.train); // номер поезда, которым ехали пассажиром (2.21.2)
        const sec = secFields(p); // участок следования (2.51)
        if (sec.routeId || sec.routeLabel) { x.routeId = sec.routeId; x.routeLabel = sec.routeLabel; if (sec.stFrom) { x.stFrom = sec.stFrom; x.stTo = sec.stTo; } }
        return x;
      }),
      legs: F.legs.map((l, i) => ({
        id: l.id, start: at(l.st ? legDate(i, l.st) : l.sd, l.st), ...choiceFields(l.kind),
        ...secFields(l),
        locoType: locoOfLeg(i).locoType.trim(), locoNumber: normNum(locoOfLeg(i).locoNumber), ...(l.meters && !l.same ? { meters: l.meters } : {}),
        weight: posInt(l.weight, 20000), axles: posInt(l.axles, 2000), length: posInt(l.length, 1000),
      })),
      waiting: F.waiting.map((p) => ({ id: p.id, start: p.sd && p.st ? `${p.sd}T${p.st}` : '', end: p.ed && p.et ? `${p.ed}T${p.et}` : '' })),
      ...choiceFields(F.kind),
      weight: posInt(F.weight, 20000), axles: posInt(F.axles, 2000), length: posInt(F.length, 1000),
      routeNo: F.routeNo.trim().slice(0, 20),
      mates: F.mates.map((m) => ({ id: m.id, name: m.name })),
      locoType: F.locoType.trim(), locoNumber: normNum(F.locoNumber), ...(F.meters ? { meters: F.meters } : {}),
      restType: F.restType, homeRest, homeChoice,
    };
    if (!d.solo) delete d.solo;
    for (const l of d.legs) if (!l.solo) delete l.solo;
    if (!d.legs.length) delete d.legs;
    if (!d.mates.length) delete d.mates;
    if (!d.stFrom) { delete d.stFrom; delete d.stTo; }
    for (const l of d.legs || []) if (!l.stFrom) { delete l.stFrom; delete l.stTo; }
    // своё окончание полного отдыха (2.21.2) живёт, пока выбор отдыха и поездки для расчёта те же
    if (homeChoice !== base.homeChoice || !['full', 'fullOff'].includes(homeChoice) || JSON.stringify(homeRest?.ids || []) !== JSON.stringify(base.homeRest?.ids || [])) delete d.restEndMin;
    return d;
  };
  // Ошибка черновика: обычная проверка + поездка «в пути» может быть только одна
  const draftError = (d) => {
    const err = validateTrip(d, { live: true, now: nowLocal() });
    if (err) return err;
    if (!d.end) {
      const other = S.trips.find((t) => t.id !== d.id && isLive(t));
      if (other) return `Уже есть поездка «в пути» (${tripLabelShort(other).split(' · ')[0]}). Сначала завершите её или укажите окончание этой поездки.`;
    }
    // поездки не идут одновременно (2.21.5)
    const clash = tripOverlap(d, S.trips, nowLocal());
    if (clash) return `Поездка налезает на другую: ${tripLabelShort(clash)}. Две поездки не могут идти одновременно — проверьте дату и время.`;
    return null;
  };
  // Мягкие проверки (2.21.5): сохранить можно, но сначала спросим. Время не меняли — не спрашиваем снова.
  const draftWarnings = (d) => {
    if (existing && timesKey(existing) === timesKey(d)) return [];
    const out = [];
    for (const a of tripAbsences(d, S.absences.filter((x) => ABS_CLASH[x.type]), nowLocal()).slice(0, 2)) {
      out.push(`Поездка попадает на ${ABS_CLASH[a.type]} (${dateRange(a.start, a.end)}).`);
    }
    const len = tripLength(d);
    if (len > LONG_TRIP_MIN) out.push(`Поездка длиной ${fmtDur(len, { short: true })} — точно так?`);
    return out;
  };

  const types = knownTypes();
  const title = existing ? (wasLive ? (isPending(existing) ? 'Ждёт явки' : 'Поездка в пути') : `Поездка ${dayMonth(parseLocal(existing.start))}`) : 'Новая поездка';

  // 2.51 (Никита: «много мелкого текста, глаза разбегаются»): поля — тремя блоками (время, участок, локомотив и поезд),
  // без пояснений «для чего» у каждого поля; объяснение остаётся только там, где без него ошибаются (конец работы, «обратно»)
  const body = `
    ${existing ? '<div class="summary-top" id="tf-summary"></div>' : `<button class="tf-import" type="button" data-act="tf-receive">${small(I.qr, 20)}<span class="grow">Получить от напарника</span><span class="tf-import-sub">QR или ссылка</span></button>`}
    <div class="field" id="tf-mates-field"><div id="tf-mates"></div></div>
    <section class="tf-sec" aria-label="Время">
      <div class="field">
        <label for="tf-sd">Явка</label>
        <div class="dt"><input type="date" id="tf-sd" class="input" aria-label="Дата явки"><input type="time" id="tf-st" class="input" aria-label="Время явки"></div>
      </div>
      <div class="field">
        <label for="tf-ed">Конец работы</label>
        <div class="dt"><input type="date" id="tf-ed" class="input" aria-label="Дата окончания работы"><input type="time" id="tf-et" class="input" aria-label="Время окончания работы"></div>
        <div class="hint" id="tf-end-hint"></div>
      </div>
    </section>
    <section class="tf-sec" aria-label="Участок и вид движения">
      <div class="field">
        <div class="label-row"><div class="label" id="tf-route-cap">Участок</div><span class="why" id="tf-route-why"></span></div>
        <div class="tf-route-line" id="tf-route-line"><button class="pick" type="button" data-act="pick-route" id="tf-route">${I.route}<span class="grow" id="tf-route-label"></span>${I.right}</button><span id="tf-back-box"></span></div>
      </div>
      <div class="field">
        <div class="label">Вид движения</div>
        <button class="pick" type="button" data-act="pick-kind" id="tf-kind" aria-expanded="false">${I.train}<span class="grow" id="tf-kind-label"></span>${I.right}</button>
        <div class="kind-list" id="tf-kind-list" hidden>${kindChoices(F.kind).map(([k, v]) => `<button type="button" class="choice" data-kchoice="${k}"><span>${v.label}${v.hint ? `<small>${v.hint}</small>` : ''}</span></button>`).join('')}</div>
        <div id="tf-solo-ask"></div>
      </div>
    </section>
    <section class="tf-sec" aria-label="Локомотив и поезд">
      <div class="field">
        <div class="label" id="tf-loco-cap">Локомотив</div>
        <div class="two loco-row">
          <div><label for="tf-lt" id="tf-lt-cap" class="sr-only">Тип локомотива</label>
          <input id="tf-lt" class="input" placeholder="Тип" autocomplete="off" autocapitalize="characters" maxlength="30"></div>
          <div><label for="tf-ln" id="tf-ln-cap" class="sr-only">Номер локомотива</label>
          <input id="tf-ln" class="input" inputmode="numeric" placeholder="Номер" autocomplete="off" maxlength="12"></div>
        </div>
        <div class="quick type-quick" id="tf-type-quick" hidden></div>
        <div id="tf-loco-notes"></div>
        <div id="tf-note-box" hidden>
          <button type="button" class="add-btn" data-act="add-note" id="tf-add-note">${I.note} Заметка о локомотиве</button>
          <div id="tf-note-field" hidden>
            <label for="tf-note" class="mini-label">Заметка о локомотиве</label>
            <textarea id="tf-note" class="input" placeholder="Например: не работает обогрев" maxlength="1000"></textarea>
            <div class="hint">Увидите её, когда снова попадёте на этот локомотив.</div>
            ${shareSwitchHtml('tf-note-share', F.noteShared, linkedNote?.id)}
          </div>
        </div>
      </div>
      <div class="field" id="tf-train-field">
        <div class="label" id="tf-train-cap">Поезд</div>
        <div id="tf-train"></div>
      </div>
      <div class="list" id="tf-legs"></div>
      <button type="button" class="add-btn leg-add" data-act="add-leg" id="tf-add-leg">${I.route} Добавить участок</button>
    </section>
    <div class="field tf-more-field">
      <div class="list" id="tf-pass"></div>
      <div id="tf-routeno-field" hidden>
        <label for="tf-rn" class="mini-label">Номер маршрута</label>
        <input id="tf-rn" class="input" inputmode="numeric" placeholder="номер маршрутного листа" autocomplete="off" maxlength="20">
      </div>
      <div data-meter-box id="tf-meter-box"></div>
      <div class="label">Ещё</div>
      <div class="tf-more" id="tf-more">
        <button type="button" class="qchip more-chip" data-act="add-pass">${small(I.passenger, 16)} Следование пассажиром</button>
        <button type="button" class="qchip more-chip" data-act="add-routeno" id="tf-add-routeno">${small(I.file, 16)} № маршрута</button>
        <button type="button" class="qchip more-chip" data-act="tf-meter" id="tf-add-meter">${small(I.bolt, 16)} Энергия, топливо</button>
        <button type="button" class="qchip more-chip" data-photo-add>${small(I.camera, 16)} Фото</button>
      </div>
      <div class="trip-photos tf-photos"><input type="file" data-photo-files accept="image/*" multiple hidden>
        <div class="trip-photo-strip" aria-label="Фотографии поездки"></div>
        <div class="hint">Фото — только на этом устройстве: не входят в передачу коллеге и резервную копию.</div></div>
    </div>
    <div class="field"><div id="tf-calc"></div></div>
    <div class="field rest-field" id="tf-rest-field" hidden>
      <div class="label" id="tf-rest-cap">Вид отдыха после поездки<span class="req" id="tf-rest-req" hidden> · обязательно</span></div>
      <div class="seg accent" id="tf-rest">
        <button type="button" data-rest="turnaround">${I.bed2}<span>Отдых в пункте оборота</span></button>
        <button type="button" data-rest="home">${I.home2}<span>Домашний отдых</span></button>
      </div>
      <div class="hint" id="tf-rest-hint" hidden>Отдых можно выбрать, когда укажете конец работы.</div>
      <div class="hint" id="tf-rest-why" hidden></div>
      <div id="tf-rest-calc"></div>
      <div class="list" id="tf-home"></div>
    </div>
    <div data-error></div>`;

  const el = openLayer(sheet({
    title, body, tall: true,
    headRight: existing ? `<button class="icon-btn danger" data-act="del-trip" aria-label="Удалить поездку">${I.trash}</button>` : '',
    foot: `<button class="btn btn-primary" data-act="save-trip">${I.check} Сохранить</button>`,
  }), { onClose: () => photos.dispose() });
  const photos = bindTripPhotos(el, base.id);

  // начальные значения
  $(el, '#tf-sd').value = F.sd; $(el, '#tf-st').value = F.st;
  $(el, '#tf-ed').value = F.ed; $(el, '#tf-et').value = F.et;
  $(el, '#tf-lt').value = F.locoType; $(el, '#tf-ln').value = F.locoNumber;
  $(el, '#tf-note').value = F.note;
  $(el, '#tf-rn').value = F.routeNo;

  const backText = () => `${back.from} → ${back.to}`;
  function renderRoute() {
    // 2.25 (Никита): участок выбирается только в окне — без «последних» под полем
    if (back) {
      const e = legEnds(F);
      F.backOn = !!e && sameSt(e.from, back.from) && sameSt(e.to, back.to);
      if (F.backSug === 'auto' && !F.backOn) F.backSug = null; // участок поменяли — подсказка не нужна
    } else { F.backOn = false; F.backSug = null; }
    const sug = F.backSug;
    $(el, '#tf-route-label').innerHTML = sug === 'offer'
      ? `<span class="ph">Обратно: ${esc(backText())}?</span>`
      : pickLabelHtml(F);
    $(el, '#tf-route').classList.toggle('is-sug', !!sug);
    $(el, '#tf-route-line').classList.toggle('has-ok', !!sug);
    const w = $(el, '#tf-route-why');
    w.textContent = sug === 'auto' ? 'подставили обратный — верно?' : sug ? 'обратный — нажмите ✓, если так' : '';
    w.classList.toggle('sug', !!sug);
    renderLegsParts(); // подсказки маршрута второго локомотива зависят от первого
  }
  // маленькая кнопка ✓ рядом с полем «Участок»: «да, этот участок»
  function renderBack() {
    setHTML($(el, '#tf-back-box'), back && F.backSug ? `<button type="button" class="route-ok" data-act="tf-back" id="tf-back-ok" aria-label="Да, участок ${esc(backText())}">${small(I.check, 22)}</button>` : '');
  }
  // своего участка в эту сторону нет — создаём, как «Обратно» у смены локомотива (только по ✓ или при сохранении)
  async function backSection() {
    if (back.sec) return back.sec;
    const r = { id: uid(), from: back.from, to: back.to, distanceKm: null, createdAt: Date.now() };
    await saveRoute(r);
    back.sec = { routeId: r.id };
    return back.sec;
  }
  function applyBack(kind) {
    if (!back) { F.backSug = null; return; }
    if (kind === 'auto') {
      if (back.sec) setSec(F, back.sec);
      else { setSec(F, null); F.routeLabel = backText(); } // участок создадим по ✓ или при сохранении — заранее ничего не пишем
    }
    F.backSug = kind;
  }
  // вписали явку — «обратно» считаем от неё (поездки задним числом): участок, подставленный подсказкой, меняется вместе с ней,
  // выбранный руками — нет
  function backFromStart() {
    if (!F.sd || !F.st || (existing && !noRoute)) return;
    const was = back;
    const next = backSuggestion(parseLocal(`${F.sd}T${F.st}`), { strict: true, excludeId: base.id });
    if (was && next && was.tripId === next.tripId) return;
    const routeEmpty = !F.routeId && !F.routeLabel;
    if (!F.backOn && !routeEmpty) { back = next; F.backSug = null; renderRoute(); renderBack(); return; }
    if (F.backOn) setSec(F, null);
    back = next;
    applyBack(backAuto ? 'auto' : 'offer');
    renderRoute(); renderBack();
  }
  function renderEndHint() {
    const h = $(el, '#tf-end-hint');
    const future = F.sd && F.st && parseLocal(`${F.sd}T${F.st}`) > nowLocal();
    if (!F.et) h.textContent = F.st && (!existing || wasLive) ? (future ? 'Явка ещё впереди? Оставьте время пустым — на главной будет «До явки».' : 'Поездка ещё идёт? Оставьте время пустым — сохранится «в пути».') : '';
    else if (F.sd && F.ed && F.ed > F.sd) h.textContent = F.ed === addDays(F.sd, 1) ? 'Окончание на следующий день' : `Окончание через ${Math.round((parseLocal(`${F.ed}T00:00`) - parseLocal(`${F.sd}T00:00`)) / DAY)} дн.`;
    else h.textContent = '';
  }
  // готовые типы (2.48.1, Никита): в одну строку — 4 самых частых; остальные — когда начали вписывать тип (по совпадению).
  // Номеров не предлагаем: номер человек вписывает сам
  function typeChips(box, value, attr) {
    const list = typesFor(types, value);
    box.hidden = !list.length;
    setHTML(box, list.map((t) => `<button type="button" class="qchip" data-${attr}="${esc(t)}" aria-pressed="${locoKey(t, '') === locoKey(value, '')}">${esc(t)}</button>`).join(''));
  }
  function renderTypeChips() { typeChips($(el, '#tf-type-quick'), F.locoType, 'type'); }
  // заметка — только когда введён номер локомотива: кнопка «+», по нажатию — поле
  function renderNoteBox() {
    const show = !!normNum(F.locoNumber) || !!F.note.trim();
    $(el, '#tf-note-box').hidden = !show;
    $(el, '#tf-add-note').hidden = F.noteOpen;
    // пояснение у заметки — только в раскрытом поле (2.51)
    $(el, '#tf-note-field').hidden = !F.noteOpen;
  }
  // напарник (2.32): кнопка «+», выбранные — компактными «таблетками» с крестиком
  function renderMates() {
    const box = $(el, '#tf-mates');
    if (!F.mates.length) { setHTML(box, `<button type="button" class="add-btn" data-act="add-mate" id="tf-add-mate">${I.users} Напарник</button>`); return; }
    setHTML(box, `<div class="mini-label" id="tf-mates-cap">${F.mates.length > 1 ? 'Напарники' : 'Напарник'}${F.matesAuto ? ' · как в прошлой поездке' : ''}</div><div class="mate-chips">${F.mates.map((m) => `<span class="mate-chip">${small(I.user, 16)}<span class="mate-name">${esc(m.name)}</span><button type="button" class="mate-x" data-act="mate-del" data-k="${esc(mateKey(m))}" aria-label="Убрать напарника: ${esc(m.name)}">${small(I.x, 14)}</button></span>`).join('')}${F.mates.length < MATES_MAX ? `<button type="button" class="qchip mate-more" data-act="add-mate" aria-label="Добавить ещё напарника">+ Ещё</button>` : ''}</div>`);
  }
  function renderRouteNo() {
    $(el, '#tf-add-routeno').hidden = F.routeNoOpen;
    $(el, '#tf-routeno-field').hidden = !F.routeNoOpen;
  }
  // Вес, оси и условная длина первого поезда.
  function renderTrain() {
    const box = $(el, '#tf-train');
    $(el, '#tf-train-cap').textContent = F.legs.length ? 'Поезд на участке 1' : 'Поезд';
    // 2.53.7: у резерва (одиночно следующий локомотив) поезда нет — вес и длину не спрашиваем, если их ещё не вписали
    $(el, '#tf-train-field').hidden = baseKind(F.kind) === 'reserve' && !F.weight && !F.axles && !F.length;
    // 2.47: подписи вместо чисел-образцов — серые «6000 · 280 · 71» выглядели как уже вписанные
    const f = (k, label, ph, max) => `<div><label for="tf-${k}" class="mini-label">${label}</label><input class="input" id="tf-${k}" data-tf="${k}" inputmode="numeric" maxlength="${max}" autocomplete="off" placeholder="${ph}" value="${esc(F[k])}"></div>`;
    if (!box.querySelector('#tf-weight')) setHTML(box, `<div class="train-row">${f('weight', 'Вес, т', '', 6)}${f('axles', 'Осей', '', 4)}${f('length', 'Длина', '', 4)}</div><div class="hint train-hint">Вес — брутто, длина — в условных вагонах</div>`);
  }
  // ---- участки по порядку (2.53.7, вариант «Как ехали» — выбор Никиты 09.12.2026; до этого «Смена локомотива», 2.19.7) ----
  // Поездка — участок 1 (поля самой поездки), F.legs — участки 2, 3…: у каждого участок, вид движения и время, когда поехали.
  // Локомотив по умолчанию тот же (l.same): тип и номер берутся у прошлого участка при сохранении; «Сменили» — свои поля.
  const prevLeg = (i) => (i ? F.legs[i - 1] : F);
  const prevEnds = (i) => legEnds(prevLeg(i));
  // локомотив участка с учётом «тот же»
  const locoOfLeg = (i) => (i < 0 ? F : F.legs[i].same ? locoOfLeg(i - 1) : F.legs[i]);
  const locoText = (x) => [x.locoType.trim(), normNum(x.locoNumber) ? `№${normNum(x.locoNumber)}` : ''].filter(Boolean).join(' ');
  const baseKind = (c) => (KIND_CHOICES[c] || KIND_CHOICES.freight).kind;
  // «Время отправления» — только время; дата — первая, при которой участок не раньше прошлого (ночью — следующий день)
  const prevStartOf = (i) => { const p = prevLeg(i); return p.sd && p.st ? `${p.sd}T${p.st}` : ''; };
  function legDate(i, st) {
    const ps = prevStartOf(i);
    if (!ps) return F.legs[i].sd || F.sd || today;
    const d = ps.slice(0, 10);
    if (!st || `${d}T${st}` >= ps) return d;
    return fmtLocal(parseLocal(`${d}T00:00`) + DAY).slice(0, 10);
  }
  // время прошлого участка поменяли — даты следующих пересчитываются
  function legDates() { F.legs.forEach((l, i) => { if (l.st) l.sd = legDate(i, l.st); }); }
  // 2.25: под полем участка — «Обратно: Б → А» (тот же участок в обратную сторону), если он ещё не выбран
  function legQuick(i) {
    const prev = prevEnds(i);
    const l = F.legs[i];
    if (!prev || sameSt(prev.from, prev.to)) return [];
    const cur = legEnds(l);
    if (cur && sameSt(cur.from, prev.to)) return [];
    return [{ rev: true, label: `Обратно: ${prev.to} → ${prev.from}` }];
  }
  // обратный участок без создания нового: тот же участок или свой участок с этими станциями
  function reverseOf(i) {
    const p = prevEnds(i); const pl = prevLeg(i);
    if (!p || sameSt(p.from, p.to)) return null;
    return pl.routeId && S.routes.some((x) => x.id === pl.routeId) ? { routeId: pl.routeId, stFrom: p.to, stTo: p.from } : sectionFor(p.to, p.from);
  }
  const trainField = (k, label, ph, max, i, v) => `<div><label for="tf-${k}-${i}" class="mini-label">${label}</label><input class="input" id="tf-${k}-${i}" data-lf="${k}" inputmode="numeric" maxlength="${max}" autocomplete="off" placeholder="${ph}" value="${esc(v)}"></div>`;
  const legHtml = (l, i) => `
    <div class="interval leg" data-lid="${esc(l.id)}">
      <div class="interval-head"><span><b class="leg-n" aria-hidden="true">${i + 2}</b> Участок ${i + 2}</span>
        <button type="button" class="icon-btn danger" data-act="del-leg" aria-label="Убрать участок ${i + 2}">${I.trash}</button></div>
      <button class="pick" type="button" data-act="leg-route" aria-label="Участок ${i + 2}">${I.route}<span class="grow" data-leg-route></span>${I.right}</button>
      <div class="quick" data-leg-quick></div>
      <button class="pick" type="button" data-act="leg-kind" aria-expanded="false" aria-label="Вид движения на участке ${i + 2}">${I.train}<span class="grow" data-leg-kind-label></span>${I.right}</button>
      <div class="kind-list" data-leg-kinds hidden></div>
      <div class="leg-when"><label class="mini-label" for="tf-lst-${i}" data-leg-when>Время отправления</label>
        <input type="time" class="input" id="tf-lst-${i}" data-lf="st" value="${esc(l.st)}"></div>
      <div data-leg-loco></div>
      <div data-leg-train></div>
    </div>`;
  const legCard = (i) => el.querySelectorAll('#tf-legs .leg')[i];
  function renderLegParts(i) {
    const card = legCard(i); const l = F.legs[i];
    if (!card || !l) return;
    card.querySelector('[data-leg-route]').innerHTML = pickLabelHtml(l);
    const q = legQuick(i);
    const qb = card.querySelector('[data-leg-quick]');
    setHTML(qb, q.map((x) => `<button type="button" class="qchip" data-lrev="1">${esc(x.label)}</button>`).join(''));
    qb.hidden = !q.length;
    // вид движения — выпадающим списком, как у участка 1 (просьба Никиты 09.12.2026)
    const bk = baseKind(l.kind);
    card.querySelector('[data-leg-kind-label]').textContent = KIND_CHOICES[l.kind]?.label || KIND_CHOICES.freight.label;
    card.querySelector('[data-act=leg-kind]').setAttribute('aria-expanded', String(!!l.kindOpen));
    const kl = card.querySelector('[data-leg-kinds]');
    kl.hidden = !l.kindOpen;
    setHTML(kl, l.kindOpen ? kindChoices().map(([k, v]) => `<button type="button" class="choice" data-lkchoice="${k}" aria-pressed="${k === l.kind}"><span>${v.label}${v.hint ? `<small>${v.hint}</small>` : ''}</span></button>`).join('') : '');
    const day = l.sd && F.sd && l.st && l.sd !== F.sd ? ` · ${dayMonth(parseLocal(`${l.sd}T${l.st}`))}` : '';
    card.querySelector('[data-leg-when]').textContent = `Время отправления${day}`;
    // локомотив: тот же — одной строкой; сменили — тип и номер
    const lb = card.querySelector('[data-leg-loco]');
    const prevLoco = locoText(locoOfLeg(i - 1));
    if (l.same) {
      setHTML(lb, `<div class="leg-same"><span class="grow">Локомотив тот же${prevLoco ? ` · <b>${esc(prevLoco)}</b>` : ''}</span><button type="button" class="qchip" data-act="leg-own">Сменили</button></div>`);
    } else {
      if (!lb.querySelector('[data-lf=locoType]')) {
        setHTML(lb, `<div class="two leg-loco">
          <div><label class="mini-label" for="tf-lt-${i}">Тип локомотива</label>
          <input id="tf-lt-${i}" class="input" data-lf="locoType" placeholder="тип" autocomplete="off" autocapitalize="characters" maxlength="30" value="${esc(l.locoType)}"></div>
          <div><label class="mini-label" for="tf-ln-${i}">Номер</label>
          <input id="tf-ln-${i}" class="input" data-lf="locoNumber" inputmode="numeric" placeholder="номер" autocomplete="off" maxlength="12" value="${esc(l.locoNumber)}"></div>
        </div>
        <div class="quick type-quick" data-leg-types hidden></div>
        <div data-leg-notes></div>
        <div data-meter-box></div>
        <button type="button" class="leg-back-same" data-act="leg-same" data-leg-same-btn></button>`);
      }
      typeChips(lb.querySelector('[data-leg-types]'), l.locoType, 'ltype');
      renderMeters(lb.querySelector('[data-meter-box]'), l);
      const notes = l.locoType.trim() && normNum(l.locoNumber) ? notesFor(l.locoType, l.locoNumber).filter((n) => n.tripId !== base.id) : [];
      setHTML(lb.querySelector('[data-leg-notes]'), l.locoType.trim() && normNum(l.locoNumber) ? locoNotesButton(l.locoType, l.locoNumber, notes.length, 'leg-notes') : '');
      const sb = lb.querySelector('[data-leg-same-btn]');
      sb.hidden = !prevLoco;
      sb.textContent = prevLoco ? `Нет, тот же · ${prevLoco}` : '';
    }
    // вес, оси и длина — у резерва не спрашиваем (если уже вписаны — остаются видны)
    const tb = card.querySelector('[data-leg-train]');
    const showTrain = bk !== 'reserve' || l.weight || l.axles || l.length;
    if (!showTrain) setHTML(tb, '');
    else if (!tb.querySelector('[data-lf=weight]')) setHTML(tb, `<div class="mini-label">Поезд на участке ${i + 2}</div><div class="train-row">${trainField('weight', 'Вес, т', '', 6, i, l.weight)}${trainField('axles', 'Осей', '', 4, i, l.axles)}${trainField('length', 'Длина', '', 4, i, l.length)}</div><div class="hint train-hint">Вес — брутто, длина — в условных вагонах</div>`);
  }
  function renderLegsParts() { F.legs.forEach((_, i) => renderLegParts(i)); }
  // с участками подписи первого уточняются: «Участок 1», «Поезд на участке 1»; локомотив — «на участке 1», только если меняли
  function renderLegLabels() {
    const many = F.legs.length > 0;
    const changed = F.legs.some((l) => !l.same);
    setHTML($(el, '#tf-route-cap'), many ? '<b class="leg-n" aria-hidden="true">1</b> Участок 1' : 'Участок');
    $(el, '#tf-loco-cap').textContent = changed ? 'Локомотив на участке 1' : 'Локомотив';
    $(el, '#tf-lt-cap').textContent = changed ? 'Тип локомотива на участке 1' : 'Тип локомотива';
    $(el, '#tf-ln-cap').textContent = changed ? 'Номер локомотива на участке 1' : 'Номер локомотива';
  }
  function renderLegs() {
    $(el, '#tf-legs').innerHTML = F.legs.map(legHtml).join('');
    renderLegsParts();
    $(el, '#tf-add-leg').hidden = F.legs.length >= LEGS_MAX;
    renderLegLabels();
    renderTrain();
  }
  function onLegField(t) {
    const i = F.legs.findIndex((l) => l.id === t.closest('[data-lid]')?.dataset.lid);
    const l = F.legs[i];
    const key = t.dataset.lf;
    if (!l || l[key] === t.value) return;
    l[key] = t.value;
    if (key === 'locoType' || key === 'locoNumber') { renderLegsParts(); return; }
    if (key === 'st') { legDates(); renderLegsParts(); $(el, '[data-error]').innerHTML = ''; refreshAll(); }
  }
  async function onLegClick(b, card) {
    const i = F.legs.findIndex((l) => l.id === card.dataset.lid);
    const l = F.legs[i];
    if (!l) return;
    const changed = () => { renderLegsParts(); refreshAll(); };
    if (b.dataset.lrev) {
      // обратно (2.25): тот же участок в обратную сторону; без участка — свой участок с этими станциями или новый
      const p = prevEnds(i);
      if (!p) return;
      let f = reverseOf(i);
      if (!f) {
        const r = { id: uid(), from: p.to, to: p.from, distanceKm: null, createdAt: Date.now() };
        await saveRoute(r);
        f = { routeId: r.id };
      }
      setSec(l, f); changed(); return;
    }
    if (b.dataset.act === 'leg-kind') { l.kindOpen = !l.kindOpen; renderLegParts(i); return; }
    if (b.dataset.lkchoice) {
      l.kind = KIND_CHOICES[b.dataset.lkchoice] ? b.dataset.lkchoice : 'freight';
      l.kindOpen = false;
      renderLegParts(i); $(el, '[data-error]').innerHTML = ''; refreshAll(); renderSoloAsk(); return;
    }
    if (b.dataset.ltype) { l.locoType = b.dataset.ltype; card.querySelector('[data-lf=locoType]').value = l.locoType; renderLegsParts(); return; }
    const act = b.dataset.act;
    if (act === 'del-leg') { F.legs.splice(i, 1); legDates(); renderLegs(); refreshAll(); }
    else if (act === 'leg-own') {
      // сменили локомотив: поля пустые, свой тип и номер
      l.same = false; l.locoType = ''; l.locoNumber = ''; renderLegParts(i); renderLegLabels();
      card.querySelector('[data-lf=locoType]')?.focus();
    } else if (act === 'leg-same') {
      l.same = true; l.locoType = ''; l.locoNumber = ''; l.meters = undefined; l.meterOpen = false;
      setHTML(card.querySelector('[data-leg-loco]'), ''); renderLegsParts(); renderLegLabels();
    } else if (act === 'leg-route') {
      const res = await pickRoute(l);
      if (res !== undefined) { setSec(l, res); changed(); }
    } else if (act === 'leg-notes') openLocoNotesSheet(l.locoType, l.locoNumber, base.id);
  }
  function renderLocoNotes() {
    renderNoteBox();
    const box = $(el, '#tf-loco-notes');
    if (!F.locoType.trim() || !normNum(F.locoNumber)) { setHTML(box, ''); return; }
    const notes = notesFor(F.locoType, F.locoNumber).filter((n) => n.tripId !== base.id);
    const key = locoKey(F.locoType, F.locoNumber);
    const tripsOn = S.trips.filter((t) => t.id !== base.id && locosOf(t).some((l) => locoKey(l.type, l.number) === key)).length;
    const btn = locoNotesButton(F.locoType, F.locoNumber, notes.length);
    if (btn) setHTML(box, btn);
    else if (tripsOn) setHTML(box, `<div class="hint">Вы ездили на нём ${tripsOn} ${plural(tripsOn, 'раз', 'раза', 'раз')}. Заметок пока нет.</div>`);
    else setHTML(box, '');
  }
  // интервал «пассажиром» (kind = 'pass') или «ожидание следования пассажиром» (kind = 'wait')
  // 2.21.2 (Никита): заполненное (есть начало и окончание) — компактная строка, нажатие разворачивает.
  // 2.32.1 (Никита): отдельной кнопки «Ожидание следования пассажиром» нет — ожидание указывается в карточке своего
  // следования пассажиром (сверху, потому что сначала ждут, потом едут). Ожидания по-прежнему по одному на следование,
  // по порядку: ожидание №1 — к следованию №1 (F.waiting[i] ↔ F.passenger[i])
  const done = (p) => !!(p.sd && p.st && p.ed && p.et);
  const passRoute = (p) => { const e = p.routeId ? legEnds(p) : null; return e ? `${e.from} → ${e.to}` : p.routeLabel || ''; };
  const waitOf = (i) => (i < F.passenger.length ? F.waiting[i] || null : null);
  const ivDur = (p) => Math.max(0, (parseLocal(`${p.ed}T${p.et}`) - parseLocal(`${p.sd}T${p.st}`)) / MIN);
  // 2.45.4 (Никита: «когда закончил добавлять — ничего не понятно»): свёрнутая карточка — шапка и строки по одной на
  // ожидание и следование (подпись слева, время и длительность справа); время переносится только целыми частями
  const shortHtml = (p, i, kind) => {
    const w = kind === 'pass' ? waitOf(i) : null;
    const nw = (t) => `<span class="nw">${t}</span>`;
    const whenHtml = (x, extra = '') => {
      const a = `${x.sd}T${x.st}`;
      const sday = x.sd !== (F.sd || x.sd) ? `${dayMonth(parseLocal(a))}, ` : '';
      const eday = x.ed !== x.sd ? `${dayMonth(parseLocal(`${x.ed}T${x.et}`))}, ` : '';
      return `<span class="iv-t"><b>${nw(`${sday}${esc(x.st)}`)} – ${nw(`${eday}${esc(x.et)}`)}</b><small>${fmtDur(ivDur(x), { short: true })}${extra}</small></span>`;
    };
    const pr = kind === 'pass' ? passRoute(p) : '';
    const train = (kind === 'pass' && trainNo(p.train) ? ` · поезд ${esc(trainNo(p.train))}` : '') + (pr ? ` · ${esc(pr)}` : '');
    const what = kind === 'wait' ? `${I.clock} Ожидание${F.passenger.length > 1 || F.waiting.length > 1 ? ` №${i + 1}` : ''}` : `${I.passenger} Пассажиром${F.passenger.length > 1 ? ` №${i + 1}` : ''}`;
    const lines = w
      ? `<span class="iv-lines"><span class="iv-l wait"><span class="iv-lbl">${small(I.clock, 14)}Ожидание</span>${whenHtml(w)}</span>`
        + `<span class="iv-l"><span class="iv-lbl">${small(I.passenger, 14)}Следование</span>${whenHtml(p, train)}</span></span>`
      : `<span class="iv-lines one"><span class="iv-l">${whenHtml(p, train)}</span></span>`;
    return `<button type="button" class="interval short${kind === 'wait' ? ' wait' : ''}" data-act="pass-open" data-pid="${esc(p.id)}" data-iv="${kind}" aria-label="${kind === 'wait' ? 'Ожидание' : `Следование пассажиром${w ? ' и ожидание' : ''}`}: развернуть">
        <span class="iv-top"><span class="iv-name">${what}</span><span class="chev">${I.down}</span></span>
        ${lines}</button>`;
  };
  const timesHtml = (p) => `<div class="mini-label">Начало</div>
        <div class="dt"><input type="date" class="input" data-pf="sd" value="${p.sd}" aria-label="Дата начала"><input type="time" class="input" data-pf="st" value="${p.st}" aria-label="Время начала"></div>
        <div class="mini-label">Окончание</div>
        <div class="dt"><input type="date" class="input" data-pf="ed" value="${p.ed}" aria-label="Дата окончания"><input type="time" class="input" data-pf="et" value="${p.et}" aria-label="Время окончания"></div>`;
  // ожидание внутри карточки следования: убрать можно последнее (иначе следующие ожидания «съедут» к другим следованиям)
  const waitBlock = (w, i) => `<div class="iv-wait" data-pid="${esc(w.id)}" data-kind="wait">
        <div class="interval-head"><span>${I.clock} Ожидание следования</span>
          ${i === F.waiting.length - 1 ? `<button type="button" class="icon-btn danger" data-act="del-wait" data-pid="${esc(w.id)}" aria-label="Убрать ожидание">${I.trash}</button>` : ''}</div>
        ${timesHtml(w)}</div>`;
  const cardDone = (p, i, kind) => done(p) && (kind !== 'pass' || !waitOf(i) || done(waitOf(i)));
  const intervalHtml = (p, i, kind) => {
    if (cardDone(p, i, kind) && !p.open) return shortHtml(p, i, kind);
    const w = kind === 'pass' ? waitOf(i) : null;
    const canWait = kind === 'pass' && !w && i === F.waiting.length;
    return `
      <div class="interval${kind === 'wait' ? ' wait' : ''}" data-pid="${esc(p.id)}" data-kind="${kind}">
        <div class="interval-head"><span>${kind === 'wait' ? `${I.clock} Ожидание №${i + 1}` : `${I.passenger} Пассажиром №${i + 1}`}</span>
          <button type="button" class="icon-btn danger" data-act="del-pass" data-pid="${esc(p.id)}" aria-label="${kind === 'pass' && w ? 'Удалить следование и ожидание' : 'Удалить интервал'}">${I.trash}</button></div>
        ${w ? waitBlock(w, i) : ''}
        ${canWait ? `<button type="button" class="iv-add-wait" data-act="add-wait" id="tf-add-wait"><span class="iv-aw-ico">${small(I.clock, 18)}</span><span class="grow">Добавить ожидание поезда</span>${small(I.plus, 18)}</button>` : ''}
        ${w ? `<div class="iv-sub">${I.passenger} Следование</div>` : ''}
        ${kind === 'pass' ? `<div class="mini-label">Участок следования</div>
        <button class="pick pass-route" type="button" data-act="pass-route" data-pid="${esc(p.id)}">${I.route}<span class="grow">${pickLabelHtml(p)}</span>${I.right}</button>` : ''}
        ${timesHtml(p)}
        ${kind === 'pass' ? `<label class="mini-label" for="pf-train-${esc(p.id)}">Номер поезда <small>(необязательно)</small></label>
        <input class="input" id="pf-train-${esc(p.id)}" data-pf="train" value="${esc(p.train || '')}" maxlength="8" autocomplete="off" autocapitalize="characters" inputmode="text" placeholder="Например, 6501">` : ''}
        ${kind === 'pass' ? `<button type="button" class="iv-whole" data-act="pass-whole" data-pid="${esc(p.id)}" aria-pressed="${F.whole === p.id}"><span class="iv-box">${F.whole === p.id ? small(I.check, 16) : ''}</span><span class="grow">Вся поездка — пассажиром<small>${F.whole === p.id ? 'Явка и конец работы — по этому следованию' : 'Без работы на локомотиве'}</small></span></button>` : ''}
        <button type="button" class="btn btn-primary btn-sm iv-fold" data-act="pass-fold" data-pid="${esc(p.id)}"${cardDone(p, i, kind) ? '' : ' hidden'}>${small(I.check, 16)} Готово</button>
      </div>`;
  };
  function renderPass() {
    // ожидания сверх числа следований (старые записи) — отдельными карточками в конце
    $(el, '#tf-pass').innerHTML = F.passenger.map((p, i) => intervalHtml(p, i, 'pass')).join('')
      + F.waiting.slice(F.passenger.length).map((w, j) => intervalHtml(w, F.passenger.length + j, 'wait')).join('');
    if ($(el, '#tf-add-wait') && !F.waiting.length) setTimeout(() => waitTour(el), 400);
  }
  // «В одно лицо» выбрано, а процента доплаты ещё нет (поле ни разу не заполняли) — спрашиваем прямо здесь
  function renderSoloAsk() {
    const box = $(el, '#tf-solo-ask');
    const solo = !!KIND_CHOICES[F.kind]?.solo || F.legs.some((l) => KIND_CHOICES[l.kind]?.solo);
    const set = paySet(S.settings.pay, S.profile.role || 'assistant').solo;
    const ask = solo && !F.soloAskOff && (set === undefined || set === null);
    if (!ask) { if (box.firstChild) setHTML(box, ''); return; }
    if (box.querySelector('#tf-solo-pct')) return;
    setHTML(box, `<div class="solo-ask">
      <label for="tf-solo-pct" class="solo-ask-t">Какая у вас доплата за работу в одно лицо?</label>
      <div class="solo-ask-h">Процент от часовой ставки — есть в расчётном листке.</div>
      <div class="solo-ask-row"><span class="solo-pct"><input id="tf-solo-pct" class="input" inputmode="decimal" maxlength="5" autocomplete="off" placeholder="20"><span aria-hidden="true">%</span></span>
        <button type="button" class="btn btn-primary btn-sm" data-act="solo-save">Сохранить</button></div>
      <button type="button" class="solo-later" data-act="solo-later">Не знаю, позже</button>
    </div>`);
  }
  function renderKind() {
    renderSoloAsk();
    $(el, '#tf-kind-label').textContent = KIND_CHOICES[F.kind].label;
    $(el, '#tf-kind').setAttribute('aria-expanded', String(F.kindOpen));
    $(el, '#tf-kind-list').hidden = !F.kindOpen;
    el.querySelectorAll('[data-kchoice]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kchoice === F.kind)));
  }
  // Вид отдыха обязателен (2.21, решение Никиты): у всех и всегда, как только указано окончание поездки —
  // без него не посчитаются отдых, переотдых по домам отдыха и его оплата. Пока не выбран — кнопки медленно пульсируют
  const needRest = () => !!(F.et && F.ed);
  // Домашний отдых — тоже с выбором, какой именно (2.22, просьба Никиты): на очередь, на выходной, полный отдых или «Другое».
  // Без него на главной, в профиле и у коллег не видно, когда отдых кончается. Полный отдых считается выбранным,
  // только когда отмечены поездки и нажато «Пойти на полный отдых» (draft() иначе сбрасывает выбор)
  const homeOk = (d) => d.restType !== 'home' || HOME_PICKS.includes(d.homeChoice);
  const needHome = () => needRest() && F.restType === 'home' && !homeOk(draft());
  function nudgeHome() {
    const f = $(el, '#tf-rest-field');
    f.classList.remove('need-home'); void f.offsetWidth; f.classList.add('need-home');
    ($(el, '#tf-home-why') || $(el, '#tf-home')).scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  // Сохранить без вида отдыха нельзя: экран доезжает до кнопок, они вздрагивают и подсвечиваются
  function nudgeRest() {
    const f = $(el, '#tf-rest-field');
    f.classList.remove('need'); void f.offsetWidth; f.classList.add('need');
    f.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  // без окончания поездки отдых не выбирается, а кнопка внизу — «В путь» (или «Сохранить явку»)
  function renderRest() {
    const open = !F.et;
    $(el, '#tf-rest-field').hidden = open; // 2.47: вид отдыха — только когда есть конец работы
    if (open && F.restType) { F.restType = null; F.homeChoice = null; F.homeOpen = false; }
    el.querySelectorAll('[data-rest]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.rest === F.restType)); b.disabled = open; });
    $(el, '#tf-rest-hint').hidden = !open;
    const need = needRest();
    $(el, '#tf-rest-req').hidden = !need || (!!F.restType && !needHome()); // 2.54.5: выбрали — «обязательно» уходит
    const why = $(el, '#tf-rest-why');
    why.hidden = !need || !!F.restType;
    why.textContent = need ? 'Без вида отдыха не посчитаются отдых, переотдых и его оплата. Выберите его, чтобы сохранить поездку.' : '';
    if (!need || F.restType) $(el, '#tf-rest-field').classList.remove('need');
    $(el, '#tf-rest').classList.toggle('rest-pulse', !F.restType && need);
    const pending = open && F.sd && F.st && parseLocal(`${F.sd}T${F.st}`) > nowLocal();
    // идущую поездку не «отправляем в путь» второй раз (2.47): у неё — «Сохранить», закончить — «Сейчас» у конца работы
    const label = F.whole && !open && (!existing || wasLive) ? 'Завершить поездку' : !open || (wasLive && !isPending(existing)) ? 'Сохранить' : pending ? 'Сохранить явку' : 'В путь';
    const btn = $(el, '[data-act=save-trip]');
    if (btn.dataset.label !== label) { btn.dataset.label = label; btn.innerHTML = `${label === 'В путь' ? I.train : label === 'Завершить поездку' ? I.passenger : I.check} ${label}`; }
  }
  const ico = (svg, n) => svg.replace('width="22" height="22"', `width="${n}" height="${n}"`);
  const shiftH = () => fmtDur(S.settings.minShiftRest ?? 960, { short: true });
  const choiceBtn = (v, label, sub, icon) => `<button type="button" class="choice" data-choice="${v}" aria-pressed="${F.homeChoice === v}">${icon ? ico(icon, 20) : ''}<span>${label}${sub ? `<small>${sub}</small>` : ''}</span></button>`;

  const calcRow = (label, value) => `<div class="calc-row"><span>${label}</span><b>${value}</b></div>`;
  function renderCalc() {
    const d = draft();
    const err = draftError(d);
    const box = $(el, '#tf-calc');
    const rbox = $(el, '#tf-rest-calc');
    const home = $(el, '#tf-home');
    home.classList.remove('rest-pulse');
    const nowMs = nowLocal();
    if (err) {
      const incomplete = !d.start;
      setHTML(box, `<div class="calc"><div class="calc-row"><span>${incomplete ? 'Укажите время явки — здесь появится рабочее время.' : esc(err)}</span></div></div>`);
      setHTML(home, ''); setHTML(rbox, '');
      if (existing) $(el, '#tf-summary').innerHTML = `<div><div class="eyebrow">Рабочее время</div><div class="v">—</div></div>`;
      return;
    }
    const live = !d.end;
    const st = live ? tripStats(d, nowMs) : tripStats(d);
    if (live && st.start > nowMs) {
      // явка ещё не наступила: поездка сохранится как «Ждёт явки»
      setHTML(box, `<div class="calc"><div class="calc-row main"><span>${ico(I.clock, 17)} До явки осталось</span><b>${fmtDur((st.start - nowMs) / MIN)}</b></div>
        <div class="calc-row"><span>Явка</span><b>${whenShort(st.start, nowMs)}</b></div>
        ${startNormsHtml(d, st.start, nowMs, calcRow)}
        <div class="calc-row"><span>Когда время явки наступит, поездка сама станет «в пути».</span></div></div>`);
      setHTML(home, ''); setHTML(rbox, '');
      if (existing) $(el, '#tf-summary').innerHTML = `<div><div class="eyebrow">Ждёт явки</div><div class="v">${hm(st.start)}</div></div>`;
      return;
    }
    const pay = draftPay(d, st);
    const months = Object.keys(st.byMonth).sort();
    let html = `<div class="calc">
      <div class="calc-row main"><span>${live ? '<span class="live-dot"></span> В пути' : 'Рабочее время'}</span><b>${fmtDur(st.work)}</b></div>
      ${st.night > 0 ? `<div class="calc-row"><span>${ico(I.moon, 17)} Ночные (22:00–06:00)</span><b>${fmtDur(st.night)}</b></div>` : ''}
      ${st.holiday > 0 ? `<div class="calc-row"><span>${ico(I.calStar, 17)} Праздничные</span><b>${fmtDur(st.holiday)}</b></div>` : ''}
      ${st.wait > 0 ? `<div class="calc-row"><span>${ico(I.clock, 17)} В том числе ожидание следования</span><b>${fmtDur(st.wait)}</b></div>` : ''}
      ${st.wait > 0 && afterPassWait(d) ? `<div class="calc-row" id="tf-after-pass"><span>С прибытия пассажиром до окончания работы — тоже ожидание: на другой локомотив не пересаживались.</span></div>` : ''}
      ${pay ? `<div class="calc-row"><span>${ico(I.wallet, 17)} ${live ? 'Заработано на руки' : 'Заработок на руки'}</span><b class="money">≈ ${fmtRub(pay.net)}</b></div>` : ''}`;
    const norms = live ? startNormsHtml(d, st.start, nowMs, calcRow) : endNormsHtml(d, calcRow);
    if (norms) html += `<div class="calc-head">${live ? 'По нормативу' : 'Положено по нормативу'}</div>${norms}`;
    if (months.length > 1) {
      html += `<div class="calc-head">По месяцам</div>` + months.map((mk) => `<div class="calc-row"><span>${monthName(mk)}</span><b>${fmtDur(st.byMonth[mk].work)}</b></div>`).join('');
    }
    if (live) html += `<div class="calc-row"><span>Время окончания и отдых посчитаются, когда вы завершите поездку.</span></div>`;
    html += '</div>';
    setHTML(box, html);
    // отдых — под кнопками вида отдыха (2.21: кнопки внизу формы)
    let rh = '';
    if (live) rh = '';
    else if (!F.restType) rh = needRest() ? '' : `<div class="calc-row"><span>Выберите вид отдыха после поездки — он появится на главном.</span></div>`;
    else if (F.restType === 'turnaround') rh = restBlock(d);
    else if (F.homeChoice === 'queue') {
      const until = queueUntil(st.end);
      rh = `<div class="calc-head">На очереди</div>
        <div class="calc-row main"><span>Вызов не раньше</span><b>${whenShort(until, nowMs)}</b></div>
        <div class="calc-row"><span>Междусменный отдых</span><b>${shiftH()}</b></div>
        <div class="calc-row"><span>Статус</span>${statusOf(nowMs, st.end, until)}</div>`;
    } else if (F.homeChoice === 'dayOff') {
      const until = dayOffUntil(st.end, d);
      rh = `<div class="calc-head">Выходной</div>
        <div class="calc-row main"><span>Выходной до</span><b>${whenShort(until, nowMs)}</b></div>
        <div class="calc-row"><span>Длительность</span><b>${fmtDur(d.dayOffMin, { short: true })}</b></div>
        <div class="calc-row"><span>Статус</span>${statusOf(nowMs, st.end, until, { on: 'Выходной ещё идёт', off: 'Выходной закончился' })}</div>`;
    }
    setHTML(rbox, rh ? `<div class="calc">${rh}</div>` : '');

    // Домашний отдых: «На очередь» или расчёт полного отдыха по кнопке
    if (F.restType !== 'home' || live) { setHTML(home, ''); renderSummary(st, live, pay); return; }
    // «Пойти на выходной» — под «На очередь»; «Рассчитать полный отдых» — справа во всю высоту
    let h = `<div class="choice-row ${F.homeOpen ? 'stack' : 'with-calc'}">
      ${choiceBtn('queue', 'На очередь', `вызов не раньше чем через ${shiftH()}`, I.clock)}
      ${F.homeOpen ? '' : `<button type="button" class="choice calc-btn" data-act="home-calc">${ico(I.home2, 20)}<span>Рассчитать полный отдых</span></button>`}
      ${choiceBtn('dayOff', 'Пойти на выходной', `на ${fmtDur(F.homeChoice === 'dayOff' ? d.dayOffMin : dayOffMin(), { short: true })}`, I.calendar)}
      ${choiceBtn('other', 'Другое', 'ничего из этого не подходит', I.more)}
    </div>`;
    if (F.homeOpen) {
      const sug = suggestChain(d);
      const cands = homeCandidates(d, true);
      sug.chain.forEach((c) => { if (!cands.some((x) => x.id === c.id)) cands.push(c); });
      cands.sort((a, b) => b.stats.end - a.stats.end);
      F.homeSel = F.homeSel.filter((id) => cands.some((c) => c.id === id));
      const chainIds = sug.chain.map((c) => c.id);
      const isChainSel = chainIds.length > 1 && chainIds.length === F.homeSel.length && chainIds.every((id) => F.homeSel.includes(id));
      if (chainIds.length > 1) {
        h += `<div class="suggest ${isChainSel ? 'on' : ''}">
          <div class="suggest-ico">${I.route}</div>
          <div style="min-width:0"><div class="suggest-t">${sug.roundTrip ? 'Поездка туда и обратно' : `Вся поездка: ${chainIds.length} ${chainIds.length < 5 ? 'части' : 'частей'}`}</div>
          <div class="suggest-s">${sug.path ? esc(sug.path) : 'Поездки подряд с отдыхом в пункте оборота'}</div>
          ${isChainSel ? '<div class="suggest-ok">Отмечены все части — отдых посчитан по всей поездке</div>' : `<button type="button" class="link-btn" data-act="home-chain">Считать по всей поездке</button>`}</div></div>`;
      }
      h += `<div class="hint" style="font-weight:700;color:var(--text)">Выберите поездки для расчёта полного отдыха</div>`;
      h += cands.map((c) => {
        const on = F.homeSel.includes(c.id);
        return `<button type="button" class="cand" data-cand="${esc(c.id)}" aria-pressed="${on}">
          <span class="box">${on ? '✓' : ''}</span>
          <span style="min-width:0"><div class="t1">${esc(tripLabelShort({ ...c.trip, _stats: c.stats }))}</div>
          <div class="t2">${c.self ? '<span class="tag">эта поездка</span>' : ''}${esc(routeOf(c.trip) || 'Маршрут не указан')}</div></span>
          <span class="w">${fmtDur(c.stats.work, { short: true })}</span></button>`;
      }).join('');
      if (F.homeSel.length >= 1) {
        h += `<div class="calc">${restBlock(d)}</div>`;
        const r = computeHomeRest(d, F.homeSel, S.trips);
        if (r && !r.missing && r.valid) {
          h += `<div class="choice-row two" id="tf-full-choice">
            ${choiceBtn('full', 'Пойти на полный отдых', `до ${whenShort(r.fullUntil, nowMs)}`)}
            ${choiceBtn('fullOff', 'Пойти на полный отдых (с выходным)', `до ${whenShort(r.withDayOffUntil, nowMs)}`)}
          </div>`;
          const own = restEndOf(d) && Number.isFinite(st.end) ? st.end + restEndOf(d) * MIN : null;
          if (own) h += `<div class="hint" id="tf-rest-own">Вы поправили окончание отдыха: до ${esc(whenShort(own, nowMs))}. Поменять его можно нажатием на отдых на главном экране или в профиле.</div>`;
        }
      } else h += '<div class="hint">Отметьте хотя бы одну поездку.</div>';
      setTimeout(() => homeRestPickTour(el), 300);
    } else setTimeout(() => homeRestButtonTour(el), 300);
    const homeNeed = !homeOk(d);
    if (homeNeed) {
      const picked = F.homeOpen && F.homeSel.length >= 1 && h.includes('tf-full-choice');
      h += `<div class="hint" id="tf-home-why">${picked
        ? 'Нажмите «Пойти на полный отдых» (или «с выходным»), «На очередь», «Пойти на выходной» или «Другое» — без этого поездку не сохранить.'
        : 'Выберите, какой домашний отдых: «На очередь», «Пойти на выходной», полный отдых или «Другое» — без этого поездку не сохранить.'}</div>`;
    } else $(el, '#tf-rest-field').classList.remove('need-home');
    home.classList.toggle('rest-pulse', homeNeed);
    setHTML(home, h);
    renderSummary(st, live, pay);
  }
  function renderSummary(st, live, pay) {
    if (!existing) return;
    $(el, '#tf-summary').innerHTML = `<div><div class="eyebrow">${live ? 'В пути' : 'Рабочее время'}</div><div class="v">${fmtDur(st.work)}</div>${pay ? `<div class="hint"><span class="money">≈ ${fmtRub(pay.net)}</span> на руки</div>` : ''}</div>
      <div class="chips" style="justify-content:flex-end">${st.night ? `<span class="chip" style="--c:var(--night)">${ico(I.moon, 14)} ${fmtDur(st.night, { short: true })}</span>` : ''}${st.holiday ? `<span class="chip" style="--c:var(--holiday)">${ico(I.calStar, 14)} ${fmtDur(st.holiday, { short: true })}</span>` : ''}</div>`;
  }
  function meterOwner(box) {
    if (box.id === 'tf-meter-box') return F;
    const card = box.closest('[data-lid]');
    return card ? F.legs.find(l => l.id === card.dataset.lid) : F;
  }
  const decreasingMeter = '«Стало» меньше «Было». Проверьте показания счётчика.';
  function renderMeters(box, leg) {
    const series = seriesKey(leg.locoType);
    if (leg.meterSeries !== undefined && leg.meterSeries !== series && !leg.meters?.sections.some(row => Object.values(row).some(Boolean))) {
      leg.meters = undefined;
    }
    leg.meterSeries = series;
    if (leg.meterOpen && !leg.meters) leg.meters = newMeters(leg.locoType, S.trips);
    const m = leg.meters;
    const names = { electric: 'Электроэнергия и рекуперация', traction: 'Только электроэнергия', diesel: 'Топливо' };
    let body = '';
    if (leg.meterOpen) {
      body = `<label class="mini-label">Вид показаний<select class="input" data-meter-mode>${Object.entries(names).map(([k, name]) => `<option value="${k}" ${k === m.mode ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
      m.sections.forEach((row, j) => {
        const groups = meterModes[m.mode].map(key => {
          const title = meterLabels[key];
          const inputs = [['From', 'Было'], ['To', 'Стало']].map(([suffix, label]) =>
            `<input class="input" inputmode="decimal" maxlength="15" data-section="${j}" data-reading="${key + suffix}"
              placeholder="${label}" aria-label="Секция ${j + 1}, ${title}, ${label}" value="${esc(row[key + suffix])}">`
          ).join('');
          return `<div class="meter-group"><strong>${title}</strong><div class="meter-pair">${inputs}</div><small class="meter-warning" role="alert" ${meterDelta(row, key) < 0 ? '' : 'hidden'}>${decreasingMeter}</small></div>`;
        }).join('');
        body += `<section class="interval meter-section"><div class="meter-header"><b>Секция ${j + 1}</b>
          <button type="button" class="icon-btn danger" data-meter-act="remove" data-index="${j}" aria-label="Удалить секцию ${j + 1}">${I.x}</button></div>${groups}</section>`;
      });
      body += `<div class="meter-actions"><button type="button" class="qchip" data-meter-act="add">+ Добавить секцию</button></div>`;
    }
    // у первого локомотива кнопка — в строке «Ещё» (2.47): пока показания не открыты, здесь пусто
    if (leg === F) { setHTML(box, leg.meterOpen ? `<div class="iv-head-row"><b>${I.bolt} Энергия, топливо</b><button type="button" class="link-btn" data-meter-act="toggle" aria-expanded="true">Скрыть</button></div>${body}` : ''); $(el, '#tf-add-meter').hidden = !!leg.meterOpen; return; }
    setHTML(box, `<button type="button" class="add-btn" data-meter-act="toggle" aria-expanded="${!!leg.meterOpen}">${I.bolt} Эл. энергия/Топливо</button>${body}`);
  }
  function refreshAll() { renderMeters($(el, '#tf-meter-box'), F); renderEndHint(); renderLocoNotes(); renderTypeChips(); renderRest(); renderCalc(); }

  applyBack(backAuto ? 'auto' : 'offer'); // обратный участок — сразу в поле, ✓ рядом
  renderRoute(); renderBack(); renderKind(); renderTrain(); renderRouteNo(); renderMates(); renderPass(); renderLegs(); refreshAll();
  setTimeout(() => tripFormTour(el), 450);

  // автодата окончания
  function autoEnd() {
    if (F.endTouched) return;
    let ed = F.sd;
    if (F.st && F.et && F.et <= F.st) ed = addDays(F.sd, 1);
    F.ed = ed; $(el, '#tf-ed').value = ed;
  }

  // вся поездка — пассажиром (2.51.1): явка = начало ожидания или следования, конец работы = окончание следования
  function wholeSync() {
    const i = F.passenger.findIndex((x) => x.id === F.whole);
    if (i < 0) { F.whole = null; return; }
    const p = F.passenger[i], w = waitOf(i);
    const from = w && w.sd && w.st ? w : p;
    if (from.sd && from.st) { F.sd = from.sd; F.st = from.st; }
    F.ed = p.et ? p.ed : F.sd; F.et = p.et || '';
    F.endTouched = true;
    for (const k of ['sd', 'st', 'ed', 'et']) $(el, `#tf-${k}`).value = F[k];
  }
  // и наоборот: правят явку или конец работы вверху — следование (или его ожидание) двигается вместе с ними
  function wholeFromTop(key) {
    const i = F.passenger.findIndex((x) => x.id === F.whole);
    if (i < 0) return;
    const p = F.passenger[i], w = waitOf(i);
    if (key === 'sd' || key === 'st') Object.assign(w && w.sd && w.st ? w : p, { sd: F.sd, st: F.st });
    else Object.assign(p, { ed: F.et ? F.ed : p.ed, et: F.et });
    renderPass();
  }

  const onTripField = (e) => {
    const t = e.target;
    const box = t.closest('[data-meter-box]');
    if (box) {
      const leg = meterOwner(box);
      if (t.dataset.reading) {
        const row = leg.meters.sections[t.dataset.section];
        row[t.dataset.reading] = t.value.trim();
        const field = t.dataset.reading.replace(/(From|To)$/, '');
        t.closest('.meter-group').querySelector('.meter-warning').hidden = !(meterDelta(row, field) < 0);
      }
      if (t.hasAttribute('data-meter-mode') && leg.meters.mode !== t.value) {
        const keep = meterModes[t.value];
        const lost = leg.meters.sections.some(row => Object.entries(row).some(([k, v]) => v && !keep.some(field => k.startsWith(field))));
        if (lost) { toast('Сначала очистите показания, которые хотите убрать'); t.value = leg.meters.mode; return; }
        leg.meters.mode = t.value; renderMeters(box, leg);
      }
      return;
    }
    if (t.dataset.lf) { onLegField(t); return; }
    const map = { 'tf-sd': 'sd', 'tf-st': 'st', 'tf-ed': 'ed', 'tf-et': 'et', 'tf-lt': 'locoType', 'tf-ln': 'locoNumber', 'tf-note': 'note', 'tf-rn': 'routeNo' };
    let obj = F;
    let key = map[t.id] || t.dataset.tf;
    if (!key && t.dataset.pf) { const pid = t.closest('[data-pid]')?.dataset.pid; obj = [...F.passenger, ...F.waiting].find((x) => x.id === pid); key = t.dataset.pf; }
    if (!key || !obj || obj[key] === t.value) return; // значение не изменилось — ничего не перерисовываем
    obj[key] = t.value;
    if (t.dataset.pf && key !== 'train') { // «Готово» — когда у карточки есть начало и окончание
      const card = t.closest('#tf-pass div.interval[data-pid]');
      const list = card?.dataset.kind === 'wait' ? F.waiting : F.passenger;
      const i = card ? list.findIndex((x) => x.id === card.dataset.pid) : -1;
      const fold = card?.querySelector(':scope > .iv-fold');
      if (fold && i >= 0) fold.hidden = !cardDone(list[i], i, card.dataset.kind);
    }
    if (key === 'note' || key === 'routeNo' || key === 'train' || t.dataset.tf) return;
    if (obj === F && key === 'ed') F.endTouched = true;
    if (obj === F && (key === 'sd' || key === 'st' || key === 'et')) autoEnd();
    if (obj === F && (key === 'sd' || key === 'st')) backFromStart();
    if (obj === F && F.legs.length && ['sd', 'st', 'locoType', 'locoNumber'].includes(key)) { if (key === 'sd' || key === 'st') legDates(); renderLegsParts(); }
    if (F.whole && obj === F && ['sd', 'st', 'ed', 'et'].includes(key)) wholeFromTop(key);
    else if (F.whole && t.dataset.pf) wholeSync();
    $(el, '[data-error]').innerHTML = '';
    refreshAll();
  };
  el.addEventListener('input', onTripField);
  el.addEventListener('change', onTripField);
  // 2.48.1 (Никита: «само закрывается и не даёт ввести номер поезда»): карточка следования сворачивается только кнопкой «Готово»

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute('data-close')) { closeLayer(el); return; }
    if (b.dataset.meterAct) {
      const box = b.closest('[data-meter-box]'), leg = meterOwner(box);
      if (b.dataset.meterAct === 'toggle') leg.meterOpen = !leg.meterOpen;
      if (b.dataset.meterAct === 'add') leg.meters.sections.push({});
      if (b.dataset.meterAct === 'remove') {
        const index = Number(b.dataset.index);
        if (Object.values(leg.meters.sections[index]).some(Boolean) && !(await confirmDialog({ title: `Удалить секцию ${index + 1} с показаниями?`, ok: 'Убрать' }))) return;
        leg.meters.sections.splice(index, 1);
      }
      renderMeters(box, leg); return;
    }
    const legEl = b.closest('#tf-legs [data-lid]');
    if (legEl) { await onLegClick(b, legEl); return; }
    if (b.dataset.type) { F.locoType = b.dataset.type; $(el, '#tf-lt').value = b.dataset.type; renderLegsParts(); refreshAll(); return; }
    if (b.dataset.rest) { if (!F.et) return; F.restType = b.dataset.rest; refreshAll(); return; }
    if (b.dataset.kchoice) { F.kind = KIND_CHOICES[b.dataset.kchoice] ? b.dataset.kchoice : 'freight'; F.kindOpen = false; renderKind(); renderTrain(); renderLegsParts(); refreshAll(); return; }
    if (b.dataset.choice) { F.homeChoice = F.homeChoice === b.dataset.choice ? null : b.dataset.choice; refreshAll(); return; }
    if (b.dataset.cand) {
      const id = b.dataset.cand;
      if (F.homeSel.includes(id)) F.homeSel = F.homeSel.filter((x) => x !== id);
      else F.homeSel.push(id);
      refreshAll(); return;
    }
    const act = b.dataset.act;
    if (act === 'tf-receive') { openReceive({ under: el }); return; } // 2.51.3: форма остаётся под окном, «Назад» возвращает в неё
    if (act === 'tf-back') {
      if (!back) return;
      setSec(F, await backSection());
      F.backSug = null;
      b.classList.add('done'); // короткая отметка «принято», потом кнопка уходит
      renderRoute(); refreshAll();
      setTimeout(() => renderBack(), 450);
      return;
    }
    if (act === 'tf-meter') { F.meterOpen = true; renderMeters($(el, '#tf-meter-box'), F); $(el, '#tf-meter-box').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
    if (act === 'pick-kind') { F.kindOpen = !F.kindOpen; renderKind(); return; }
    if (act === 'pick-route') {
      const res = await pickRoute(F.backSug === 'offer' ? { ...F, routeId: null } : F);
      if (res !== undefined) { setSec(F, res); F.backSug = null; renderRoute(); renderBack(); refreshAll(); }
    } else if (act === 'add-leg') {
      if (F.legs.length >= LEGS_MAX) return;
      // поездка идёт — значит, сменили только что: время «сейчас» (можно поправить)
      const nowMs = nowLocal();
      const n = fmtLocal(nowMs);
      const going = !F.et && F.sd && F.st && parseLocal(`${F.sd}T${F.st}`) < nowMs;
      // следующий участок пустой (просьба Никиты 11.12.2026: обратный сам не подставляем, под полем — «Обратно: Б → А»), вид — как у прошлого, локомотив тот же
      F.legs.push({ id: uid(), sd: going ? n.slice(0, 10) : F.sd || today, st: going ? n.slice(11, 16) : '', routeId: null, routeLabel: '', stFrom: '', stTo: '', locoType: '', locoNumber: '', weight: '', axles: '', length: '', kind: F.legs.at(-1)?.kind || F.kind, same: true });
      renderLegs(); refreshAll();
      legCard(F.legs.length - 1)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (b.id === 'tf-note-share') {
      F.noteShared = await toggleShare(el, 'tf-note-share', linkedNote?.id);
    } else if (act === 'add-note') {
      F.noteOpen = true; renderNoteBox(); $(el, '#tf-note').focus();
    } else if (act === 'add-mate') {
      if (F.mates.length >= MATES_MAX) return;
      const m = await openMatePicker(F.mates.map(mateKey));
      if (m && !F.mates.some((x) => mateKey(x) === mateKey(m))) { F.mates.push(m); F.matesAuto = false; renderMates(); }
    } else if (act === 'mate-del') {
      F.mates = F.mates.filter((x) => mateKey(x) !== b.dataset.k); F.matesAuto = false; renderMates();
    } else if (act === 'add-routeno') {
      F.routeNoOpen = true; renderRouteNo(); $(el, '#tf-rn').focus();
    } else if (act === 'home-calc') {
      F.homeOpen = true;
      if (!F.homeSel.length) F.homeSel = suggestChain(draft()).chain.map((c) => c.id); // сразу вся поездка (или одна эта)
      refreshAll();
      setTimeout(() => $(el, '#tf-full-choice')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    } else if (act === 'full-rest-info') {
      openFullRestInfo();
    } else if (act === 'home-chain') {
      F.homeSel = suggestChain(draft()).chain.map((c) => c.id); refreshAll();
    } else if (act === 'add-pass') {
      // поездка идёт — пассажиром едут с этой минуты, окончание можно оставить пустым (2.19.7)
      const nowMs = nowLocal();
      const n = fmtLocal(nowMs);
      const going = !F.et && F.sd && F.st && parseLocal(`${F.sd}T${F.st}`) < nowMs;
      F.passenger.push(going ? { id: uid(), sd: n.slice(0, 10), st: n.slice(11, 16), ed: n.slice(0, 10), et: '', open: true } : { id: uid(), sd: F.sd || today, st: '', ed: F.sd || today, et: '', open: true });
      renderPass(); refreshAll();
      const np = F.passenger[F.passenger.length - 1];
      el.querySelector(`#tf-pass [data-pid="${CSS.escape(np.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (act === 'add-wait') {
      if (F.waiting.length >= F.passenger.length) return;
      // сначала ждали, потом поехали: окончание ожидания = начало следования пассажиром (можно поправить)
      const ref = F.passenger[F.waiting.length];
      const day = ref?.sd || F.ed || F.sd || today;
      const w = { id: uid(), sd: day, st: '', ed: day, et: ref?.st || '' };
      F.waiting.push(w);
      if (ref) ref.open = true;
      renderPass(); refreshAll();
      const box = el.querySelector(`#tf-pass [data-pid="${CSS.escape(w.id)}"]`);
      // 2.51.1 (Никита): поле начала не открываем само — на iPhone оно сразу разворачивало выбор времени на весь экран.
      // Окончание ожидания уже стоит (= начало следования), начало человек вписывает, когда сам нажмёт на поле
      box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else if (act === 'del-wait') {
      F.waiting = F.waiting.filter((p) => p.id !== b.dataset.pid);
      renderPass(); refreshAll();
    } else if (act === 'pass-route') {
      // участок следования пассажиром (2.51): то же окно, что у участка поездки
      const p = F.passenger.find((x) => x.id === b.dataset.pid);
      if (!p) return;
      const res = await pickRoute(p);
      if (res === undefined) return;
      setSec(p, res);
      if (res?.routeId && !p.stFrom) p.routeLabel = '';
      renderPass();
    } else if (act === 'solo-save' || act === 'solo-later') {
      // 2.51 (Никита): процент доплаты «в одно лицо» спрашиваем сразу в поездке, а не отправляем в «Ставки»
      if (act === 'solo-later') { F.soloAskOff = true; renderSoloAsk(); return; }
      const v = Number(String($(el, '#tf-solo-pct').value).replace(',', '.').replace(/\s|%/g, ''));
      if (!Number.isFinite(v) || v <= 0 || v > 100) { toast('Впишите процент от 1 до 100, например 20', { error: true }); return; }
      const pay = { ...(S.settings.pay || {}) };
      pay.main = { ...paySet(pay, S.profile.role || 'assistant'), solo: Math.round(v * 100) / 100 };
      await saveSettings({ pay });
      toast(`Доплата за работу в одно лицо: ${String(pay.main.solo).replace('.', ',')}%. Поменять — в «Ставках».`);
      renderSoloAsk(); refreshAll();
    } else if (act === 'pass-whole') {
      // 2.51.1 (Никита): вся поездка — пассажиром. Явку и конец работы вверху можно не вписывать: они берутся из следования
      // (с ожиданием — от начала ожидания); нажали ещё раз — отметка снята, время остаётся как есть
      const p = F.passenger.find((x) => x.id === b.dataset.pid);
      if (!p) return;
      if (F.whole === p.id) { F.whole = null; renderPass(); refreshAll(); return; }
      F.whole = p.id;
      if (F.sd && F.st) { // явка уже вписана — следование растягивается от явки до конца работы (как до 2.51.1)
        const w = waitOf(F.passenger.indexOf(p));
        if (w && w.sd && w.st) Object.assign(w, { sd: F.sd, st: F.st }); else Object.assign(p, { sd: F.sd, st: F.st });
        if (F.et) Object.assign(p, { ed: F.ed, et: F.et });
        if (!F.et) F.passenger.forEach((x) => { if (x !== p && !x.et) x.et = x.st; }); // без окончания — только одно
      }
      p.open = true;
      wholeSync(); renderPass(); refreshAll();
    } else if (act === 'pass-open' || act === 'pass-fold') {
      const p = [...F.passenger, ...F.waiting].find((x) => x.id === b.dataset.pid);
      if (!p) return;
      p.open = act === 'pass-open';
      renderPass();
      const box = el.querySelector(`#tf-pass [data-pid="${CSS.escape(p.id)}"]`);
      // раскрыли карточку — поле времени само не открываем (на iPhone это выбор времени на весь экран)
      if (act === 'pass-fold') box?.focus({ preventScroll: true });
    } else if (act === 'del-pass') {
      // следование удаляется вместе со своим ожиданием (иначе ожидания «съедут» к другим следованиям)
      const pi = F.passenger.findIndex((p) => p.id === b.dataset.pid);
      if (pi >= 0) { if (pi < F.waiting.length) F.waiting.splice(pi, 1); F.passenger.splice(pi, 1); }
      F.waiting = F.waiting.filter((p) => p.id !== b.dataset.pid);
      renderPass(); refreshAll();
    } else if (act === 'loco-notes') {
      openLocoNotesSheet(F.locoType, F.locoNumber, base.id);
    } else if (act === 'del-trip') {
      const ok = await confirmDialog({ title: 'Удалить поездку?', text: 'Поездка и её часы будут удалены из учёта. Заметки о локомотиве сохранятся.' });
      if (!ok) return;
      await deleteTrip(base.id);
      closeLayer(el);
      toast('Поездка удалена');
    } else if (act === 'save-trip') {
      const d = draft();
      const err = draftError(d);
      if (err) { showError(el, err); return; }
      const text = F.note.trim();
      if (text && (!d.locoType || !d.locoNumber)) { showError(el, 'Чтобы сохранить заметку, укажите тип и номер локомотива.'); return; }
      if (text && F.noteShared && text.length > NOTE_SHARE_MAX) { showError(el, shareTooLong(text)); return; }
      // сначала ошибки в полях, потом — вид отдыха
      if (d.end && !d.restType && needRest()) { showError(el, ''); nudgeRest(); return; }
      if (d.end && needHome()) { showError(el, ''); nudgeHome(); return; }
      for (const [i, leg] of [d, ...(d.legs || [])].entries()) {
        for (const [j, row] of (leg.meters?.sections || []).entries()) {
          if (Object.values(row).some(v => v && !/^\d+(?:[.,]\d+)?$/.test(v))) {
            showError(el, 'Проверьте показания счётчиков. Введите число, например 52350,5.'); return;
          }
          const field = meterModes[leg.meters.mode].find(key => meterDelta(row, key) < 0);
          if (field) {
            showError(el, `Локомотив ${i + 1}, секция ${j + 1}, ${meterLabels[field]}. ${decreasingMeter}`); return;
          }
        }
      }
      if (F.whole && d.end && (!existing || wasLive)) {
        const st = tripStats(d);
        const ok = await confirmDialog({ title: 'В этой поездке было только следование пассажиром?', text: `Сохраним поездку без работы на локомотиве: ${fmtDur(st.work || 0)} — следование${(d.waiting || []).length ? ' и ожидание' : ''} пассажиром.`, ok: 'Да', cancel: 'Исправить', danger: false });
        if (!ok) return;
      }
      const warn = draftWarnings(d);
      const missing = d.end ? meterIssues(d) : [];
      if (missing.length) warn.push('Не заполнено «Стало». ' + missing.join('. ') + '. Всё равно завершить поездку?');
      if (warn.length) {
        const ok = await confirmDialog({ title: 'Проверьте поездку', text: warn.join(' '), ok: 'Сохранить', cancel: 'Исправить', danger: false });
        if (!ok) return;
      }
      if (F.backSug === 'auto' && back && !back.sec && !F.routeId) Object.assign(d, secFields({ ...(await backSection()), routeLabel: '' }));
      let noteOp = null;
      if (text) {
        noteOp = { put: linkedNote
          ? { ...linkedNote, text, type: d.locoType, number: d.locoNumber, shared: F.noteShared, updatedAt: Date.now() }
          : { id: uid(), tripId: d.id, type: d.locoType, number: d.locoNumber, text, shared: F.noteShared, createdAt: Date.now() } };
        if (linkedNote && linkedNote.text === text && linkedNote.type === d.locoType && linkedNote.number === d.locoNumber && (linkedNote.shared === true) === F.noteShared) noteOp = null;
      } else if (linkedNote) noteOp = { del: linkedNote.id };
      d.updatedAt = Date.now();
      delete d._stats; delete d._statsAt;
      const before = d.end ? awardSnapshot() : null;
      try {
        await saveTrip(d, noteOp, await photos.operations());
      } catch (ex) {
        showError(el, 'Не удалось сохранить. Возможно, на устройстве закончилась память.');
        return;
      }
      closeLayer(el);
      navigateToMonth(d.start);
      // новая награда или рекорд — поздравляем (считается в телефоне)
      if (before) { const news = awardNews(before); if (news) setTimeout(() => celebrate(news), 700); }
      toast(!d.end && parseLocal(d.start) > nowLocal() ? 'Явка сохранена' : !d.end ? 'Поездка в пути сохранена' : wasLive ? 'Поездка завершена' : existing ? 'Изменения сохранены' : 'Поездка добавлена');
    }
  });
  return el;
}

// «Обратно?» в новой поездке (2.47): последняя законченная поездка — с отдыхом в пункте оборота, не дольше 48 ч назад,
// и известно, откуда и куда ехал последний локомотив. Участок в обратную сторону: тот же (часть в обратную сторону),
// иначе свой участок с этими станциями; если нет и его — sec: null (создадим по нажатию, заранее ничего не пишем)
// at — явка новой поездки (strict: перерыв до неё ≤ 48 ч) или «сейчас», пока явка не вписана (тогда без срока: человек
// часто записывает поездки задним числом — 2.48.1, Никита: «после отдыха в пункте оборота участок пустой»)
export function backSuggestion(at = nowLocal(), { strict = false, excludeId = null } = {}) {
  let last = null; let lastEnd = -Infinity;
  if (strict) {
    for (const t of S.trips) {
      if (t.id === excludeId) continue;
      const st = statsOf(t);
      if (Number.isFinite(st.end) && !st.live && st.end <= at && st.end > lastEnd) { last = t; lastEnd = st.end; }
    }
  } else {
    last = lastFinished(at);
    if (last?.id === excludeId) last = null;
  }
  if (!last || last.restType !== 'turnaround') return null;
  const st = statsOf(last);
  if (!Number.isFinite(st.end) || (strict && at - st.end > 48 * 60 * MIN)) return null;
  const leg = legsOf(last).at(-1);
  const e = leg && legEnds(leg);
  if (!e || !e.from || !e.to || sameSt(e.from, e.to)) return null;
  const sec = leg.routeId && S.routes.some((r) => r.id === leg.routeId) ? { routeId: leg.routeId, stFrom: e.to, stTo: e.from } : sectionFor(e.to, e.from);
  return { from: e.to, to: e.from, sec, tripId: last.id };
}
// Типы локомотивов для быстрых кнопок (2.48.1): без ввода — 4 самых частых по поездкам (выбранный — среди них),
// с вводом — все известные, где есть вписанное (сначала — начинающиеся с него), до 8
export const TYPE_CHIPS = 4;
export function typesFor(types, value, trips = S.trips) {
  const k = normType;
  const n = new Map();
  for (const t of trips) for (const l of locosOf(t)) if (l.type) n.set(k(l.type), (n.get(k(l.type)) || 0) + 1);
  const pop = types.map((t, i) => ({ t, n: n.get(k(t)) || 0, i })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.t);
  const v = k(value);
  const exact = v ? types.find((t) => k(t) === v) : null;
  if (!v || exact) {
    const top = pop.slice(0, TYPE_CHIPS);
    if (exact && !top.includes(exact)) top[top.length - 1] = exact;
    return top;
  }
  const hit = pop.filter((t) => k(t).includes(v));
  return [...hit.filter((t) => k(t).startsWith(v)), ...hit.filter((t) => !k(t).startsWith(v))].slice(0, 8);
}

function recentRoutes(n) {
  const used = new Map();
  for (const t of S.trips) for (const l of legsOf(t)) if (l.routeId) used.set(l.routeId, Math.max(used.get(l.routeId) || 0, parseLocal(l.start) || 0));
  return [...S.routes].sort((a, b) => (used.get(b.id) || b.createdAt / 1e3 || 0) - (used.get(a.id) || a.createdAt / 1e3 || 0)).slice(0, n);
}

// ---- Участок и его часть в форме поездки (2.25) ----
// x — поездка или локомотив в форме: { routeId, routeLabel, stFrom, stTo }. Поля для сохранения:
// весь участок от А к Б — без stFrom/stTo; станции, которых на участке уже нет, — как были (не угадываем).
function secFields(x) {
  const r = x.routeId && S.routes.find((y) => y.id === x.routeId);
  if (!r) return { routeId: null, routeLabel: x.routeLabel || '', stFrom: '', stTo: '' };
  if (x.stFrom && x.stTo && !isWhole(r, x.stFrom, x.stTo)) return { routeId: r.id, routeLabel: `${x.stFrom} → ${x.stTo}`, stFrom: x.stFrom, stTo: x.stTo };
  return { routeId: r.id, routeLabel: routeText(r), stFrom: '', stTo: '' };
}
// Выбор из окна: null — без участка, { routeId, stFrom?, stTo? }
function setSec(x, res) {
  x.routeId = res?.routeId || null;
  x.stFrom = res?.stFrom || ''; x.stTo = res?.stTo || '';
  if (!res) x.routeLabel = '';
}
function pickLabelHtml(x) {
  const r = x.routeId && S.routes.find((y) => y.id === x.routeId);
  if (!r) return x.routeLabel ? esc(x.routeLabel) : '<span class="ph">Выберите участок</span>';
  const e = legEnds(x);
  const part = !isWhole(r, e.from, e.to);
  const km = legKm(x);
  const sub = [part ? `участок ${sectionText(r)}` : '', km ? `${String(km).replace('.', ',')} км` : ''].filter(Boolean).join(' · ');
  return `${esc(`${e.from} → ${e.to}`)}${sub ? `<span class="pick-sub">${esc(sub)}</span>` : ''}`;
}

// Окно «Участок»: участок целиком — нажатием на строку (от начала к концу), часть — стрелкой ▾ и двумя станциями
// (откуда, потом куда; в любую сторону). Возвращает { routeId, stFrom?, stTo? }, null (без участка) или undefined (отмена).
function pickRoute(cur) {
  return new Promise((resolve) => {
    let result;
    let open = cur?.routeId && S.routes.some((r) => r.id === cur.routeId) && cur.stFrom ? cur.routeId : null; // открытый участок
    let first = null; // выбранная станция «откуда» в открытом участке (номер)
    const curEnds = cur?.routeId ? legEnds(cur) : null;
    const routes = () => recentRoutes(1000);
    const stationsHtml = (r) => {
      const list = stationsList(r);
      const ends = cur?.routeId === r.id && curEnds ? segOf(r, curEnds.from, curEnds.to) : null;
      const lo = ends ? Math.min(ends.i, ends.j) : -1; const hi = ends ? Math.max(ends.i, ends.j) : -1;
      return `<div class="sec-st" id="sec-st-${esc(r.id)}">
        <div class="sec-help" aria-live="polite">${first == null ? 'Нажмите станцию, <b>откуда</b> ехали, потом — <b>куда</b>.' : `Откуда: <b>${esc(list[first])}</b>. Теперь нажмите, <b>куда</b>.`}</div>
        <ol class="st-line">${list.map((n, i) => {
          const mark = first != null ? (i === first ? 'from' : '') : ends ? (i === ends.i ? 'from' : i === ends.j ? 'to' : i > lo && i < hi ? 'mid' : '') : '';
          const tag = mark === 'from' ? 'откуда' : mark === 'to' ? 'куда' : '';
          const run = first == null && ends ? `${i > lo && i <= hi ? ' up' : ''}${i >= lo && i < hi ? ' dn' : ''}` : '';
          return `<li class="${mark}${run}"><button type="button" class="st-btn" data-st="${i}" aria-pressed="${mark === 'from' || mark === 'to'}"><span class="st-dot" aria-hidden="true"></span><span class="grow">${esc(n)}</span>${tag ? `<span class="st-tag">${tag}</span>` : ''}</button></li>`;
        }).join('')}</ol>
        ${list.length === 2 ? '<div class="hint">Промежуточные станции добавляются в ☰ «Настройки работы» → «Участки».</div>' : ''}
      </div>`;
    };
    const listHtml = () => {
      const rs = routes();
      if (!rs.length) return '<div class="hint">Сохранённых участков пока нет. Создайте первый — он сохранится в ☰ «Настройки работы» → «Участки».</div>';
      return `<div class="list sec-list">${rs.map((r) => {
        const n = stationsList(r).length;
        const whole = cur?.routeId === r.id && !cur.stFrom;
        const part = cur?.routeId === r.id && !!cur.stFrom;
        const meta = [r.distanceKm ? `${String(r.distanceKm).replace('.', ',')} км` : '', n > 2 ? `${n} ${plural(n, 'станция', 'станции', 'станций')}` : ''].filter(Boolean).join(' · ');
        return `<div class="sec${open === r.id ? ' is-open' : ''}">
          <div class="sec-row">
            <button type="button" class="radio-row sec-pick" data-rid="${esc(r.id)}" aria-pressed="${whole || part}"><span class="dot"></span><span class="grow">${esc(sectionText(r))}${part ? `<span class="pick-sub">${esc(`${curEnds.from} → ${curEnds.to}`)}</span>` : meta ? `<span class="pick-sub">${esc(meta)}</span>` : ''}</span></button>
            <button type="button" class="sec-more" data-more="${esc(r.id)}" aria-expanded="${open === r.id}" aria-controls="sec-st-${esc(r.id)}" aria-label="Станции участка ${esc(sectionText(r))}">${I.down}</button>
          </div>
          ${open === r.id ? stationsHtml(r) : ''}
        </div>`;
      }).join('')}
      <button type="button" class="radio-row" data-rid="" aria-pressed="${!cur?.routeId && !cur?.routeLabel}"><span class="dot"></span><span class="grow" style="color:var(--text-2)">Без участка</span><span></span></button></div>`;
    };
    const el = openLayer(sheet({
      title: 'Участок', back: true,
      body: `<div id="sec-body">${listHtml()}</div>
        <button type="button" class="btn btn-plain" data-act="pr-new">${I.plus} Новый участок</button>`,
    }), { onClose: () => resolve(result) });
    const redraw = () => { $(el, '#sec-body').innerHTML = listHtml(); };
    if (open) setTimeout(() => el.querySelector('.sec.is-open')?.scrollIntoView({ block: 'nearest' }), 300);
    if (S.routes.length) setTimeout(() => sectionPickTour(el), 500);
    el.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-close')) { closeLayer(el); return; }
      if (b.dataset.rid !== undefined) { result = b.dataset.rid ? { routeId: b.dataset.rid } : null; closeLayer(el); return; }
      if (b.dataset.more) {
        open = open === b.dataset.more ? null : b.dataset.more; first = null; redraw();
        if (open) el.querySelector('.sec.is-open')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }
      if (b.dataset.st !== undefined) {
        const r = S.routes.find((x) => x.id === open);
        const i = Number(b.dataset.st);
        if (!r) return;
        if (first == null || first === i) { first = first === i ? null : i; redraw(); el.querySelector(`#sec-st-${CSS.escape(r.id)} [data-st="${i}"]`)?.focus(); return; }
        const list = stationsList(r);
        result = isWhole(r, list[first], list[i]) ? { routeId: r.id } : { routeId: r.id, stFrom: list[first], stTo: list[i] };
        closeLayer(el); return;
      }
      if (b.dataset.act === 'pr-new') {
        openRouteForm(null, null, { onSaved: (r) => { result = { routeId: r.id }; closeLayer(el); } });
      }
    });
  });
}

// =====================================================================
// ЗАМЕТКИ О ЛОКОМОТИВЕ (просмотр из формы поездки)
// =====================================================================
function fmtDate(ms) {
  const d = new Date(ms);
  return `${d.getDate()} ${['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'][d.getMonth()]} ${d.getFullYear()}`;
}
export { fmtDate };

const openLocoNotesSheet = (type, number, excludeTripId) => openNotesSheet(type, number, excludeTripId, fmtDate);
export { openLocoNotesSheet };

// =====================================================================
// ОТВЛЕЧЕНИЕ
// =====================================================================
// stay — открыто из списка отвлечений: после сохранения не переключать месяц на главной
export function openAbsenceForm(id, { defaultDate, stay = false, type = 'sick' } = {}) {
  const existing = id ? S.absences.find((a) => a.id === id) : null;
  const today = defaultDate || fmtLocal(nowLocal()).slice(0, 10);
  const A = existing ? JSON.parse(JSON.stringify(existing)) : { id: uid(), type, start: today, end: today, auto: true, monthHours: {}, createdAt: Date.now() };
  if (A.auto === undefined) A.auto = true;
  const el = openLayer(sheet({
    title: existing ? 'Отвлечение' : 'Новое отвлечение', tall: false,
    headRight: existing ? `<button class="icon-btn danger" data-act="del-abs" aria-label="Удалить отвлечение">${I.trash}</button>` : '',
    body: `
      <div class="field"><div class="label">Тип отвлечения</div>
        <div class="type-pick">${Object.entries(ABS_TYPES).map(([k, v]) => `<button type="button" data-type="${k}" style="--c:${v.color}"><span class="tile">${v.icon}</span>${v.pick || v.label}</button>`).join('')}</div>
      </div>
      <div class="field" id="af-other" hidden>
        <label for="af-name">Название</label>
        <input id="af-name" class="input" maxlength="${ABS_NAME_MAX}" autocomplete="off" placeholder="Например, отгул">
        <div class="switch-row af-norm-row"><div class="grow"><div style="font-weight:700">Вычитать из нормы</div><div class="hint">Выключите, если эти дни в листке не уменьшают норму часов</div></div>
          <button type="button" class="switch" role="switch" id="af-norm" aria-label="Вычитать из нормы"></button></div>
      </div>
      <div class="two">
        <div class="field"><label for="af-start">Дата начала</label><input type="date" id="af-start" class="input"></div>
        <div class="field"><label for="af-end">Дата окончания</label><input type="date" id="af-end" class="input"></div>
      </div>
      <div class="field" id="af-hours-field"><div class="label">Часы, вычитаемые из нормы</div>
        <div class="switch-row"><div class="grow"><div style="font-weight:700">По производственному календарю</div><div class="hint">Выходные и праздники не вычитаются</div></div>
          <button type="button" class="switch" role="switch" id="af-auto" aria-label="Автоматический расчёт"></button></div>
        <div id="af-hours"></div>
      </div>
      <div class="field" id="af-keep" hidden></div>
      <div class="hint af-why" id="af-why"></div>
      <div class="field" id="af-vac" hidden></div>
      <div class="field" id="af-med" hidden></div>
      <div data-error></div>`,
    foot: `<button class="btn btn-primary" data-act="save-abs">${I.check} Сохранить</button>`,
  }));
  $(el, '#af-start').value = A.start;
  $(el, '#af-end').value = A.end;
  $(el, '#af-name').value = A.name || '';
  setTimeout(() => absenceTour(el), 450);

  // что значит вид отвлечения для нормы и денег — одной строкой под датами (2.47)
  const ABS_WHY = {
    sick: 'Часы дней больничного уменьшают норму. Оплата — по оплате дня из «Тарифных ставок».',
    vacation: 'Часы дней отпуска уменьшают норму. Отпускные считаются ниже, ориентировочно.',
    medical: 'Часы дня медкомиссии уменьшают норму.',
    study: 'Часы дней учёбы уменьшают норму и оплачиваются по среднему за час.',
    donor: 'День отдыха за сдачу крови (ст. 186 ТК): часы уменьшают норму и оплачиваются по среднему за час.',
    biz: 'Часы дней командировки уменьшают норму и оплачиваются по среднему за час (ст. 167 ТК). Суточные и проезд CABINA не считает.',
    tech: 'Часы техучёбы уменьшают норму. Оплату техучёбы CABINA не считает — смотрите в листке.',
    unpaid: '',
    other: '',
  };
  // «За свой счёт» (и «Другое» без вычета): часы из нормы не уходят — объясняем, чем это грозит
  function renderKeep() {
    const box = $(el, '#af-keep');
    const keep = !absCutsNorm(A);
    box.hidden = !keep;
    $(el, '#af-hours-field').hidden = keep;
    if (!keep) { box.innerHTML = ''; return; }
    let h = 0;
    if (A.start && A.end && A.end >= A.start) h = Object.values(autoAbsenceHours(A.start, A.end)).reduce((n, v) => n + v, 0);
    box.innerHTML = A.type === 'unpaid'
      ? `<div class="notice warn-notice" id="af-unpaid">${I.alert}<div><b>Норма не уменьшится${h ? ` — эти ${fmtHours(h)} останутся в ней` : ''}.</b> Дни за свой счёт не оплачиваются. Если в месяце не доработаете норму, доплату за недоработку по этим дням не получите: вы отдыхали по своему желанию.</div></div>`
      : `<div class="notice" id="af-nonorm">${I.info}<div>Из нормы не вычитается${h ? `: ${fmtHours(h)} по календарю останутся в ней` : ''}. Оплату CABINA не считает.</div></div>`;
  }

  function renderMed() {
    const box = $(el, '#af-med');
    box.hidden = A.type !== 'medical';
    box.innerHTML = A.type === 'medical' ? medFormHtml(A.end && A.end >= A.start ? A.end : null) : '';
  }
  // отпускные ориентировочно (2.21.9): только для отпуска и только по месяцам с поездками
  function renderVac() {
    const box = $(el, '#af-vac');
    const ok = A.type === 'vacation' && A.start && A.end && A.end >= A.start;
    box.hidden = !ok;
    if (!ok) { box.innerHTML = ''; return; }
    const cfg = myPay();
    if (!hasRate(cfg)) { box.innerHTML = '<div class="hint">Укажите ставку в ☰ «Настройки работы» — посчитаем отпускные ориентировочно.</div>'; return; }
    const v = vacationPay(A.start, A.end, S.trips, S.absences, cfg, statsOf, { overRest: overRestIntervals(S.trips, statsOf) });
    if (!v) { box.innerHTML = ''; return; }
    if (!v.enough) { box.innerHTML = `<div class="hint">Отпускные посчитаем, когда в CABINA будут поездки хотя бы за ${VAC_MIN_MONTHS} месяцев из 12 до отпуска${v.months ? ` (сейчас — ${v.months})` : ''}.</div>`; return; }
    box.innerHTML = `<div class="calc money-area" id="af-vac-calc">
      <div class="calc-row main tight"><span class="vac-head">Отпускные на руки<button type="button" class="info-btn" data-act="vac-info" aria-label="Как считаются отпускные">${I.excl}</button></span><b class="money">≈ ${fmtRub(v.net)}</b></div>
      <div class="calc-row"><span>До НДФЛ</span><b class="money">${fmtRub(v.gross)}</b></div>
      <div class="calc-row"><span>Дней отпуска${v.days !== daysIn(A.start, A.end) ? ' (без праздников)' : ''}</span><b>${v.days}</b></div>
      <div class="calc-row"><span>Средний за день</span><b class="money">${fmtRub(v.perDay)}</b></div>
      <div class="calc-note">Ориентировочно, по поездкам за ${v.months} ${v.months === 1 ? 'месяц' : v.months < 5 ? 'месяца' : 'месяцев'}. Итог — по расчёту бухгалтерии.</div>
      ${vacAidHtml()}</div>`;
  }
  // материальная помощь к отпуску — справкой, в отпускные не входит
  function vacAidHtml() {
    let c = null; try { c = careerOf(); } catch { c = null; }
    const aid = vacationAid({ oklad: myOklad(), hired: c?.hired, start: A.start, absences: S.absences, id: A.id });
    if (!aid) return '';
    const cond = aid.enough === false ? `Пока не положена: непрерывный стаж к отпуску — ${aid.months} мес., нужно ${VAC_AID_MONTHS}.`
      : aid.earlier ? 'Скорее всего, в этом году её уже выплатили к прошлому отпуску: она — раз в год.'
      : aid.enough == null ? `Положена, если к отпуску непрерывно проработано ${VAC_AID_MONTHS} месяца — укажите дату устройства в «Карьере».`
      : 'Стаж для неё есть.';
    return `<div class="vac-aid" id="af-vac-aid"><div class="calc-row"><span>Материальная помощь к отпуску</span><b class="money">${aid.amount ? `≈ ${fmtRub(aid.amount)}` : `${VAC_AID_PCT} % оклада`}</b></div>
      <div class="calc-note">Не меньше ${VAC_AID_PCT} % оклада, раз в год, отдельно от отпускных, до НДФЛ. ${esc(cond)}${aid.amount ? '' : ' Чтобы посчитать сумму, укажите оклад в «Карьере».'} Размер и условия уточните в депо.</div></div>`;
  }
  function render() {
    el.querySelectorAll('[data-type]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.type === A.type)));
    $(el, '#af-other').hidden = A.type !== 'other';
    $(el, '#af-norm').setAttribute('aria-checked', String(A.norm !== false));
    const why = ABS_WHY[A.type] || '';
    $(el, '#af-why').textContent = why;
    $(el, '#af-why').hidden = !why;
    renderMed();
    renderVac();
    renderKeep();
    $(el, '#af-auto').setAttribute('aria-checked', String(A.auto !== false));
    const box = $(el, '#af-hours');
    if (!A.start || !A.end || A.end < A.start) { box.innerHTML = '<div class="hint">Укажите корректный период — расчёт появится здесь.</div>'; return; }
    const auto = autoAbsenceHours(A.start, A.end);
    const months = absenceMonths(A.start, A.end);
    if (A.auto !== false) {
      let work = 0, short = 0, off = 0;
      let guard = 0;
      for (let t = parseLocal(`${A.start}T00:00`); t <= parseLocal(`${A.end}T00:00`) && guard++ < 3700; t += DAY) {
        const k = normDay(fmtLocal(t).slice(0, 10)).kind;
        if (k === 'work') work++; else if (k === 'short') short++; else off++;
      }
      const total = Object.values(auto).reduce((s, v) => s + v, 0);
      box.innerHTML = `<div class="calc">
        <div class="calc-row main tight"><span>Из нормы вычтется</span><b>${fmtHours(total)}</b></div>
        ${A.start !== A.end ? `<div class="calc-note" id="af-breakdown">${esc(absenceBreakdown(A.start, A.end))}</div>` : ''}
        ${months.length > 1 ? months.map((mk) => `<div class="calc-row"><span>${monthName(mk)}</span><b>${fmtHours(auto[mk])}</b></div>`).join('') : ''}
        <div class="calc-row"><span>Рабочих дней</span><b>${work + short}${short ? ` (сокращённых: ${short})` : ''}</b></div>
        <div class="calc-row"><span>Выходных и праздников</span><b>${off}</b></div></div>`;
    } else {
      box.innerHTML = `${months.map((mk) => `<div class="field"><label for="af-h-${mk}">${months.length > 1 ? monthName(mk) : 'Количество часов'} <span class="opt">· по календарю ${fmtHours(auto[mk])}</span></label>
        <input class="input" id="af-h-${mk}" data-mk="${mk}" type="number" inputmode="decimal" min="0" step="0.5" value="${esc(A.monthHours?.[mk] ?? auto[mk])}"></div>`).join('')}
        <button type="button" class="link-btn" data-act="abs-auto">${I.calendar} Вернуть автоматический расчёт</button>`;
    }
  }
  render();

  const onAbsField = async (e) => {
    const t = e.target;
    if ((t.id === 'af-start' && A.start === t.value) || (t.id === 'af-end' && A.end === t.value)) return;
    if (t.id === 'af-start') { A.start = t.value; if (A.end && A.end < A.start) { A.end = A.start; $(el, '#af-end').value = A.end; } render(); }
    else if (t.id === 'af-end') { A.end = t.value; render(); }
    else if (t.dataset.mk) { A.monthHours = { ...A.monthHours, [t.dataset.mk]: t.value }; return; }
    else if (t.id === 'af-name') { A.name = t.value; return; }
    else if (t.id === 'med-period') { if (e.type === 'change' && await medChange(e)) renderMed(); return; }
    else return;
    $(el, '[data-error]').innerHTML = '';
  };
  el.addEventListener('input', onAbsField);
  el.addEventListener('change', onAbsField);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) { closeLayer(el); return; }
    if (b.dataset.type) { A.type = b.dataset.type; render(); if (A.type === 'other' && !String(A.name || '').trim()) $(el, '#af-name').focus(); return; }
    if (b.id === 'af-norm') { A.norm = A.norm === false; render(); return; }
    if (b.dataset.act === 'med-toggle') { await medClick('med-toggle', b); renderMed(); return; }
    if (b.dataset.act === 'remind') { openRemind({ what: 'med', date: b.dataset.date }); return; }
    if (b.dataset.act === 'vac-info') { infoDialog({ title: 'Как считаются отпускные', text: 'По статье 139 ТК РФ: заработок за 12 месяцев до месяца отпуска делится на 29,3 дня за каждый полный месяц (неполные месяцы — по отработанным дням), получается средний за день. Он умножается на дни отпуска; праздничные дни в отпуск не входят. Дни и деньги за больничный, учёбу, медкомиссию и прошлые отпуска не учитываются. Считаем по поездкам в CABINA и вашим ставкам — итог по расчёту бухгалтерии.' }); return; }
    if (b.id === 'af-auto') {
      if (A.auto !== false) {
        A.auto = false;
        if (A.start && A.end && A.end >= A.start) {
          const auto = autoAbsenceHours(A.start, A.end);
          A.monthHours = { ...auto, ...Object.fromEntries(Object.entries(A.monthHours || {}).filter(([k]) => k in auto)) };
        }
      } else A.auto = true;
      render(); return;
    }
    const act = b.dataset.act;
    if (act === 'abs-auto') { A.auto = true; render(); }
    else if (act === 'del-abs') {
      const ok = await confirmDialog({ title: 'Удалить отвлечение?', text: 'Норма месяца будет пересчитана без него.' });
      if (!ok) return;
      await deleteAbsence(A.id); closeLayer(el); toast('Отвлечение удалено');
    } else if (act === 'save-abs') {
      const obj = { ...A };
      // «Другое» — своё название (обязательно) и выбор «вычитать из нормы»; у остальных этих полей нет
      if (obj.type === 'other') {
        obj.name = String(obj.name || '').trim().slice(0, ABS_NAME_MAX);
        if (!obj.name) { showError(el, 'Напишите, что это за отвлечение, например «Отгул».'); $(el, '#af-name').focus(); return; }
        obj.norm = obj.norm !== false;
      } else { delete obj.name; delete obj.norm; }
      if (obj.auto !== false) obj.monthHours = {};
      else {
        const months = absenceMonths(obj.start, obj.end);
        obj.monthHours = Object.fromEntries(months.map((mk) => [mk, obj.monthHours?.[mk] === '' ? '' : Number(obj.monthHours?.[mk])]));
      }
      const err = validateAbsence(obj, S.absences);
      if (err) { showError(el, err); return; }
      // на эти дни уже есть поездки — спросить (2.21.5); даты и вид не меняли — не спрашиваем
      if (ABS_CLASH[obj.type] && !(existing && existing.start === obj.start && existing.end === obj.end && existing.type === obj.type)) {
        const trips = absenceTrips(obj, S.trips, nowLocal());
        if (trips.length) {
          const n = trips.length;
          const ok = await confirmDialog({ title: 'Проверьте даты', text: `На эти дни уже ${n === 1 ? `есть поездка: ${tripLabelShort(trips[0])}` : `есть поездки (${n})`}. ${absLabel(obj)} и поездка в одно время — точно так?`, ok: 'Сохранить', cancel: 'Исправить', danger: false });
          if (!ok) return;
        }
      }
      obj.updatedAt = Date.now();
      try { await saveAbsence(obj); } catch { showError(el, 'Не удалось сохранить. Попробуйте ещё раз.'); return; }
      closeLayer(el);
      if (!stay) navigateToMonth(`${obj.start}T00:00`);
      toast(existing ? 'Изменения сохранены' : 'Отвлечение добавлено');
      // прошёл медкомиссию — предложить напомнить о следующей
      if (obj.type === 'medical' && existing?.type !== 'medical' && obj.end === lastMedical()) setTimeout(offerMedReminder, 350);
      // больничный без оплаты дня в настройках — подсказать, что его можно посчитать
      if (obj.type === 'sick' && existing?.type !== 'sick' && !myPay().sickDay) setTimeout(offerSickPay, 350);
      // учёба без среднего за день — подсказать, где его указать
      if (obj.type === 'study' && existing?.type !== 'study' && !studyPayable(myPay())) setTimeout(offerStudyPay, 350);
      if (obj.type === 'donor' && existing?.type !== 'donor' && !studyPayable(myPay())) setTimeout(() => offerStudyPay('donor'), 350);
      if (obj.type === 'biz' && existing?.type !== 'biz' && !studyPayable(myPay())) setTimeout(() => offerStudyPay('biz'), 350);
    }
  });
}

async function offerSickPay() {
  const ok = await confirmDialog({
    title: 'Посчитать оплату больничного?',
    text: 'CABINA добавит больничный в расчёт заработка, если указать, сколько вам начисляют за один день больничного. Это делается в ☰ → «Тарифные ставки и надбавки» → «Больничный».',
    ok: 'Указать', cancel: 'Позже',
  });
  if (ok) openTariffs('pay-sick');
}

// Учёба считается по среднему заработку за час (в обоих режимах)
const studyPayable = (cfg) => cfg.avgHour > 0;

async function offerStudyPay(kind) {
  const ok = await confirmDialog(kind === 'biz' ? {
    title: 'Посчитать оплату командировки?',
    text: 'Дни командировки оплачиваются по среднему заработку (ст. 167 ТК): средний за час × часы этих дней по производственному календарю. Укажите средний за час в ☰ → «Тарифные ставки и надбавки».',
    ok: 'Указать', cancel: 'Позже',
  } : kind === 'donor' ? {
    title: 'Посчитать оплату донорского дня?',
    text: 'Донорский день оплачивается по среднему заработку (ст. 186 ТК): средний за час × часы этого дня по производственному календарю. Укажите средний за час в ☰ → «Тарифные ставки и надбавки».',
    ok: 'Указать', cancel: 'Позже',
  } : {
    title: 'Посчитать оплату учёбы?',
    text: 'Учёба (сессия) оплачивается по среднему заработку за час × часы дней учёбы по производственному календарю. Укажите средний за час в ☰ → «Тарифные ставки и надбавки» — тогда учёба появится в расчёте заработка.',
    ok: 'Указать', cancel: 'Позже',
  });
  if (ok) openTariffs('pay-avg');
}

// =====================================================================
// МАРШРУТ
// =====================================================================
// нормативное время маршрута: минуты, пусто — не показывается
const TN_KEYS = ['accept', 'depart', 'walk'];
// номер поезда у следования пассажиром (2.21.2): только цифры и буквы, до 8 знаков («6501», «012А»)
export const trainNo = (v) => String(v || '').toUpperCase().replace(/[^0-9A-ZА-ЯЁ]/g, '').slice(0, 8);
const mins = (m) => (m < 60 ? `${Math.round(m)}\u00a0мин` : fmtDur(m));
const tnInput = (k, label, ph) => `<div><label for="rf-${k}" class="mini-label">${label}</label><div class="input-unit"><input class="input" id="rf-${k}" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="${ph}"><span>мин</span></div></div>`;

// Нормативное время в поездке: в начале — часы начала приёмки и отправления, в конце — сколько положено
export function startNormsHtml(trip, startMs, nowMs, row) {
  const n = timeNorms(trip);
  if (!n || !(n.accept || n.depart)) return '';
  const dep = startMs + n.depart * MIN;
  return `${n.accept ? row('Начало приёмки', hm(startMs + n.accept * MIN)) : ''}${n.depart ? row(`Отправление${dep > nowMs ? ` <small>через ${mins((dep - nowMs) / MIN)}</small>` : ''}`, hm(dep)) : ''}`;
}
export function endNormsHtml(trip, row) {
  const n = timeNorms(trip);
  if (!n?.walk) return '';
  return row('От окончания сдачи до окончания работы', mins(n.walk));
}

// Участок (до 2.25 — «маршрут»): начало и конец, станции по порядку (свёрнуты, когда добавлены), длина, нормы, нормативное время.
// opts.onSaved(r) — после сохранения (новый участок из окна выбора в поездке).
export function openRouteForm(id, preset, opts = {}) {
  const existing = id ? S.routes.find((r) => r.id === id) : null;
  const used = existing ? S.trips.filter((t) => usesRoute(t, id)).length : 0;
  // станции: у каждой строки своя метка, чтобы переименование дошло до поездок
  let rows = (existing?.stations || preset?.stations || []).map((n) => ({ k: uid(), orig: existing ? n : null, name: n }));
  let stOpen = false;
  const el = openLayer(sheet({
    title: existing ? 'Участок' : 'Новый участок',
    headRight: existing ? `<button class="icon-btn danger" data-act="del-route" aria-label="Удалить участок">${I.trash}</button>` : '',
    body: `
      <div class="field"><label for="rf-from">Начало участка</label><input class="input" id="rf-from" placeholder="Например, Малошуйка" maxlength="60" autocomplete="off"></div>
      <div class="field"><label for="rf-to">Конец участка</label><input class="input" id="rf-to" placeholder="Например, Обозерская" maxlength="60" autocomplete="off"></div>
      <div class="field" id="rf-st"></div>
      <div class="field"><label for="rf-km">Длина участка <span class="opt">· км, необязательно</span></label>
        <div class="input-unit"><input class="input" id="rf-km" type="number" inputmode="decimal" min="0" step="0.1" placeholder="Например, 198"><span>км</span></div>
        <div class="hint" id="rf-km-hint">От начала до конца участка.</div></div>
      <div class="field" id="rf-norms"><div class="label">Для расчёта зарплаты <span class="opt">· необязательно</span></div>
        <div class="two">
          <div><label for="rf-wn" class="mini-label">Норма веса</label><div class="input-unit"><input class="input" id="rf-wn" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="5199"><span>т</span></div></div>
          <div><label for="rf-ln" class="mini-label">Норма длины</label><div class="input-unit"><input class="input" id="rf-ln" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="59"><span>ваг.</span></div></div>
        </div>
        <div class="hint">Поезд тяжелее или длиннее нормы — доплата за тяжёлый поезд.</div></div>
      <div class="field" id="rf-times"><div class="label">Нормативное время <span class="opt">· мин, необязательно</span></div>
        <div class="tn-list">
          ${tnInput('accept', 'От явки до начала приёмки в депо', '30')}
          ${tnInput('depart', 'Всего от явки до отправления', '90')}
          ${tnInput('walk', 'От окончания сдачи до окончания работы', '15')}
        </div></div>
      ${existing ? `<div class="hint">Используется в ${used} ${used % 10 === 1 && used % 100 !== 11 ? 'поездке' : 'поездках'}. Изменение названий обновит все эти поездки.</div>` : ''}
      <div data-error></div>`,
    foot: `<button class="btn btn-primary" data-act="save-route">${I.check} Сохранить</button>`,
  }));
  $(el, '#rf-from').value = existing?.from || preset?.from || '';
  $(el, '#rf-to').value = existing?.to || preset?.to || '';
  const km0 = existing?.distanceKm ?? preset?.distanceKm;
  $(el, '#rf-km').value = km0 != null && km0 !== '' ? String(km0) : '';
  $(el, '#rf-wn').value = existing?.weightNorm ? String(existing.weightNorm) : '';
  $(el, '#rf-ln').value = existing?.lengthNorm ? String(existing.lengthNorm) : '';
  for (const k of TN_KEYS) $(el, `#rf-${k}`).value = existing?.[`${k}Min`] ? String(existing[`${k}Min`]) : '';

  // ---- станции на участке ----
  const endName = (sel, ph) => $(el, sel).value.trim() || ph;
  const named = () => rows.filter((r) => r.name.trim());
  function kmHint() {
    const n = named().length + 1;
    const km = Number($(el, '#rf-km').value.replace(',', '.'));
    const pct = sectionPct(km);
    const text = n > 1 && km > 0
      ? `От начала до конца участка. Перегонов: ${n} — один перегон ≈ ${String(Math.round((km / n) * 10) / 10).replace('.', ',')} км.`
      : 'От начала до конца участка.';
    $(el, '#rf-km-hint').textContent = text + (pct ? ` Доплата 151 — ${pct}% тарифа за часы на локомотиве на этом участке.` : '');
  }
  function renderSt() {
    const box = $(el, '#rf-st');
    const list = named();
    if (!stOpen) {
      box.innerHTML = list.length
        ? `<div class="label">Станции на участке</div>
          <button type="button" class="pick st-sum" data-act="st-open" aria-expanded="false">${I.route}<span class="grow">${list.length + 2} ${plural(list.length + 2, 'станция', 'станции', 'станций')}<span class="pick-sub">${esc([endName('#rf-from', 'Начало'), ...list.map((r) => r.name.trim()), endName('#rf-to', 'Конец')].join(' — '))}</span></span>${I.right}</button>`
        : `<button type="button" class="add-btn" data-act="st-open" id="rf-st-add">${I.plus} Добавить станции на участке</button>
          <div class="hint">Станции между началом и концом — по порядку. Тогда в поездке можно выбрать часть участка.</div>`;
      kmHint();
      return;
    }
    box.innerHTML = `<div class="label">Станции на участке <span class="opt">· по порядку</span></div>
      <div class="st-edit">
        <div class="st-end"><span class="st-dot" aria-hidden="true"></span>${esc(endName('#rf-from', 'Начало участка'))}</div>
        ${rows.map((r, i) => `<div class="st-item" data-k="${esc(r.k)}">
          <span class="st-dot" aria-hidden="true"></span>
          <input class="input" data-st-name value="${esc(r.name)}" maxlength="60" autocomplete="off" placeholder="Станция ${i + 1}" aria-label="Станция ${i + 1}">
          <button type="button" class="icon-btn danger" data-act="st-del" aria-label="Убрать станцию">${small(I.x, 18)}</button>
        </div>`).join('')}
        <div class="st-end"><span class="st-dot" aria-hidden="true"></span>${esc(endName('#rf-to', 'Конец участка'))}</div>
      </div>
      ${rows.length < STATIONS_MAX ? `<button type="button" class="add-btn" data-act="st-add">${I.plus} Станция</button>` : ''}
      <div class="hint">Можно вставить сразу весь список через тире или запятую — он разложится по строкам.</div>
      <button type="button" class="btn btn-plain btn-sm" data-act="st-done">Готово — свернуть</button>`;
    kmHint();
  }
  const rowOf = (t) => rows.find((r) => r.k === t.closest('[data-k]')?.dataset.k);
  const focusRow = (k) => setTimeout(() => el.querySelector(`[data-k="${CSS.escape(k)}"] input`)?.focus(), 0);
  // «Нименга - Шастинский - Поньга» → по строкам (дефис внутри названия без пробелов не делит)
  const SPLIT = /\s+[-–—]\s+|\s*[—–,;\n]\s*/;
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'rf-km') { kmHint(); return; }
    if (!t.hasAttribute('data-st-name')) return;
    const r = rowOf(t);
    if (!r) return;
    if (!SPLIT.test(t.value)) { r.name = t.value; kmHint(); return; }
    const parts = t.value.split(SPLIT).map((x) => x.trim());
    const tail = parts[parts.length - 1] === '';
    const names = parts.filter(Boolean);
    r.name = names.shift() || '';
    const at = rows.indexOf(r) + 1;
    const add = names.map((n) => ({ k: uid(), orig: null, name: n.slice(0, 60) }));
    if (tail) add.push({ k: uid(), orig: null, name: '' });
    rows.splice(at, 0, ...add.slice(0, Math.max(0, STATIONS_MAX - rows.length)));
    renderSt();
    focusRow((add.length ? add[add.length - 1] : r).k);
  });
  el.addEventListener('change', (e) => { if (e.target.id === 'rf-from' || e.target.id === 'rf-to') renderSt(); });
  renderSt();
  if (!existing) setTimeout(() => $(el, '#rf-from').focus(), 250);
  else setTimeout(() => routeNormsTour(el), 450);

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) { closeLayer(el); return; }
    const act = b.dataset.act;
    if (act === 'st-open') {
      stOpen = true;
      if (!rows.length) rows.push({ k: uid(), orig: null, name: '' });
      renderSt();
      if (!named().length) focusRow(rows[0].k);
      return;
    }
    if (act === 'st-add') { const r = { k: uid(), orig: null, name: '' }; rows.push(r); renderSt(); focusRow(r.k); return; }
    if (act === 'st-del') {
      const i = rows.indexOf(rowOf(b));
      if (i < 0) return;
      rows.splice(i, 1);
      renderSt(); return;
    }
    if (act === 'st-done') { rows = rows.filter((r) => r.name.trim()); stOpen = false; renderSt(); return; }
    if (act === 'save-route') {
      const from = $(el, '#rf-from').value.trim();
      const to = $(el, '#rf-to').value.trim();
      if (!from) { showError(el, 'Укажите начало участка.'); return; }
      if (!to) { showError(el, 'Укажите конец участка.'); return; }
      if (sameSt(from, to)) { showError(el, 'Начало и конец участка должны быть разными станциями.'); return; }
      const dup = S.routes.find((r) => r.id !== id && sameSt(r.from, from) && sameSt(r.to, to));
      if (dup) { showError(el, 'Такой участок уже сохранён.'); return; }
      const list = named().map((r) => ({ ...r, name: r.name.trim().replace(/\s+/g, ' ') }));
      const seen = [from, to];
      for (const r of list) {
        if (seen.some((x) => sameSt(x, r.name))) { stOpen = true; renderSt(); showError(el, `Станция «${r.name}» указана дважды.`); return; }
        seen.push(r.name);
      }
      const kmRaw = $(el, '#rf-km').value.trim().replace(',', '.');
      let distanceKm = null;
      if (kmRaw !== '') {
        distanceKm = Number(kmRaw);
        if (!Number.isFinite(distanceKm) || distanceKm < 0) { showError(el, 'Длина должна быть числом не меньше нуля.'); return; }
        if (distanceKm > 20000) { showError(el, 'Проверьте длину — слишком большое значение.'); return; }
        distanceKm = Math.round(distanceKm * 10) / 10;
      }
      // нормы веса и длины участка: целые, пусто — доплаты за тяжёлый поезд нет
      const norm = (sel, max) => {
        const v = $(el, sel).value.trim().replace(/\s/g, '');
        if (v === '') return null;
        const n = Number(v);
        return Number.isInteger(n) && n > 0 && n <= max ? n : NaN;
      };
      const weightNorm = norm('#rf-wn', 20000);
      const lengthNorm = norm('#rf-ln', 1000);
      if (Number.isNaN(weightNorm)) { showError(el, 'Норма веса — целое число тонн, например 5199.'); return; }
      if (Number.isNaN(lengthNorm)) { showError(el, 'Норма длины — целое число условных вагонов, например 59.'); return; }
      const times = {};
      for (const k of TN_KEYS) {
        times[`${k}Min`] = norm(`#rf-${k}`, 600);
        if (Number.isNaN(times[`${k}Min`])) { showError(el, 'Нормативное время — целое число минут, не больше 600.'); return; }
      }
      // переименования доходят до поездок; убранная станция, по которой ездили, — спросить
      const renames = [];
      if (existing && !sameSt(existing.from, from)) renames.push([existing.from, from]);
      if (existing && !sameSt(existing.to, to)) renames.push([existing.to, to]);
      for (const r of list) if (r.orig && r.name !== r.orig) renames.push([r.orig, r.name]);
      if (existing) {
        const keep = [existing.from, existing.to, ...list.map((r) => r.orig).filter(Boolean)];
        const gone = (existing.stations || []).filter((n) => !keep.some((x) => sameSt(x, n)));
        const hit = gone.filter((n) => S.trips.some((t) => legsOf(t).some((l) => l.routeId === id && [l.stFrom, l.stTo].some((x) => sameSt(x, n)))));
        if (hit.length && !(await confirmDialog({ title: 'Убрать станцию?', text: `${hit.join(', ')} — есть в ваших поездках. Они сохранят названия станций, но километры по ним считаться не будут.`, ok: 'Убрать', cancel: 'Отмена' }))) return;
      }
      const { handMin, ...base } = existing || { id: uid(), createdAt: Date.now() }; // сдачу после прибытия больше не храним (2.11.1)
      const r = { ...base, from, to, stations: list.map((x) => x.name), distanceKm, weightNorm, lengthNorm, ...times, updatedAt: Date.now() };
      await saveSection(r, renames);
      closeLayer(el); toast(existing ? 'Участок изменён' : 'Участок сохранён');
      opts.onSaved?.(r);
    } else if (act === 'del-route') {
      const ok = await confirmDialog({ title: 'Удалить участок?', text: used ? 'Поездки по нему сохранят названия станций, но без километров.' : 'Участок будет удалён из списка.' });
      if (!ok) return;
      await deleteRoute(id); closeLayer(el); toast('Участок удалён');
    }
  });
}

// =====================================================================
// ЗАМЕТКА (раздел «Дополнительно»)
// =====================================================================
export function openNoteForm(id, preset = {}) {
  const existing = id ? S.notes.find((n) => n.id === id) : null;
  const types = knownTypes();
  const el = openLayer(sheet({
    title: existing ? 'Заметка' : 'Новая заметка',
    headRight: existing ? `<button class="icon-btn danger" data-act="del-note" aria-label="Удалить заметку">${I.trash}</button>` : '',
    body: `
      <div class="two">
        <div class="field"><label for="nf-type">Тип локомотива</label><input class="input" id="nf-type" list="nf-types" placeholder="2ЭС5К" autocapitalize="characters" autocomplete="off" maxlength="30"></div>
        <div class="field"><label for="nf-num">Номер</label><input class="input" id="nf-num" inputmode="numeric" placeholder="355" autocomplete="off" maxlength="12"></div>
      </div>
      <datalist id="nf-types">${types.map((t) => `<option value="${esc(t)}">`).join('')}</datalist>
      ${types.length ? `<div class="quick">${types.slice(0, 10).map((t) => `<button type="button" class="qchip" data-type="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <div class="field"><label for="nf-text">Заметка</label><textarea class="input" id="nf-text" placeholder="Например: часто ломается" maxlength="1000"></textarea></div>
      ${shareSwitchHtml('nf-share', existing?.shared === true, existing?.id)}
      ${existing ? `<div class="hint">Добавлена ${fmtDate(existing.createdAt)}</div>` : ''}
      <div data-error></div>`,
    foot: `<button class="btn btn-primary" data-act="save-note">${I.check} Сохранить</button>`,
  }));
  $(el, '#nf-type').value = existing?.type || preset.type || '';
  $(el, '#nf-num').value = existing?.number || preset.number || '';
  $(el, '#nf-text').value = existing?.text || '';
  setTimeout(() => $(el, existing || preset.type ? '#nf-text' : '#nf-type').focus(), 250);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-close')) { closeLayer(el); return; }
    if (b.dataset.type) { $(el, '#nf-type').value = b.dataset.type; $(el, '#nf-num').focus(); return; }
    if (b.id === 'nf-share') { await toggleShare(el, 'nf-share', existing?.id); return; }
    if (b.dataset.act === 'save-note') {
      const type = $(el, '#nf-type').value.trim();
      const number = normNum($(el, '#nf-num').value);
      const text = $(el, '#nf-text').value.trim();
      if (!type || !number) { showError(el, 'Укажите тип и номер локомотива.'); return; }
      if (!text) { showError(el, 'Напишите текст заметки.'); return; }
      const shared = el.querySelector('#nf-share')?.getAttribute('aria-checked') === 'true' || (!el.querySelector('#nf-share') && existing?.shared === true);
      if (shared && text.length > NOTE_SHARE_MAX) { showError(el, shareTooLong(text)); return; }
      await saveNote({ ...(existing || { id: uid(), tripId: null, createdAt: Date.now() }), type, number, text, shared, updatedAt: Date.now() });
      closeLayer(el); toast(existing ? 'Заметка изменена' : 'Заметка добавлена');
    } else if (b.dataset.act === 'del-note') {
      const ok = await confirmDialog({ title: 'Удалить заметку?', text: 'Это действие нельзя отменить.' });
      if (!ok) return;
      await deleteNote(id); closeLayer(el); toast('Заметка удалена');
    }
  });
}

// =====================================================================
// ОТВЛЕЧЕНИЯ МЕСЯЦА — список: нажатие — изменить, свайп влево — удалить
// =====================================================================
export function openAbsenceList(y, m) {
  const defaultDate = () => {
    const now = new Date(nowLocal());
    const cur = now.getUTCFullYear() === y && now.getUTCMonth() + 1 === m;
    return cur ? undefined : `${y}-${String(m).padStart(2, '0')}-01`;
  };
  const items = () => monthSummary(y, m, S.trips, S.absences).monthAbs.sort((a, b) => (a.a.start < b.a.start ? -1 : 1));
  const el = openLayer(sheet({
    title: `Отвлечения в ${MONTHS_PREP[m - 1]}`,
    body: '<div class="list" id="al-list"></div><div class="hint">Чтобы удалить отвлечение, проведите по нему пальцем влево.</div>',
    foot: `<button class="btn btn-primary" data-act="al-new">${I.plus} Новое отвлечение</button>`,
  }), { onClose: () => offChange(refresh) });
  const swipe = attachSwipe(el);
  function refresh() {
    const list = items();
    if (!list.length) { closeLayer(el); return; }
    $(el, '#al-list').innerHTML = list.map(({ a, hours }) => {
      const T = ABS_TYPES[a.type] || ABS_TYPES.sick;
      return `<div class="swipe" data-swipe="${esc(a.id)}">
        <button class="swipe-del" data-act="al-del" data-id="${esc(a.id)}" aria-label="Удалить отвлечение" tabindex="-1">${I.trash}<span>Удалить</span></button>
        <button class="abs-row swipe-row" data-act="al-open" data-id="${esc(a.id)}" style="--c:${T.color}">
          <span class="tile">${T.icon}</span>
          <span style="min-width:0"><div class="t1">${esc(absLabel(a))}</div><div class="t2">${dateRange(a.start, a.end)}${absCutsNorm(a) ? '' : ' · из нормы не вычитается'}</div></span>
          <span class="h">${hours > 0 ? `−${fmtHours(hours)}` : '0 ч'}</span></button></div>`;
    }).join('');
  }
  refresh();
  onChange(refresh);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'al-new') openAbsenceForm(null, { defaultDate: defaultDate(), stay: true });
    else if (act === 'al-open') openAbsenceForm(b.dataset.id, { stay: true });
    else if (act === 'al-del') {
      const a = S.absences.find((x) => x.id === b.dataset.id);
      if (!a) return;
      const ok = await confirmDialog({ title: 'Вы действительно хотите удалить отвлечение?', text: `${absLabel(a)}, ${dateRange(a.start, a.end)}`, ok: 'Да', cancel: 'Нет' });
      if (ok) { await deleteAbsence(a.id); toast('Отвлечение удалено'); } else swipe.closeAll();
    }
  });
  return el;
}

// =====================================================================
// Выходной: поправить время окончания руками (2.21, просьба Никиты) — с главной и из профиля.
// Храним только длительность выходного у поездки (dayOffMin): так же, как при выборе «Пойти на выходной».
export const DAYOFF_MAX_MIN = 14 * 24 * 60; // не дольше двух недель после поездки
export function dayOffEditError(endMs, untilMs) {
  if (!Number.isFinite(untilMs)) return 'Укажите дату и время окончания выходного.';
  if (untilMs <= endMs) return 'Выходной заканчивается после окончания поездки.';
  if (untilMs - endMs > DAYOFF_MAX_MIN * MIN) return 'Выходной не может быть дольше двух недель после поездки.';
  return null;
}
export function openDayOffEdit(tripId) {
  const trip = S.trips.find((t) => t.id === tripId);
  if (!trip || trip.restType !== 'home' || isLive(trip)) return null;
  // выходной — длительность dayOffMin; полный отдых (2.21.2) — своё окончание restEndMin, минут после поездки
  const full = trip.homeChoice === 'full' || trip.homeChoice === 'fullOff';
  if (!full && trip.homeChoice !== 'dayOff') return null;
  const end = tripStats(trip).end;
  let until, calc = null;
  if (full) {
    const r = computeHomeRest(trip, trip.homeRest?.ids, S.trips);
    if (r && !r.missing && r.valid) calc = trip.homeChoice === 'full' ? r.fullUntil : r.withDayOffUntil;
    until = restEndOf(trip) ? end + restEndOf(trip) * MIN : calc;
    if (!Number.isFinite(until)) return null;
  } else until = dayOffUntil(end, trip);
  const v = fmtLocal(until);
  const def = dayOffMin();
  const what = full ? 'полный отдых' : 'выходной';
  const reset = full
    ? (restEndOf(trip) && Number.isFinite(calc) ? `<button type="button" class="link-btn" data-act="do-reset">Как по расчёту: до ${esc(whenShort(calc, nowLocal()))}</button>` : '')
    : (trip.dayOffMin && trip.dayOffMin !== def ? `<button type="button" class="link-btn" data-act="do-reset">Как в настройках: ${esc(fmtDur(def, { short: true }))}</button>` : '');
  const el = openLayer(sheet({
    title: full ? 'Окончание полного отдыха' : 'Окончание выходного',
    body: `<p class="hint">Поездка закончилась ${esc(whenShort(end, nowLocal()))}. Если ${what} дали другой длины — поправьте, когда он заканчивается.</p>
      <div class="field">
        <label for="do-d">${full ? 'Отдых до' : 'Выходной до'}</label>
        <div class="dt"><input type="date" id="do-d" class="input" aria-label="Дата окончания" value="${v.slice(0, 10)}"><input type="time" id="do-t" class="input" aria-label="Время окончания" value="${v.slice(11, 16)}"></div>
        <div class="hint" id="do-len"></div>
      </div>
      ${reset}
      <div data-error></div>`,
    foot: `<button class="btn btn-primary" data-act="do-save">${I.check} Сохранить</button>`,
  }));
  const read = () => { const d = $(el, '#do-d').value, t = $(el, '#do-t').value; return d && t ? parseLocal(`${d}T${t}`) : NaN; };
  const err = (u) => { const e = dayOffEditError(end, u); return full && e ? e.replace('Выходной', 'Отдых').replace('выходного', 'отдыха') : e; };
  const show = () => {
    const u = read();
    $(el, '#do-len').textContent = err(u) ? '' : `${full ? 'Отдых' : 'Выходной'} — ${fmtDur((u - end) / MIN, { short: true })}`;
  };
  el.addEventListener('input', show);
  el.addEventListener('change', show);
  show();
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    if (b.hasAttribute('data-close')) { closeLayer(el); return; }
    if (b.dataset.act === 'do-reset') {
      const x = fmtLocal(full ? calc : end + def * MIN);
      $(el, '#do-d').value = x.slice(0, 10); $(el, '#do-t').value = x.slice(11, 16); show();
      return;
    }
    if (b.dataset.act !== 'do-save') return;
    const u = read();
    const bad = err(u);
    if (bad) { showError(el, bad); return; }
    const min = Math.round((u - end) / MIN);
    const fresh = S.trips.find((t) => t.id === tripId);
    if (!fresh) { closeLayer(el); return; }
    const d = { ...JSON.parse(JSON.stringify({ ...fresh, _stats: undefined, _statsAt: undefined })), updatedAt: Date.now() };
    delete d._stats; delete d._statsAt;
    if (!full) d.dayOffMin = min;
    else if (Number.isFinite(calc) && Math.abs(u - calc) < MIN) delete d.restEndMin; // совпало с расчётом — считаем по расчёту
    else d.restEndMin = min;
    try { await saveTrip(d, null); } catch { showError(el, 'Не удалось сохранить. Возможно, на устройстве закончилась память.'); return; }
    closeLayer(el);
    toast(`${full ? 'Отдых' : 'Выходной'} до ${whenShort(u, nowLocal())}`);
  });
  return el;
}
