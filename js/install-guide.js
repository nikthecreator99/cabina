// «На экран „Домой“» — живая подсказка поверх страницы (2.49.1, просьба Никиты 29.11.2026: «меньше текста, стрелочки —
// точно в настоящий интерфейс телефона: сначала на три точки, потом на „Поделиться“ и дальше»).
// 2.50.1 (Никита 30.11.2026, по фото с iPhone): сначала — мини-анимация на весь экран «на телефоне появляется иконка CABINA»
// (`introHtml`), потом шаги появляются по очереди (сначала только шаг 1), карточка вверху крупнее и понятнее,
// стрелка шага 2 — крупная, сверху, остриём в край меню над «Поделиться» (раньше уходила под меню), шаг 3 — кнопка
// «Добавить на экран „Домой“».
// Честно: страница не видит панель браузера и не знает, что человек нажал «⋯» — это кнопка самого Safari.
// Поэтому шаги появляются по времени, а стрелки стоят там, где кнопки у обычной раскладки браузера: Safari на iOS 26 —
// «⋯» справа внизу, меню «⋯» открывается справа, «Поделиться» в нём — первой строкой; окно «Поделиться» сначала
// занимает нижнюю половину экрана, поэтому шаг 3 — вверху.
// Другая раскладка (Safari до iOS 26, «⋯» снизу выключена, Chrome с адресом внизу) — кнопкой «Другая панель».
// Ничего не отправляет и не хранит.
import { I, small, esc } from './ui.js';

// Какую раскладку показать первой. ua — navigator.userAgent.
// Safari 26 на iPhone пишет в UA старую версию iOS (18_6), поэтому смотрим на версию Safari (Version/26).
export function guideModes(ua = navigator.userAgent, touchMac = false) {
  const iphone = /iPhone|iPod/.test(ua);
  const ipad = /iPad/.test(ua) || touchMac;
  const safari = /Version\/[\d.]+.*Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|YaBrowser|OPiOS/.test(ua);
  const android = /Android/i.test(ua);
  const chrome = android && /Chrome\//.test(ua) && !/; wv\)|SamsungBrowser|EdgA|OPR\/|YaBrowser/.test(ua);
  if (iphone && safari) return Number(ua.match(/Version\/(\d+)/)?.[1] || 0) >= 26 ? ['more', 'share'] : ['share', 'more'];
  if (ipad && safari) return ['ipad'];
  if (chrome) return ['top', 'bottom'];
  if (iphone || ipad) return ['safari']; // не Safari на iPhone — сначала открыть в Safari
  if (android) return ['chrome'];
  return ['none'];
}

