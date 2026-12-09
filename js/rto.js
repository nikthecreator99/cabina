// «Режим труда и отдыха» (2.47, решение Никиты 29.11.2026 по разбору экранов): сверка записанных поездок с приказом
// Минтранса № 339 от 11.10.2021 (особенности режима рабочего времени и времени отдыха локомотивных бригад).
// Только расчёт, без экрана: считается в телефоне по поездкам человека и никуда не уходит.
// Это справка, а не юридическое заключение: в депо минимумы бывают выше (по согласованию с профсоюзом),
// а часть исключений (пригородные бригады, сменная работа) по записям не видна.
//
// Что проверяем:
//  • cont — непрерывная работа больше 12 ч (п. 16); возвращение в депо пассажиром в конце поездки в неё не входит (п. 17);
//  • turn — отдых в пункте оборота меньше половины работы или меньше 3 ч (п. 45), только перерыв ≤ 48 ч;
//  • home — домашний (междусменный) отдых меньше 16 ч (п. 43);
//  • night — работа с 0 до 5 ч больше двух календарных дней подряд (п. 19);
//  • week — в неделе (пн–вс) нет непрерывного отдыха 42 ч (п. 40).
import { parseLocal, fmtLocal, MIN, DAY } from './calc.js';

export const RTO_CONT_MAX = 12 * 60;   // п. 16
export const RTO_TURN_MIN = 3 * 60;    // п. 45
export const RTO_HOME_MIN = 16 * 60;   // п. 43
export const RTO_WEEK_MIN = 42 * 60;   // п. 40
export const RTO_NIGHT_RUN = 3;        // п. 19: «более двух календарных дней подряд»
const TURN_GAP_MAX = 48 * 60;          // дальше — уже не оборот, а что-то другое (как в расчёте переотдыха)

export const RTO_RULES = [
  { k: 'cont', short: 'непрерывная работа', title: 'Непрерывная работа больше 12 ч', p: 'п. 16',
    text: 'Непрерывная работа локомотивной бригады — не больше 12 часов (с её согласия). Время, когда бригада возвращается в своё депо пассажиром в конце поездки, сюда не входит (п. 17).' },
  { k: 'turn', short: 'отдых в обороте', title: 'Отдых в обороте меньше половины работы или 3 ч', p: 'п. 45',
    text: 'Отдых в пункте оборота — не меньше половины отработанного перед ним времени и не меньше 3 часов. В депо минимум бывает больше — он в ☰ → «Дома отдыха».' },
  { k: 'home', short: 'домашний отдых', title: 'Домашний отдых меньше 16 ч', p: 'п. 43',
    text: 'Междусменный отдых дома — не меньше 16 часов (у пригородных и сменных бригад бывает 12). Считаем от окончания поездки до явки на следующую.' },
  { k: 'night', short: 'ночи подряд', title: 'Ночью (0–5 ч) больше двух дней подряд', p: 'п. 19',
    text: 'Работать в ночное время с 0 до 5 часов больше двух календарных дней подряд нельзя. Считаем дни, когда часть поездки пришлась на это время.' },
  { k: 'week', short: 'еженедельный отдых', title: 'Еженедельный отдых меньше 42 ч', p: 'п. 40',
    text: 'Каждую неделю — непрерывный отдых не меньше 42 часов. Смотрим недели с понедельника по воскресенье, которые уже закончились.' },
];

const keyOf = (ms) => fmtLocal(ms).slice(0, 10);
const isTrip = (t) => t && t.start && t.end; // только законченные поездки

// Сколько непрерывной работы было в поездке: рабочие часы без возвращения пассажиром в конце (п. 17).
// Возвращение — последнее следование пассажиром, после которого на локомотив не садились: начинается не раньше
// последней смены локомотива и кончается не раньше чем за 3 ч до окончания работы.
export function continuousMin(t, st) {
  if (!st || !Number.isFinite(st.start) || !Number.isFinite(st.end)) return 0;
  const work = st.work || 0;
  const pass = (t.passenger || []).map((p) => [parseLocal(p.start), parseLocal(p.end || t.end)])
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s).sort((a, b) => a[0] - b[0]);
  const last = pass.at(-1);
  if (!last) return work;
  const lastLeg = Math.max(st.start, ...(t.legs || []).map((l) => parseLocal(l.start)).filter(Number.isFinite));
  if (last[0] < lastLeg || st.end - last[1] > 3 * 60 * MIN) return work;
  const back = (Math.min(last[1], st.end) - Math.max(last[0], st.start)) / MIN;
  return Math.max(0, work - Math.max(0, back));
}

