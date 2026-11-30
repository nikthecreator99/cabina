// Тексты подсказок первого запуска. С 2.19.3 — только то, что нельзя увидеть или угадать самому:
// скрытые жесты (свайп, долгое нажатие, переворот телефона), правила расчёта и сохранность данных.
// Очевидные кнопки и поля не объясняем. Простым языком, по одному действию на шаг.
// Если смысл подсказки изменился — меняется её id, чтобы она показалась снова.
import { runTour, tourDone, tourActive, markTourDone, tourSeenBefore } from './tour.js';

const q = (root, sel) => () => (root || document).querySelector(sel);
const nudge = (el) => { el.classList.add('nudge'); setTimeout(() => el.classList.remove('nudge'), 3800); };

// 2.49.1 (Никита: «подсказки должны показывать то, ради чего качают приложение»): настройки работы (участки и ставка),
// карточка месяца и новая поездка. Кто видел прежнюю подсказку главной (home2) — главную уже знает.
export function homeTour() {
  if (tourSeenBefore('home2')) { markTourDone('home3'); return; }
  runTour('home3', [
    { target: '[data-page=work]', title: 'Сначала — настройки работы', text: 'Здесь <b>участки</b> и <b>тарифная ставка</b>. С ними CABINA считает километры, доплаты и заработок.' },
    { target: '.hero', title: 'Ваш месяц', text: 'Часы, норма и заработок на руки. <b>Нажмите на карточку</b> — статистика.' },
    { target: '[data-act=add-trip]', title: 'Новая поездка', text: 'Явка, конец работы, участок — часы, ночные и отдых посчитаются сами.' },
  ]);
}

export function swipeTour() {
  runTour('swipe', [
    { target: '.swipe', title: 'Ваша поездка', text: '<b>Нажмите</b> на поездку, чтобы посмотреть или изменить её.<br>Чтобы <b>удалить</b> — проведите по ней пальцем <b>влево</b> и нажмите красную кнопку.', onShow: nudge },
  ]);
}

// Поездки напарнику (2.19): удержать палец на поездке. С 2.49.1 (просьба Никиты) — обязательно и с напоминанием
// раз в месяц: «А вы знали…?». Отправил поездки сам — следующее напоминание через месяц после этого (tourUsed в app.js).
export const SHARE_EVERY = 30;
const holdDemo = (el) => { el.classList.add('hold-demo'); setTimeout(() => el.classList.remove('hold-demo'), 6000); };
export function shareTour() {
  const again = tourSeenBefore('shareTrips');
  runTour('shareTrips', [
    { target: '.swipe', title: again ? 'А вы знали?' : 'Поделиться с напарником', text: `${again ? 'Поездкой можно поделиться с напарником. ' : ''}<b>Удержите палец</b> на поездке, отметьте нужные и нажмите <b>«Поделиться»</b> — напарник получит их по QR-коду. <b>Заработок он не увидит.</b>`, onShow: holdDemo },
  ], { every: SHARE_EVERY });
}

// 2.49.1 (Никита: «глупо показывать про выходной, а про ставки и участки — нет»): только то, что ещё не заполнено
export function workTour({ routes = false, rate = false } = {}) {
  const steps = [
    !routes && { target: '[data-page=routes]', title: 'Участки', text: 'Добавьте участки, по которым ездите: станции и километры. Быстрее — <b>по QR-коду</b> коллеги внизу этого экрана.' },
    !rate && { target: '[data-page=tariffs]', title: 'Тарифная ставка', text: 'Без неё CABINA не считает заработок. Можно <b>по фото расчётного листка</b>.' },
  ].filter(Boolean);
  if (!steps.length) { markTourDone('work4'); return; }
  runTour('work4', steps);
}

// 2.25: выбор участка в поездке — стрелка открывает станции участка (без подсказки её легко не заметить)
export function sectionPickTour(el) {
  runTour('sectionPick', [
    { target: q(el, '.sec-more'), title: 'Станции участка', text: 'Ехали не весь участок? <b>Нажмите стрелку</b> и выберите две станции: откуда и куда.' },
  ]);
}

export function tariffsTour() {
  runTour('tariffs', [
    { target: () => document.querySelector('#pf-rate')?.closest('.pay-field'), title: 'Тарифная ставка', text: 'Возьмите её из квитка («Оклад/Тариф»). Когда ставка изменится, приложение спросит, <b>с какого числа</b> — старые месяцы не пересчитаются.' },
  ]);
}

export function housesTour() {
  runTour('houses', [
    { target: '#rest-panel', title: 'Общий минимум', text: 'Отдых в пункте оборота — <b>половина рабочего времени</b>, но <b>не меньше</b> этого значения. Свой минимум для дома отдыха — нажмите на него ниже.' },
  ]);
}

