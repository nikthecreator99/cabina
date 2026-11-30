// «На экран „Домой“» — живая подсказка поверх страницы (2.49.1, просьба Никиты 29.11.2026: «меньше текста, стрелочки —
// точно в настоящий интерфейс телефона: сначала на три точки, потом на „Поделиться“ и дальше»).
// Честно: страница не видит панель браузера — она снаружи. Поэтому стрелки стоят там, где кнопки у обычной раскладки
// браузера: Safari на iOS 26 — «⋯» справа внизу, меню «⋯» открывается справа, «Поделиться» в нём — первой строкой;
// окно «Поделиться» сначала занимает нижнюю половину экрана, поэтому шаг «На экран „Домой“» — вверху.
// Другая раскладка (Safari до iOS 26, «⋯» снизу выключена, Chrome с адресом внизу) — кнопкой «Другая панель».
// Ничего не отправляет и не хранит.
import { I, small } from './ui.js';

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
// Шаги каждой раскладки: где стоит метка (класс ig-at-…), куда смотрит стрелка, что написать — по 2–4 слова
const STEPS = {
  more: [
    { at: 'br', dir: 'down', t: `Нажмите ${small(I.more, 18)}` },
    { at: 'menu', dir: 'right', t: 'Поделиться' },
    { at: 'top', dir: 'down', t: 'Листайте вниз: <b>«На экран „Домой“»</b>, потом «Добавить»' },
  ],
  share: [
    { at: 'bc', dir: 'down', t: `Нажмите ${small(I.share, 18)}` },
    { at: 'top', dir: 'down', t: 'Листайте вниз: <b>«На экран „Домой“»</b>, потом «Добавить»' },
  ],
  ipad: [
    { at: 'tr', dir: 'up', t: `Нажмите ${small(I.share, 18)}` },
    { at: 'mid', dir: '', t: '<b>«На экран „Домой“»</b>, потом «Добавить»' },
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
const ARROW = '<svg viewBox="0 0 40 56" width="34" height="48" aria-hidden="true"><path d="M20 4v42" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round"/><path d="M8 34 20 48 32 34" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function guideHtml(mode, modes) {
  const head = `<div class="ig-card" id="ig-card">
      <img src="icons/icon-192.png" alt="" width="44" height="44">
      <div class="ig-h"><b>CABINA на экран «Домой»</b><span>${mode === 'safari' ? 'Откройте cabina-app.ru в Safari — там это делается в три касания.' : mode === 'chrome' ? 'Откройте cabina-app.ru в Chrome: меню ⋮ → «Добавить на главный экран».' : mode === 'none' ? 'Откройте cabina-app.ru на телефоне.' : 'Откроется с иконки, как приложение'}</span></div>
      <button type="button" class="icon-btn ig-x" data-first="close" aria-label="Закрыть">${I.x}</button>
      ${modes.length > 1 && ALT[mode] ? `<button type="button" class="ig-alt" data-first="pointer">${ALT[mode]}</button>` : ''}
    </div>`;
  const steps = STEPS[mode] || [];
  const mark = (s, n) => `<div class="ig-step ig-at-${s.at}" data-n="${n + 1}" style="--d:${n}">
      ${s.dir ? `<span class="ig-arrow ig-${s.dir}">${ARROW}</span>` : ''}<span class="ig-chip"><i>${n + 1}</i><span>${s.t}</span></span></div>`;
  // карточка и шаги «вверху» — одной колонкой (её высота зависит от размера текста); остальные — у своих кнопок браузера
  const inCol = (s) => s.at === 'top' || s.at === 'mid';
  const col = steps.map((s, n) => (inCol(s) ? mark(s, n) : '')).join('');
  const marks = steps.map((s, n) => (inCol(s) ? '' : mark(s, n))).join('');
  return `<section class="ig" role="dialog" aria-modal="true" aria-label="Как добавить CABINA на экран «Домой»" data-mode="${mode}" style="--n:${Math.max(steps.length, 1)}">
    <div class="ig-col">${head}${col}</div>${marks}</section>`;
}