// Главная проверка. trips — все поездки человека (нужны и соседние для перерывов), statsOf — расчёт поездки,
// keys — месяцы периода ('YYYY-MM'), now — «сейчас» (настенное время, мс).
export function rtoCheck(trips, statsOf, { keys, now }) {
  const inPeriod = (ms) => keys.has(fmtLocal(ms).slice(0, 7));
  const list = (trips || []).filter(isTrip).map((t) => ({ t, st: statsOf(t) }))
    .filter((x) => Number.isFinite(x.st.start) && Number.isFinite(x.st.end) && x.st.end <= now)
    .sort((a, b) => a.st.start - b.st.start);
  // явки, в том числе у поездки «в пути»: до неё тоже был отдых
  const starts = (trips || []).filter((t) => t && t.start).map((t) => parseLocal(t.start)).filter((ms) => Number.isFinite(ms) && ms <= now).sort((a, b) => a - b);
  const nextStart = (end) => starts.find((s) => s >= end);
  const R = { cont: [], turn: [], home: [], night: [], week: [], trips: 0 };

  for (const { t, st } of list) {
    if (!inPeriod(st.start)) continue;
    R.trips++;
    const cont = continuousMin(t, st);
    if (cont > RTO_CONT_MAX) R.cont.push({ at: st.start, min: cont, over: cont - RTO_CONT_MAX });
    const next = nextStart(st.end);
    if (next == null) continue;
    const gap = (next - st.end) / MIN;
    if (t.restType === 'turnaround' && gap <= TURN_GAP_MAX) {
      const need = Math.max(Math.round(st.work / 2), RTO_TURN_MIN);
      if (gap < need) R.turn.push({ at: st.end, min: gap, need });
    } else if (t.restType === 'home' && gap < RTO_HOME_MIN) {
      R.home.push({ at: st.end, min: gap, need: RTO_HOME_MIN });
    }
  }

  // ночи: календарные дни, когда работа задела 0–5 ч
  const nights = new Set();
  for (const { st } of list) {
    for (const [s, e] of st.intervals || []) {
      for (let d = Math.floor(s / DAY) * DAY; d < e; d += DAY) if (s < d + 5 * 60 * MIN && e > d) nights.add(keyOf(d));
    }
  }
  const sorted = [...nights].sort();
  let run = [];
  const flush = () => { if (run.length >= RTO_NIGHT_RUN && run.some((k) => keys.has(k.slice(0, 7)))) R.night.push({ at: parseLocal(`${run[0]}T00:00`), days: run.length, from: run[0], to: run.at(-1) }); run = []; };
  for (const k of sorted) {
    if (run.length && parseLocal(`${k}T00:00`) - parseLocal(`${run.at(-1)}T00:00`) !== DAY) flush();
    run.push(k);
  }
  flush();

  // недели: самый долгий перерыв между поездками, задевший неделю (перерыв до первой записанной поездки не знаем — он «бесконечный»)
  const iv = [];
  for (const { st } of list) for (const x of st.intervals || []) iv.push([...x]);
  iv.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const x of iv) { const l = merged.at(-1); if (l && x[0] <= l[1]) l[1] = Math.max(l[1], x[1]); else merged.push(x); }
  if (merged.length) {
    const gaps = [[-Infinity, merged[0][0]]];
    for (let i = 1; i < merged.length; i++) gaps.push([merged[i - 1][1], merged[i][0]]);
    gaps.push([merged.at(-1)[1], Infinity]);
    const first = merged[0][0];
    const d0 = new Date(first);
    let wk = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate()) - ((d0.getUTCDay() + 6) % 7) * DAY; // понедельник
    for (let g = 0; g < 600 && wk + 7 * DAY <= now; g++, wk += 7 * DAY) {
      const we = wk + 7 * DAY;
      if (!keys.has(fmtLocal(we - DAY).slice(0, 7))) continue; // неделя — в месяце своего воскресенья
      if (!merged.some(([s, e]) => s < we && e > wk)) continue; // поездок в неделе нет — отдых был
      let best = 0;
      for (const [s, e] of gaps) if (s < we && e > wk) best = Math.max(best, (e - s) / MIN);
      if (best < RTO_WEEK_MIN) R.week.push({ at: wk, to: we - DAY, min: best });
    }
  }
  return R;
}