// Коллеги (2.15): что из вашего видят — в Настройках
export function colleaguesTour() {
  runTour('colleagues4', [
    { target: '[data-page=settings]', title: 'Что видят коллеги', text: 'Настройки → «Настройки аккаунта» → <b>«Приватность»</b>. По умолчанию — ничего. Номер поезда, точное время явки и причину отвлечения коллеги не увидят никогда.' },
  ]);
}

// переключатель «Считать зарплату по среднему» (2.6)
export function payModeTour() {
  runTour('payMode2', [
    { target: '#pay-avg', title: 'Средний заработок', text: 'По нему считается <b>учёба</b>. А если включить <b>«Считать зарплату по среднему»</b>, весь заработок посчитается упрощённо: все часы × одна сумма. Выключите — снова по тарифной ставке.' },
  ]);
}

export function waitTour(el) {
  if (!tourDone('trip3') || tourActive()) return;
  runTour('waitBtn2', [
    { target: q(el, '#tf-add-wait'), title: 'Ожидание следования', text: 'Если перед тем, как ехать пассажиром, вы <b>ждали поезд</b>, укажите здесь время ожидания. Оно войдёт в рабочее время и в заработок.' },
  ]);
}

export function settingsTour() {
  runTour('settings3', [
    { target: '#set-data-row', title: 'Важно: резервная копия', text: 'Все записи хранятся <b>только в этом телефоне</b>. Здесь, в «Данных и резервной копии», время от времени сохраняйте копию — например, отправьте её себе в мессенджер. С ней данные можно вернуть на новый телефон.' },
  ]);
}

export function tripFormTour(el) {
  // кто видел прежнюю подсказку формы (trip2), тот форму уже знает
  if (tourDone('trip2')) { markTourDone('trip3'); return; }
  runTour('trip3', [
    { target: () => el.querySelector('#tf-ed')?.closest('.dt'), title: 'Конец работы', text: 'Если поездка <b>ещё идёт</b> — оставьте конец работы пустым: она сохранится «в пути». Закончили — откройте её, впишите конец работы и выберите отдых.' },
  ]);
}

// подсказки домашнего отдыха — только после общей подсказки формы, чтобы не перебивать её
export function homeRestButtonTour(el) {
  if (!tourDone('trip3') || tourActive()) return;
  runTour('homeRestBtn4', [
    { target: q(el, '#tf-home .choice-row'), title: 'Домашний отдых', text: '<b>«На очередь»</b> — вызвать на явку могут не раньше, чем через междусменный отдых (16 ч).<br><b>«Пойти на выходной»</b> — на главном будет видно, когда выходной закончится.<br><b>«Рассчитать полный отдых»</b> — по этой поездке или по всей поездке туда и обратно.' },
  ]);
}

export function homeRestPickTour(el) {
  if (!tourDone('trip3') || tourActive()) return;
  runTour('homeRestPick3', [
    { target: q(el, '#tf-home .suggest'), title: 'Вся поездка целиком', text: 'Приложение само нашло части одной поездки — <b>туда</b>, отдых в пункте оборота и <b>обратно</b> — и отметило их. Касанием можно снять или добавить поездку.' },
  ]);
}

export function absenceTour(el) {
  runTour('absence', [
    { target: q(el, '.switch-row'), title: 'Часы посчитаются сами', text: 'Приложение вычтет из нормы рабочие часы по календарю. Выходные не считаются. Если был <b>неполный день</b> — выключите переключатель и впишите часы вручную.' },
  ]);
}

// нормы веса и длины в маршруте (2.7)
export function routeNormsTour(el) {
  runTour('routeNorms', [
    { target: q(el, '#rf-norms'), title: 'Тяжёлый поезд', text: 'Впишите нормы участка. Если в поездке вес или длина <b>больше</b>, приложение добавит доплату.' },
  ]);
}

// скрытие сумм (2.10): глаз виден и так, подсказка — только о перевороте телефона
export function moneyTour() {
  runTour('money', [
    { target: '.hero-pay .eye-btn', title: 'Скрыть суммы', text: 'Положите телефон <b>экраном вниз</b> — суммы спрячутся. Ещё раз — снова видны. Выключить — в Настройках.' },
  ]);
}

// День в календаре статистики (2.6)
export function calDayTour() {
  runTour('calDay', [
    { target: '.cal-grid', title: 'Календарь', text: 'Нажмите на <b>рабочий день</b> — увидите сводку по поездке. На <b>пустой</b> — можно поставить отвлечение или отметить выходной.' },
  ]);
}

export function fixTour() {
  runTour('fix', [
    { target: '#fix-slopes', title: 'Уклон', text: 'Кнопки уклона листаются <b>влево</b>. Если уклон между значениями — берите <b>большее</b>.' },
  ]);
}

export function careerTour() {
  runTour('career', [
    { target: '#cr-hired', title: 'Дата устройства', text: 'С этой даты считается непрерывный стаж: за 3, 5, 10, 15 лет и дальше каждые 5 лет положено вознаграждение за преданность.' },
  ]);
}
