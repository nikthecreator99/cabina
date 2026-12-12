// Меню ☰ «Настройки работы»: участки (до 2.25 — маршруты), тарифные ставки и надбавки, дома отдыха, междусменный отдых.
import { I, esc, small, pageHead, stepperHtml, openLayer, closeLayer, sheet, toast, confirmDialog, infoDialog, plural, MONTHS_GEN, MONTHS_PREP } from './ui.js';
import { S, nowLocal, saveSettings, deleteRoute, myPay, forgetPayslipBonuses, usesRoute, stationsList } from './store.js';
import { fmtDur, fmtLocal, legsOf } from './calc.js';
import { openRouteForm } from './forms.js';
import { restHouses, dayOffMin } from './rest.js';
import { averageDailyPay, sickPct, PAY_FIELDS, ROLES, payCfg, paySet, currentRate, hasRate, fmtRub } from './pay.js';
import { openDepotShare, openDepotReceive } from './depot.js';
import { careerOf, totalTenure, tenureText } from './career.js';
import { fillFromPayslip } from './tariff-slip.js';
import { normWeek, monthNorm, WEEK_NAME, WEEK_HINT } from './calendar.js';


export const fmtKm = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')} км`;
const todayKey = () => fmtLocal(nowLocal()).slice(0, 10);
const dateText = (k) => `${+k.slice(8, 10)} ${MONTHS_GEN[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;
const numText = (v) => (v === '' || v == null ? '' : String(v).replace('.', ','));
const parseNum = (s) => { const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.'); if (t === '') return ''; const n = Number(t); return Number.isFinite(n) && n >= 0 ? n : NaN; };

// ---------------------------------------------------------------- меню
// Междусменный отдых и выходной свёрнуты: видно значение, по нажатию открывается настройка
const wkOpen = new Set();
export function renderWork() {
  const cfg = payCfg(S.settings.pay, S.profile.role);
  const rate = currentRate(cfg, todayKey());
  const houses = restHouses();
  const r = S.routes.length;
  return `${pageHead('Настройки работы', { back: true })}
    <div class="panel">
      <button class="row" data-act="go" data-page="routes"><span class="ico" style="--c:var(--accent)">${I.route}</span><div class="grow"><div class="t1">Участки</div><div class="t2">${r ? `${r} ${plural(r, 'участок', 'участка', 'участков')}` : 'Участки и станции, по которым вы ездите'}</div></div>${small(I.right, 18)}</button>
      <button class="row" data-act="go" data-page="tariffs"><span class="ico" style="--c:var(--ok)">${I.wallet}</span><div class="grow"><div class="t1">Тарифные ставки и надбавки</div><div class="t2">${hasRate(cfg) ? `${fmtRub(rate, true)} в час${ROLES[cfg.role] ? ` · ${ROLES[cfg.role].toLowerCase()}` : ''}` : 'Ставка не указана — заработок не считается'}</div></div>${small(I.right, 18)}</button>
      <button class="row" data-act="go" data-page="houses"><span class="ico" style="--c:var(--night)">${I.bed2}</span><div class="grow"><div class="t1">Дома отдыха</div><div class="t2">${houses.length ? `${houses.length} ${plural(houses.length, 'дом отдыха', 'дома отдыха', 'домов отдыха')} · минимум ${fmtDur(S.settings.minRest ?? 180, { short: true })}` : 'Минимальный отдых в пункте оборота'}</div></div>${small(I.right, 18)}</button>
      <div class="wk-sec" id="shift-panel">
        <button class="row wk-head" data-act="wk-toggle" data-k="shift" aria-expanded="${wkOpen.has('shift')}" aria-controls="wk-shift"><span class="ico" style="--c:var(--warn)">${I.clock}</span><div class="grow"><div class="t1">Междусменный отдых</div><div class="t2">Минимальный междусменный отдых</div></div><span class="wk-val">${fmtDur(S.settings.minShiftRest ?? 960, { short: true })}</span><span class="chev">${small(I.right, 18)}</span></button>
        ${wkOpen.has('shift') ? `<div id="wk-shift"><div class="row"><div class="grow"><div class="t2">После домашнего отдыха «На очередь» вызвать на явку могут не раньше, чем через это время. Кнопками − и + меняйте по 30 минут.</div></div></div>
        <div class="row" style="justify-content:center">${stepperHtml('min-shift', S.settings.minShiftRest ?? 960, { minus: 'shift-minus', plus: 'shift-plus', fmt: fmtDur })}</div></div>` : ''}
      </div>
      <div class="wk-sec" id="dayoff-panel">
        <button class="row wk-head" data-act="wk-toggle" data-k="dayoff" aria-expanded="${wkOpen.has('dayoff')}" aria-controls="wk-dayoff"><span class="ico" style="--c:var(--ok)">${I.calendar}</span><div class="grow"><div class="t1">Выходной</div><div class="t2">Сколько длится выходной в вашем депо</div></div><span class="wk-val">${fmtDur(dayOffMin(), { short: true })}</span><span class="chev">${small(I.right, 18)}</span></button>
        ${wkOpen.has('dayoff') ? `<div id="wk-dayoff"><div class="row"><div class="grow"><div class="t2"><label for="day-off">Часы выходного.</label> После поездки нажмите «Пойти на выходной» — на главном экране будет видно, когда он закончится.</div></div></div>
        <div class="row"><div class="input-unit grow"><input class="input" id="day-off" inputmode="decimal" autocomplete="off" value="${esc(numText(Math.round(dayOffMin() / 60 * 100) / 100))}" placeholder="Например, 60"><span>ч</span></div></div></div>` : ''}
      </div>
      <button class="row" data-act="depot-share" id="depot-share"><span class="ico" style="--c:var(--accent)">${I.qr}</span><div class="grow"><div class="t1">Поделиться настройками депо</div><div class="t2">Участки, нормы и дома отдыха — коллеге одним QR-кодом</div></div>${small(I.right, 18)}</button>
      <button class="row" data-act="depot-receive" id="depot-receive"><span class="ico" style="--c:var(--ok)">${I.camera}</span><div class="grow"><div class="t1">Получить настройки депо</div><div class="t2">Отсканируйте QR-код коллеги — выберете, что добавить</div></div>${small(I.right, 18)}</button>
    </div>
    <div class="hint">Настройками депо можно поделиться с коллегой: ставки, оклад и поездки не передаются.</div>`;
}

// ---------------------------------------------------------------- участки (до 2.25 — «маршруты»), компактные карточки
export function renderRoutes() {
  const use = new Map();
  // участок после смены локомотива тоже считается: поездка по нему была
  S.trips.forEach((t) => new Set(legsOf(t).map((l) => l.routeId).filter(Boolean)).forEach((id) => use.set(id, (use.get(id) || 0) + 1)));
  const list = [...S.routes].sort((a, b) => (use.get(b.id) || 0) - (use.get(a.id) || 0) || a.from.localeCompare(b.from, 'ru'));
  return `${pageHead('Участки', { back: true })}
    <div class="page-sub">${list.length ? `${list.length} ${plural(list.length, 'сохранённый участок', 'сохранённых участка', 'сохранённых участков')}` : 'Сохраните участки, по которым ездите, — со станциями по порядку'}</div>
    <button class="btn btn-primary" data-act="add-route">${I.plus} Добавить участок</button>
    ${list.length ? `<div class="list">${list.map((r) => {
      const n = use.get(r.id) || 0;
      const st = stationsList(r).length;
      return `<div class="swipe" data-swipe="${esc(r.id)}">
      <button class="swipe-del" data-act="route-del" data-id="${esc(r.id)}" aria-label="Удалить участок" tabindex="-1">${I.trash}<span>Удалить</span></button>
      <div class="route-card swipe-row">
        <button class="route-pts" data-act="route" data-id="${esc(r.id)}" aria-label="Изменить участок ${esc(r.from)} — ${esc(r.to)}">
          <div class="pt"><span>${esc(r.from)}</span><i aria-hidden="true">—</i><span>${esc(r.to)}</span></div>
          <div class="route-meta">${r.distanceKm ? `<span class="km">${fmtKm(r.distanceKm)}</span> · ` : ''}${st > 2 ? `${st} ${plural(st, 'станция', 'станции', 'станций')} · ` : ''}${n ? `${n} ${plural(n, 'поездка', 'поездки', 'поездок')}` : 'Поездок пока нет'}</div>
        </button>
      </div></div>`;
    }).join('')}</div>
    <div class="hint">Нажмите на участок, чтобы добавить станции: тогда в поездке можно выбрать часть участка.</div>`
      : `<div class="empty"><div class="em-ico">${I.route}</div><b>Участков пока нет</b><p>Например: Малошуйка — Обозерская, а внутри — станции по порядку. Участок выбирается первым полем при добавлении поездки.</p></div>`}`;
}

// ---------------------------------------------------------------- тарифные ставки и надбавки
// Набор ставок один (с 2.6): если ставка меняется — человек просто вписывает новую. Надбавка за класс — только машинисту.
const payRole = () => S.profile.role || 'assistant';
// средний за час: поле и переключатель, пояснение — по кнопке «!»
// тестовый режим «оплата по сменам» (2.18): посмотреть, какой была бы зарплата при такой системе
export const SHIFT_INFO = 'Смена начинается с явки из домашнего депо и длится до домашнего отдыха. На каждую явку до 1,5 часа месячной переработки оплачивается в полуторном размере, остальное — в двойном.';
const AVG_INFO = 'Средний заработок за час — зарплата до вычета НДФЛ, делённая на отработанные часы. В этом режиме все рабочие часы умножаются на указанную часовую ставку.';
function openDailyAverage() {
  const el = openLayer(`<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="daily-title">
    <h3 id="daily-title">Средний заработок за день</h3>
    <label for="annual-earned">Заработок за 12 месяцев, ₽</label>
    <input id="annual-earned" class="input" inputmode="decimal" autocomplete="off" placeholder="Например, 1 200 000">
    <output for="annual-earned" aria-live="polite"></output>
    <button class="btn btn-primary" data-close>Готово</button></div>`, { kind: 'dialog' });
  const input = el.querySelector('input');
  const output = el.querySelector('output');
  input.oninput = () => {
    const raw = input.value.replace(/\s/g, '');
    const annual = parseNum(raw);
    output.textContent = raw === '' ? '' : /^\d+(?:[.,]\d{0,2})?$/.test(raw) && Number.isFinite(annual)
      ? `${fmtRub(averageDailyPay(annual), true)} за день` : 'Введите сумму в рублях и копейках';
  };
  input.focus();
}
// Тарифные ставки (2.47, решение Никиты 29.11.2026 по разбору экранов): сверху — «Заполнить по расчётному листку»,
// ниже короткие строки, каждая раскрывается по нажатию (открытые — trOpen; openTariffSection открывает нужную снаружи).
const trOpen = new Set();
const TR_SECS = { 'pay-add': 'add', 'pay-ded': 'ded', 'pay-sick': 'sick', 'pay-sick-help': 'sick', 'pay-avg': 'avg', 'pay-shift': 'shift' };
export function openTariffSection(id) { const k = TR_SECS[String(id || '').replace(/^#/, '')]; if (k) trOpen.add(k); return !!k; }
const rateText = (v) => Number(v).toFixed(2).replace('.', ',');
const pctText = (v) => `${numText(v)}${' '}%`;
export function renderTariffs() {
  const raw = paySet(S.settings.pay, payRole());
  const cfg = myPay();
  const today = todayKey();
  const rates = [...cfg.rates].sort((a, b) => String(b.from || '').localeCompare(String(a.from || '')));
  const cur = currentRate(cfg, today);
  const curFrom = rates.find((r) => !r.from || r.from <= today)?.from;
  const field = (f, hint = f.hint) => {
    const v = raw[f.k];
    const shown = v ?? (f.k === 'bonus' ? cfg.bonus : f.def ?? '');
    return `<div class="pay-field">
      <label for="pf-${f.k}">${esc(f.label)}</label>
      <div class="input-unit"><input class="input" id="pf-${f.k}" data-pf="${f.k}" inputmode="decimal" autocomplete="off" value="${esc(numText(shown))}" placeholder="${f.ph || '0'}"><span>${f.unit}</span></div>
      ${hint ? `<div class="hint">${esc(hint)}</div>` : ''}
      ${f.k === 'bonus' && v != null ? '<button class="btn btn-ghost btn-sm" data-act="bonus-auto">Использовать автоматический процент</button>' : ''}</div>`;
  };
  const fields = PAY_FIELDS.filter((f) => !f.role || f.role === payRole());
  const avg = cfg.mode === 'avg';
  const short = { bonus: 'премия', night: 'ночные', harm: 'вредность', klass: 'класс', rk: 'районный', sn: 'северная', zone: 'зональная', bam: 'бамовская', heavy: 'тяжёлый', solo: 'одно лицо', trip: 'ком. расходы', union: 'профсоюз', pension: 'корп. пенсия', alimony: 'алименты' };
  const sumOf = (list) => list.filter((f) => cfg[f.k] > 0).map((f) => `${short[f.k] || f.label} ${f.unit === '%' ? pctText(cfg[f.k]) : fmtRub(cfg[f.k], true)}`).join(' · ');
  const addFields = fields.filter((f) => !f.deduct && !f.group);
  const dedFields = fields.filter((f) => f.deduct);
  const sec = (id, k, title, sum, body, { forced = false } = {}) => {
    const open = forced || trOpen.has(k);
    return `<div class="panel pay-panel tr-sec${open ? ' open' : ''}" id="${id}">
      ${forced ? `<div class="tr-row tr-row-static"><div class="grow"><div class="t1">${title}</div>${sum ? `<div class="t2">${sum}</div>` : ''}</div></div>`
        : `<button class="tr-row" data-act="tr-sec" data-k="${k}" aria-expanded="${open}"><div class="grow"><div class="t1">${title}</div>${sum ? `<div class="t2">${sum}</div>` : ''}</div><span class="tr-chev">${small(I.right, 18)}</span></button>`}
      ${open ? `<div class="tr-body">${body}</div>` : ''}</div>`;
  };
  // 2.54.5: ставка уже есть — не большая красная кнопка первой, а тихая строка под разделами («Обновить по расчётному листку»)
  const slipInput = '<input type="file" id="tr-slip-file" accept="application/pdf,.pdf,image/*" multiple hidden>';
  const slipRow = avg || !cur ? '' : `<div class="panel tr-slip-row" id="tr-slip"><label class="row"><span class="ico" style="--c:var(--accent)">${I.upload}</span>
      <div class="grow"><div class="t1">Обновить по расчётному листку</div><div class="t2">Ставка, доплаты и удержания — с листка за месяц</div></div>${small(I.right, 18)}${slipInput}</label></div>`;
  const slipCard = avg || cur ? '' : `<div class="panel tr-slip" id="tr-slip">
      <div class="tr-slip-k">Быстрее всего</div>
      <div class="tr-slip-t">Заполнить по расчётному листку</div>
      <div class="hint">Ставка, доплаты и удержания — сами, вы только отметите. Листок читается в телефоне и не сохраняется.</div>
      <label class="btn btn-primary tr-slip-btn">Выбрать PDF или фото листка<input type="file" id="tr-slip-file" accept="application/pdf,.pdf,image/*" multiple hidden></label></div>`;
  const rateBlock = avg ? '' : `<div class="panel pay-panel tr-rate-panel"><div class="pay-field tr-rate">
      <div class="tr-rate-row"><label for="pf-rate" class="grow"><span class="t1">Тарифная ставка</span><span class="t2">${cur && curFrom ? `с ${dateText(curFrom)}` : cur ? 'в листке — «Оклад/Тариф» в шапке' : 'нужна для заработка · в листке — «Оклад/Тариф»'}</span></label>
        <div class="input-unit tr-rate-in"><input class="input" id="pf-rate" inputmode="decimal" autocomplete="off" value="${cur ? esc(rateText(cur)) : ''}" placeholder="0,00"><span>₽/ч</span></div></div>
      ${rates.length > 1 ? `<div class="rate-hist"><div class="mini-label">История ставки</div>${rates.map((r) => `<div class="rate-row"><span>${r.from ? `с ${dateText(r.from)}` : 'раньше'}</span><b>${fmtRub(r.rate, true)}</b><button class="icon-btn danger sm" data-act="rate-del" data-i="${cfg.rates.indexOf(r)}" aria-label="Удалить ставку ${fmtRub(r.rate, true)}">${small(I.trash, 16)}</button></div>`).join('')}</div>` : ''}
    </div></div>`;
  const avgBody = `${fields.filter((f) => f.group === 'avg').map((f) => field(f, '')).join('')}
      <div class="pay-field"><div class="switch-row" id="pay-mode"><div class="grow t1">Считать зарплату по среднему</div>
        <button class="info-btn" data-act="avg-info" aria-label="Что такое средний заработок">${I.excl}</button>
        <button class="switch" role="switch" data-act="pay-mode" aria-checked="${avg}" aria-label="Считать зарплату по среднему"></button></div></div>
      <div class="pay-field switch-row">
        <button class="btn btn-ghost btn-sm" data-act="daily-average">Рассчитать средний за день</button>
        <button class="info-btn" data-act="daily-formula" aria-label="Формула среднего заработка за день">?</button></div>`;
  const avgSec = sec('pay-avg', 'avg', avg ? 'Зарплата считается по среднему' : 'Средний заработок за час',
    cfg.avgHour > 0 ? `${fmtRub(cfg.avgHour, true)} в час` : avg ? 'впишите средний за час' : 'не указан', avgBody, { forced: avg });
  const bonusSlips = S.bonusRecords.length ? `<div class="pay-field">
      <div class="t1">Премия по расчётным листкам</div>
      <div class="hint">${cfg.bonusEstimate != null ? 'Средний процент — ' + numText(cfg.bonusEstimate) + '%.' : 'Для оценки нужны строки обычной премии и база за месяц, за который её начислили.'} На устройстве сохранены только месячные итоги для расчёта.</div>
      <button class="btn btn-ghost btn-sm" data-act="bonus-forget">Удалить данные о премии из листков</button></div>` : '';
  return `${pageHead('Ставки и надбавки', { back: true })}
    ${slipCard}
    <div class="tr-group">
    ${avg ? avgSec : ''}
    ${rateBlock}
    ${avg ? '' : sec('pay-add', 'add', 'Надбавки и доплаты', sumOf(addFields) || 'не указаны', addFields.map((f) => field(f)).join('') + bonusSlips)}
    ${sec('pay-ded', 'ded', 'Удержания', sumOf(dedFields) ? `НДФЛ 13 % · ${sumOf(dedFields)}` : 'НДФЛ 13 % · другие не указаны',
      dedFields.map((f) => field(f)).join('') + '<div class="pay-field"><div class="hint">НДФЛ 13% вычитается всегда.</div></div>')}
    ${sec('pay-sick', 'sick', 'Больничный', cfg.sickDay > 0 ? `день — ${fmtRub(cfg.sickDay, true)}` : 'оплата дня не указана — больничный не считается',
      fields.filter((f) => f.group === 'sick').map((f) => field(f)).join('') + '<div class="pay-field"><div class="hint">Тогда в квитке появится строка «Больничный»: число дней больничного в месяце × оплата одного дня. НДФЛ с неё тоже вычитается.</div></div>' + sickHelpHtml())}
    ${avg ? '' : avgSec}
    ${avg ? '' : sec('pay-shift', 'shift', 'Проверка: оплата по сменам', cfg.shiftTest ? 'включена — расчёт с пометкой «тест»' : 'выключена', `<div class="pay-field">
      <div class="switch-row"><div class="grow t1">Тестовый режим: оплата по сменам</div>
        <button class="switch" role="switch" data-act="pay-shift" aria-checked="${cfg.shiftTest}" aria-label="Тестовый режим: оплата по сменам"></button></div>
      <div class="hint">${esc(SHIFT_INFO)} ${cfg.shiftTest ? (cfg.homeShifts.home ? 'Домашняя станция — ' + esc(cfg.homeShifts.home) + '.' : 'Отметьте домашний отдых три раза подряд на одной станции. До подтверждения действует обычный расчёт.') : ''}</div></div>`)}
    </div>
    ${weekHtml()}
    ${slipRow}
    <div class="notice">${I.info}<div><b>Расчёт ориентировочный, итог — по вашему расчётному листку.</b> Пустые поля и нули в расчёт не попадают. Ставки хранятся только в этом телефоне.</div></div>`;
}

// Норма часов — тот же выбор, что в «Календаре и часовом поясе» (2.55.1, просьба Никиты 12.12.2026)
function weekHtml() {
  const t = new Date(nowLocal());
  const y = t.getUTCFullYear(), m = t.getUTCMonth() + 1;
  const w = normWeek();
  return `<div class="group tr-week" id="tr-week"><div class="group-title">Норма часов и отвлечения</div>
    <div class="seg" id="tr-week-seg">${[5, 6].map((v) => `<button data-act="norm-week" data-v="${v}" aria-pressed="${w === v}">${WEEK_NAME[v]}</button>`).join('')}</div>
    <p class="hint">В ${MONTHS_PREP[m - 1]} — ${monthNorm(y, m).hours} ч. ${WEEK_HINT[w]}</p></div>`;
}

// Подсказка «как узнать оплату дня» (2.45.5, просьба Никиты): проценты по стажу, кто платит, уход за ребёнком
function sickHelpHtml() {
  let t = null;
  try { t = totalTenure(careerOf()); } catch { t = null; }
  const pct = sickPct(t);
  return `<div class="pay-field sick-help" id="pay-sick-help"><div class="t1">Как посчитать оплату дня</div>
    <div class="hint">День больничного — это средний заработок за день × процент по страховому стажу: <b>8 лет и больше — 100 %</b>, 5–8 лет — 80 %, меньше 5 лет — 60 %.
    Средний за день — заработок за два прошлых года ÷ 730 (не больше предела, который устанавливает государство).
    Первые 3 дня своей болезни платит работодатель, остальные — Социальный фонд.
    Уход за ребёнком до 8 лет — 100 % при любом стаже; за ребёнком старше 8 лет дома — первые 10 дней по стажу, дальше 50 %.</div>
    ${pct ? `<div class="hint">По стажу из «Карьеры» (${esc(tenureText(t))}) — <b>${pct} %</b>. Страховой стаж считается по всей работе, не только на железной дороге, — проверьте в Госуслугах.</div>` : ''}
    <div class="hint">Точную сумму смотрите в расчётном листке или в уведомлении Социального фонда.</div></div>`;
}

// всё пишется в один набор main; прежние наборы по должностям не трогаем
function savePaySet(patch) {
  const pay = { ...(S.settings.pay || {}) };
  pay.main = { ...paySet(pay, payRole()), ...patch };
  return saveSettings({ pay });
}

// Новая ставка: спросить, с какого числа она действует. Возвращает { from } | { fix: true } | null
function askRateDate(rate, current) {
  return new Promise((resolve) => {
    let result = null;
    const now = todayKey();
    const def = `${now.slice(0, 7)}-01`;
    const el = openLayer(`<form class="dialog" role="dialog" aria-modal="true" aria-label="С какого числа новая ставка">
      <h3>С какого числа ставка ${esc(fmtRub(rate, true))}?</h3>
      <p>Месяцы до этой даты останутся по старой ставке ${esc(fmtRub(current, true))} и не пересчитаются.</p>
      <input type="date" class="input" id="rate-from" value="${def}" required>
      <button type="button" class="link-btn" data-act="rate-fix">Это исправление ошибки — заменить старую ставку</button>
      <div class="btns"><button type="button" class="btn btn-plain btn-sm" data-act="no">Отмена</button>
      <button type="submit" class="btn btn-primary btn-sm">Сохранить</button></div></form>`,
    { kind: 'dialog', onClose: () => resolve(result) });
    el.querySelector('[data-act=no]').onclick = () => closeLayer(el);
    el.querySelector('[data-act=rate-fix]').onclick = () => { result = { fix: true }; closeLayer(el); };
    el.querySelector('form').onsubmit = (e) => {
      e.preventDefault();
      const v = el.querySelector('#rate-from').value;
      if (!v) return;
      result = { from: v }; closeLayer(el);
    };
  });
}

async function changeRate(input) {
  const cfg = payCfg(S.settings.pay, payRole());
  const v = parseNum(input.value);
  const cur = currentRate(cfg, todayKey());
  if (v === '' || Number.isNaN(v) || v === 0) {
    if (v !== '' && v !== 0) toast('Ставка — это число, например 250,00', { error: true });
    input.value = cur ? rateText(cur) : '';
    return;
  }
  if (v > 100000) { toast('Проверьте ставку — слишком большое значение', { error: true }); input.value = cur ? rateText(cur) : ''; return; }
  const rate = Math.round(v * 100) / 100;
  if (rate === cur) { input.value = rateText(cur); return; }
  let rates = [...cfg.rates];
  if (!rates.length) rates = [{ from: null, rate }];
  else {
    const ans = await askRateDate(rate, cur);
    if (!ans) { input.value = rateText(cur); return; }
    if (ans.fix) {
      // заменить ставку, которая действует сегодня
      const today = todayKey();
      const sorted = [...rates].sort((a, b) => String(a.from || '').localeCompare(String(b.from || '')));
      let idx = 0;
      sorted.forEach((r, i) => { if (!r.from || r.from <= today) idx = i; });
      const target = sorted[idx];
      rates = rates.map((r) => (r === target ? { ...r, rate } : r));
    } else {
      rates = rates.filter((r) => r.from !== ans.from);
      rates.push({ from: ans.from, rate });
    }
  }
  await savePaySet({ rates });
  toast('Ставка сохранена');
}

// ---------------------------------------------------------------- дома отдыха
export function renderHouses() {
  const houses = restHouses();
  const gen = S.settings.minRest;
  return `${pageHead('Дома отдыха', { back: true })}
    <div class="panel" id="rest-panel">
      <div class="row"><span class="ico" style="--c:var(--ok)">${I.bed2}</span><div class="grow"><div class="t1">Минимальный отдых в пункте оборота</div><div class="t2">Отдых — не меньше половины рабочего времени и не меньше этого значения (по приказу № 339 — от 3 ч). Для домов отдыха без своего.</div></div></div>
      <div class="row" style="justify-content:center">${stepperHtml('min-rest', gen, { minus: 'rest-minus', plus: 'rest-plus', fmt: fmtDur })}</div>
    </div>
    <div class="group-title">Ваши дома отдыха</div>
    ${houses.length ? `<div class="panel">${houses.map((h) => `<button class="row" data-act="house" data-key="${esc(h.key)}">
        <span class="ico" style="--c:var(--night)">${I.home2}</span>
        <div class="grow"><div class="t1">${esc(h.name)}</div><div class="t2">${h.count ? `Отдыхали ${h.count} ${plural(h.count, 'раз', 'раза', 'раз')}` : 'Конец участка'}</div></div>
        <span class="house-min ${h.minRest != null ? 'own' : ''}">${h.minRest != null ? '' : 'мин. '}${fmtDur(h.minRest ?? gen, { short: true })}</span>${small(I.right, 18)}</button>`).join('')}</div>
      <div class="hint">Дом отдыха — станция прибытия поездки с отдыхом в пункте оборота. Список собирается сам из ваших поездок и участков.</div>`
      : `<div class="empty"><div class="em-ico">${I.home2}</div><b>Домов отдыха пока нет</b><p>Они появятся сами: дом отдыха — станция прибытия поездки, после которой вы отдыхаете в пункте оборота. Например, поездка «Малошуйка → Сумский Посад» даст дом отдыха «Сумский Посад».</p></div>`}`;
}

function openHouse(key) {
  const h = restHouses().find((x) => x.key === key);
  if (!h) return;
  const get = () => S.settings.houses?.[key]?.minRest ?? null;
  const el = openLayer(sheet({
    title: h.name, back: true,
    body: `<div class="hint">Минимальный отдых в этом доме отдыха. Отдых = больше из 50% рабочего времени и этого значения.</div>
      <div class="row" style="justify-content:center" id="hs-box"></div>
      <button class="btn btn-plain btn-sm" data-act="hs-reset">Как общий (${fmtDur(S.settings.minRest, { short: true })})</button>`,
  }));
  const draw = () => {
    const v = get() ?? S.settings.minRest;
    el.querySelector('#hs-box').innerHTML = stepperHtml('hs-val', v, { minus: 'hs-minus', plus: 'hs-plus', fmt: fmtDur });
    el.querySelector('[data-act=hs-reset]').hidden = get() == null;
  };
  draw();
  const save = async (minRest) => {
    const houses = { ...(S.settings.houses || {}) };
    if (minRest == null) delete houses[key]; else houses[key] = { name: h.name, minRest };
    const saving = saveSettings({ houses }); // S.settings меняется сразу — показываем новое значение, не дожидаясь записи
    draw();
    await saving;
  };
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const v = get() ?? S.settings.minRest;
    if (b.dataset.act === 'hs-minus' && v > 0) await save(Math.max(0, v - 30));
    else if (b.dataset.act === 'hs-plus' && v < 24 * 60) await save(v + 30);
    else if (b.dataset.act === 'hs-reset') { await save(null); toast('Используется общий минимум'); }
  });
}

// ---------------------------------------------------------------- действия
export async function workClick(act, b, ctx) {
  switch (act) {
    case 'tr-sec': { const k = b.dataset.k; if (trOpen.has(k)) trOpen.delete(k); else trOpen.add(k); ctx.rerender(); if (trOpen.has(k)) document.querySelector(`.tr-sec [data-k="${k}"]`)?.closest('.tr-sec')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return true; }
    case 'bonus-auto': await savePaySet({ bonus: null }); return true;
    case 'bonus-forget':
      if (await confirmDialog({ title: 'Удалить данные о премии?', text: 'Месячные итоги из листков будут удалены с устройства. Процент премии вернётся к настройке тарифа.', ok: 'Удалить' })) {
        await forgetPayslipBonuses();
        toast('Данные о премии удалены');
      }
      return true;
    case 'shift-minus': { const v = S.settings.minShiftRest ?? 960; if (v > 0) await saveSettings({ minShiftRest: Math.max(0, v - 30) }); return true; }
    case 'shift-plus': { const v = S.settings.minShiftRest ?? 960; if (v < 48 * 60) await saveSettings({ minShiftRest: v + 30 }); return true; }
    case 'rest-minus': if (S.settings.minRest > 0) await saveSettings({ minRest: Math.max(0, S.settings.minRest - 30) }); return true;
    case 'rest-plus': if (S.settings.minRest < 24 * 60) await saveSettings({ minRest: S.settings.minRest + 30 }); return true;
    case 'wk-toggle': { const k = b.dataset.k; if (wkOpen.has(k)) wkOpen.delete(k); else wkOpen.add(k); ctx.rerender(); if (wkOpen.has(k)) document.getElementById(k === 'dayoff' ? 'day-off' : 'min-shift')?.closest('.wk-sec')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return true; }
    case 'house': openHouse(b.dataset.key); return true;
    case 'depot-share': openDepotShare(); return true;
    case 'depot-receive': openDepotReceive(); return true;
    case 'add-route': openRouteForm(); return true;
    case 'route': openRouteForm(b.dataset.id); return true;
    case 'route-del': {
      const r = S.routes.find((x) => x.id === b.dataset.id);
      if (!r) return true;
      const used = S.trips.filter((t) => usesRoute(t, r.id)).length;
      const ok = await confirmDialog({ title: 'Вы действительно хотите удалить участок?', text: `${r.from} — ${r.to}${used ? '. Поездки по нему сохранят названия станций, но без километров.' : ''}`, ok: 'Да', cancel: 'Нет' });
      if (ok) { await deleteRoute(r.id); toast('Участок удалён'); } else ctx.closeSwipes();
      return true;
    }
    case 'daily-average': openDailyAverage(); return true;
    case 'daily-formula': infoDialog({ title: 'Как считается средний за день', text: 'Заработок за 12 месяцев ÷ 12 ÷ 29,3. Это оценка за день для 12 полностью отработанных месяцев. Часовая ставка для оплаты поездок задаётся отдельно.' }); return true;
    case 'avg-info': infoDialog({ title: 'Средний заработок за час', text: AVG_INFO }); return true;
    case 'pay-mode': {
      const m = b.getAttribute('aria-checked') === 'true' ? 'tariff' : 'avg';
      await savePaySet({ mode: m });
      toast(m === 'avg' ? (myPay().avgHour > 0 ? 'Заработок считается по среднему' : 'Впишите средний заработок за час') : 'Заработок считается по тарифной ставке');
      return true;
    }
    case 'pay-shift': {
      const on = b.getAttribute('aria-checked') !== 'true';
      await savePaySet({ shiftTest: on });
      toast(on ? 'Тестовый режим: зарплата считается по сменам' : 'Зарплата снова считается как обычно');
      return true;
    }
    case 'rate-del': {
      const cfg = payCfg(S.settings.pay, payRole());
      const r = cfg.rates[+b.dataset.i];
      if (!r) return true;
      const ok = await confirmDialog({ title: 'Удалить ставку из истории?', text: `${fmtRub(r.rate, true)}${r.from ? ` с ${dateText(r.from)}` : ''}. Эти месяцы будут посчитаны по соседней ставке.` });
      if (ok) {
        const rates = cfg.rates.filter((x) => x !== r);
        if (rates.length && !rates.some((x) => !x.from)) {
          // самая ранняя оставшаяся ставка действует и для всех более ранних дат
          const first = [...rates].sort((a, c) => a.from.localeCompare(c.from))[0];
          first.from = null;
        }
        await savePaySet({ rates });
        toast('Ставка удалена');
      }
      return true;
    }
    default: return false;
  }
}

export async function workChange(e) {
  const t = e.target;
  if (t.id === 'day-off') {
    const v = parseNum(t.value);
    if (v === '' || Number.isNaN(v) || v < 1 || v > 336) {
      toast('Укажите выходной в часах — от 1 до 336, например 60', { error: true });
      t.value = numText(Math.round(dayOffMin() / 60 * 100) / 100);
      return true;
    }
    await saveSettings({ dayOffMin: Math.round(v * 60) });
    toast(`Выходной: ${fmtDur(Math.round(v * 60), { short: true })}`);
    return true;
  }
  if (t.id === 'pf-rate') { await changeRate(t); return true; }
  if (t.id === 'tr-slip-file') { const files = [...(t.files || [])]; t.value = ''; if (files.length) await fillFromPayslip(files); return true; }
  if (t.dataset.pf) {
    const v = parseNum(t.value);
    if (Number.isNaN(v)) { toast('Введите число, например 12 или 12,5', { error: true }); return true; }
    const pf = PAY_FIELDS.find((f) => f.k === t.dataset.pf);
    if (v !== '' && pf?.max && v > pf.max) { toast(`${pf.label}: не больше ${pf.max}${pf.unit}`, { error: true }); return true; }
    if (v !== '' && v > (pf?.unit === '%' ? 300 : 100000)) { toast('Проверьте значение — слишком большое', { error: true }); return true; }
    await savePaySet({ [t.dataset.pf]: v === '' ? '' : v });
    return true;
  }
  return false;
}