const dots = '<span class="ig-dots" aria-hidden="true">⋮</span>';
const ADD = 'Пролистайте вниз и нажмите <b>«Добавить на экран „Домой“»</b>';
// Шаги каждой раскладки: где стоит метка (класс ig-at-…), куда смотрит стрелка, что написать — по 2–4 слова
const STEPS = {
  more: [
    { at: 'br', dir: 'down', t: `Нажмите ${small(I.more, 20)}` },
    { at: 'menu', dir: 'down', t: `${small(I.share, 20)} Поделиться` },
    { at: 'top', dir: '', t: ADD },
  ],
  share: [
    { at: 'bc', dir: 'down', t: `Нажмите ${small(I.share, 20)}` },
    { at: 'top', dir: '', t: ADD },
  ],
  ipad: [
    { at: 'tr', dir: 'up', t: `Нажмите ${small(I.share, 20)}` },
    { at: 'mid', dir: '', t: 'Нажмите <b>«Добавить на экран „Домой“»</b>' },
  ],
  top: [
    { at: 'tr', dir: 'up', t: `Нажмите ${dots}` },
    { at: 'menu-a', dir: 'right', t: '<b>«Добавить на главный экран»</b> или «Установить»' },
  ],
  bottom: [
    { at: 'br', dir: 'down', t: `Нажмите ${dots}` },
    { at: 'menu-a', dir: 'right', t: '<b>«Добавить на главный экран»</b> или «Установить»' },
  ],
};
const ALT = { more: 'Внизу нет «⋯»?', share: 'Внизу есть «⋯»?', top: 'Адрес сайта внизу?', bottom: 'Адрес сайта вверху?' };
const TAPS = { 2: '2 касания', 3: '3 касания' };
// 2.51.3: стрелка белая и тонкая, с аккуратным острием — в тон карточке вверху (Никита: красная «не сочетается», толстая — «грубо»);
// остриё по-прежнему на 55 / 64 высоты
const ARROW = '<svg viewBox="0 0 44 64" width="44" height="64" aria-hidden="true"><path d="M22 8v45M12 43.5 22 53.5 32 43.5" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// 2.54.5 (Никита: «приглашения всё равно отслеживай»): на iPhone и iPad приложение с экрана «Домой» не видит то, что запомнил Safari, —
// код из ссылки-приглашения там пропадёт. Поэтому, пока код запомнен, показываем его в карточке: впишут при регистрации — засчитается коллеге.
const IOS_MODES = ['more', 'share', 'ipad', 'safari'];
export function guideHtml(mode, modes, code = '') {
  const steps = STEPS[mode] || [];
  const sub = mode === 'safari' ? 'Откройте cabina-app.ru в Safari — там это делается в три касания.'
    : mode === 'chrome' ? 'Откройте cabina-app.ru в Chrome: меню ⋮ → «Добавить на главный экран».'
      : mode === 'none' ? 'Откройте cabina-app.ru на телефоне.'
        : `Повторяйте за стрелками: ${TAPS[steps.length] || 'пара касаний'}`;
  const head = `<div class="ig-card" id="ig-card">
      <img src="icons/icon-192.png" alt="" width="56" height="56">
      <div class="ig-h"><b>Добавляем CABINA на экран «Домой»</b><span>${sub}</span>${code && IOS_MODES.includes(mode) ? `<span class="ig-code" id="ig-code">Код приглашения: <b>${esc(code)}</b> — впишите его, когда будете создавать аккаунт</span>` : ''}</div>
      <button type="button" class="icon-btn ig-x" data-first="close" aria-label="Закрыть">${I.x}</button>
      ${modes.length > 1 && ALT[mode] ? `<button type="button" class="ig-alt" data-first="pointer">${ALT[mode]}</button>` : ''}
    </div>`;
  const mark = (s, n) => `<div class="ig-step ig-at-${s.at}" data-n="${n + 1}" style="--d:${n}">
      ${s.dir ? `<span class="ig-arrow ig-${s.dir}">${ARROW}</span>` : ''}<span class="ig-chip"><i>${n + 1}</i><span>${s.t}</span></span></div>`;
  // карточка и шаги «вверху» — одной колонкой (её высота зависит от размера текста); остальные — у своих кнопок браузера
  const inCol = (s) => s.at === 'top' || s.at === 'mid';
  const col = steps.map((s, n) => (inCol(s) ? mark(s, n) : '')).join('');
  const marks = steps.map((s, n) => (inCol(s) ? '' : mark(s, n))).join('');
  return `<section class="ig" role="dialog" aria-modal="true" aria-label="Как добавить CABINA на экран «Домой»" data-mode="${mode}" style="--n:${Math.max(steps.length, 1)}">
    <div class="ig-col">${head}${col}</div>${marks}</section>`;
}

// Мини-анимация «на телефоне появляется иконка CABINA» — до шагов (просьба Никиты 30.11.2026: «чтобы человек понимал,
// что он сейчас будет делать»). Телефон нарисован условно: цветные плитки без чужих значков и надписей.
const TILE_C = ['#5b8def', '#f2a541', '#4fbf8b', '#e0607e', '#8a7cf0', '#3fb6c9', '#f07a52', '#9bbf4f', '#c77ddb', '#58a6d8'];
export function introHtml(settings = false) {
  const tile = (c) => `<span class="igi-tile" style="--c:${c}"></span>`;
  const grid = TILE_C.map(tile).join('') + '<span class="igi-slot"><span class="igi-app"><img src="icons/icon-192.png" alt=""></span><i>CABINA</i><span class="igi-tap"></span></span>';
  return `<section class="igi" role="dialog" aria-modal="true" aria-labelledby="igi-t">
    <div class="igi-stage" aria-hidden="true"><div class="igi-phone"><div class="igi-screen">
      <span class="igi-notch"></span>
      <div class="igi-grid">${grid}</div>
      <div class="igi-dock">${['#4fbf8b', '#5b8def', '#f2a541', '#e0607e'].map(tile).join('')}</div>
      <div class="igi-open"><img src="icons/icon-192.png" alt=""><b>CABINA</b></div>
    </div></div></div>
    <div class="igi-text">
      <h2 id="igi-t">CABINA — на экран «Домой»</h2>
      <p>Иконка встанет рядом с другими приложениями. Нажали — и CABINA открыта, как обычное приложение.</p>
    </div>
    <div class="igi-btns">
      <button type="button" class="btn btn-primary btn-block igi-go" data-first="install">Добавить на экран «Домой»</button>
      <button type="button" class="btn btn-ghost btn-block igi-later" data-first="next">${settings ? 'Не сейчас' : 'Продолжить в браузере'}</button>
    </div>
  </section>`;
}
