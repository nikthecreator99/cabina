// Первый запуск «Свой машинист» (2.49, решение Никиты 29.11.2026: «нам очень нужны регистрации»).
// Шаги: «Кто вы» (имя или никнейм — обязательно с 2.53.3, просьба Никиты; депо — необязательно, должность, депо, часовой пояс) → персонаж (тот же редактор, что в Профиле, — welcomeAvatar* в avatar-edit.js) →
// «Сохраните персонажа — создайте аккаунт» (что даёт аккаунт, «Создать аккаунт» / «Войти» / «Начать без аккаунта»).
// Аккаунт по-прежнему не обязателен: учёт без него работает как раньше. Пока регистрация по приглашению (SIGNUP_OPEN = false) —
// честно пишем, что нужен код от коллеги; откроют регистрацию — тот же экран работает без кода.
// Потом — «Быстрый старт» (и с аккаунтом, и без): настройки депо по QR коллеги, перенос поездок (копия CABINA, таблица, «Блокнот
// машиниста»), тарифная ставка. Пропущенное остаётся карточкой на главной, пока человек не сделает или не скроет её.
// Всё введённое здесь — только в телефоне (профиль и настройки). Ничего не отправляется; состояние «Быстрого старта» — в localStorage.
import { I, esc, small, openLayer, closeLayer, toast } from './ui.js';
import { S, saveProfile, saveSettings, setOnboarded, myPay } from './store.js';
import { hasRate } from './pay.js';
import { normDepot } from './profile.js';
import { avatarSvg, normalizeAvatar } from './avatar.js';
import { welcomeAvatarHtml, welcomeAvatarLook, welcomeAvatarTake, welcomeAvatarClick, welcomeAvatarDrop, avatarInput, avatarChange } from './avatar-edit.js';
import { legalReady, SIGNUP_OPEN } from './legal.js';
import { session, savedInvite } from './auth.js';
import { openDepotReceive } from './depot.js';
import { importBackup } from './backup.js';
import { importTableFile } from './table.js';
import { importBlocknotFile } from './blocknot.js';
import { fillFromPayslip } from './tariff-slip.js';

// ---------------------------------------------------------------- «Быстрый старт»: что сделано
const QS_KEY = 'cabina-start';
export const QS_STEPS = ['depot', 'trips', 'rate'];
function qsState() {
  try { const x = JSON.parse(localStorage.getItem(QS_KEY) || 'null'); return x && typeof x === 'object' ? x : null; } catch { return null; }
}
function saveQs(x) { try { localStorage.setItem(QS_KEY, JSON.stringify(x)); } catch {} }
const patchQs = (p) => saveQs({ ...(qsState() || {}), ...p });
// Сделано — по самим данным: участки или дома отдыха есть, поездки есть, ставка заполнена
export function qsDone(step, st = S) {
  if (step === 'depot') return (st.routes?.length || 0) > 0 || Object.keys(st.settings?.houses || {}).length > 0;
  if (step === 'trips') return (st.trips?.length || 0) > 0;
  if (step === 'rate') return hasRate(myPay());
  return true;
}
const qsLeft = () => QS_STEPS.filter((s) => !qsDone(s));

// ---------------------------------------------------------------- первый запуск
// ctx (из app.js, без круговых импортов): tz — список часовых поясов, account(mode) — экран аккаунта,
// oldSite — старый адрес (там аккаунт не предлагаем), tariffs() — тарифные ставки, afterRestore() — тема и скрытие сумм после копии, done() — подсказки, rerender()
export function openWelcome(ctx) {
  const withAccount = legalReady() && !session() && !ctx.oldSite;
  const steps = withAccount ? ['me', 'avatar', 'account'] : ['me', 'avatar'];
  let i = 0;
  let cur = S.profile.avatar ? normalizeAvatar(S.profile.avatar) : null;
  let finished = false;
  if (!qsState()) saveQs({ auto: true });

  const el = openLayer('<section class="wl" role="dialog" aria-modal="true" aria-label="Добро пожаловать в CABINA" id="wl"></section>', {
    kind: 'full',
    // «Назад» телефона — на шаг назад; с первого шага — как «Начать без аккаунта»
    onBack: () => { if (i > 0) { if (steps[i] === 'avatar') cur = welcomeAvatarLook() || cur; i--; draw(); return false; } return true; },
    onClose: () => { welcomeAvatarDrop(); if (!finished) finish('later'); },
  });
  const box = el.querySelector('#wl');

  function meHtml() {
    const p = S.profile;
    const tz = S.settings.tz;
    return `<div class="wl-hero"><img src="icons/icon-192.png" alt="" width="72" height="72"><h2>CABINA</h2>
        <p>Часы, ночные, отдых и заработок локомотивной бригады — по ТК и норме вашего депо.</p></div>
      <div class="pay-field"><label for="wl-name">Как вас зовут</label>
        <input class="input" id="wl-name" maxlength="60" autocomplete="nickname" placeholder="Имя или никнейм" aria-describedby="wl-name-why" aria-required="true" value="${esc(p.name || '')}">
        <div class="hint" id="wl-name-why">Введите имя или никнейм, чтобы ваши коллеги смогли вас найти</div></div>
      <div class="pay-field"><div class="label" id="wl-role-l">Должность</div>
        <div class="seg accent" id="wl-role" role="group" aria-labelledby="wl-role-l">${[['assistant', 'Помощник машиниста'], ['driver', 'Машинист']].map(([k, v]) => `<button type="button" data-wl-role="${k}" aria-pressed="${(p.role || 'assistant') === k}">${v}</button>`).join('')}</div></div>
      <div class="pay-field"><label for="wl-depot">Депо <span class="hint">(необязательно)</span></label>
        <input class="input" id="wl-depot" maxlength="60" autocomplete="off" placeholder="Например, ТЧЭ-12" value="${esc(p.depot || '')}"></div>
      <div class="pay-field"><label for="wl-tz">Часовой пояс</label>
        <select class="input" id="wl-tz">${ctx.tz.map(([v, l]) => `<option value="${esc(v)}"${v === tz ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <div class="hint">По нему — «сейчас», поездка «в пути» и конец отдыха.</div></div>
      <div class="notice ok wl-local">${I.shield}<div>Записи — только в этом телефоне. Поездки и заработок никуда не уходят.</div></div>`;
  }

  // тот же редактор, что «Мой персонаж» в Профиле: лицо, волосы, одежда, детали, фон
  function avatarHtml() {
    return `<h2 class="wl-title">Соберите своего машиниста</h2>${welcomeAvatarHtml(cur)}`;
  }

  // Плюсы аккаунта (Никита 29.11.2026: «распишите сильнее, на первое место — коллеги»). Только правда: то, чего ещё нет
  // как платного, — отдельным блоком «скоро, по подписке» (подписка будет привязана к аккаунту, раздел 3.2 CLAUDE.md).
  function accountHtml() {
    const code = savedInvite();
    const row = ([ico, c, t1, t2]) => `<div class="row"><span class="ico" style="--c:var(--${c})">${ico}</span><div class="grow"><div class="t1">${t1}</div><div class="t2">${t2}</div></div></div>`;
    const main = [
      [I.users, 'ok', 'Коллеги и группы', 'Добавьте своих, соберите группу бригады или депо — и видно, кто в пути, кто на отдыхе, кто ждёт явку'],
      [I.train, 'night', 'Заметки коллег о локомотивах', 'Перед поездкой — что коллеги знают об этой машине'],
      [I.medal, 'warn', 'Персонаж и награды', 'Ваш машинист сохранится. Награды за поездки, ночные и километры, «Свой человек» — сразу'],
    ];
    const soon = [
      [I.learn, 'accent', 'Обучение ПТЭ', 'Все курсы и уроки без ограничений'],
      [I.chart, 'ok', 'Расширенная статистика', 'Подробные отчёты по часам, отдыху и заработку'],
      [I.wallet, 'warn', 'Проверка расчётного листка', 'Сверка листка с поездками: где недоплатили'],
      [I.chat, 'night', 'CABINA AI', 'Ответы по ТК, приказу № 339 и ПТЭ — со ссылкой на пункт'],
    ];
    return `<div class="wl-award"><div class="wl-award-ava">${avatarSvg(cur, { size: 96 })}</div><img src="icons/awards/account.webp" alt="" width="64" height="64" class="wl-award-img"></div>
      <h2 class="wl-title">Сохраните персонажа — создайте аккаунт</h2>
      <p class="wl-sub">Бесплатно. Награда «Свой человек» — сразу.</p>
      <div class="panel wl-plus">${main.map(row).join('')}</div>
      <div class="wl-soon-h"><b>Скоро — по подписке</b><span>Подписка будет работать через аккаунт</span></div>
      <div class="panel wl-plus wl-soon">${soon.map(row).join('')}</div>
      <div class="notice ok wl-local">${I.shield}<div>Поездки, заработок и отвлечения остаются в телефоне — с аккаунтом тоже.</div></div>
      ${SIGNUP_OPEN ? (code ? '<div class="hint wl-c" id="wl-code">Код приглашения от коллеги уже подставлен.</div>' : '') : `<div class="hint wl-c" id="wl-code">${code ? 'Код приглашения от коллеги уже подставлен.' : 'Сейчас аккаунт создаётся по коду приглашения от коллеги, у которого есть CABINA.'}</div>`}`;
  }

  function draw() {
    const step = steps[i];
    const body = step === 'me' ? meHtml() : step === 'avatar' ? avatarHtml() : accountHtml();
    const foot = step === 'account'
      ? `<button type="button" class="btn btn-primary" data-wl="signup">Создать аккаунт</button>
         <button type="button" class="btn btn-ghost" data-wl="login">У меня уже есть аккаунт</button>
         <button type="button" class="link-btn wl-skip" data-wl="guest">Начать без аккаунта</button>`
      : `<button type="button" class="btn btn-primary" data-wl="next">${step === 'avatar' ? 'Готово' : 'Дальше'}</button>`;
    box.dataset.step = step;
    box.innerHTML = `<header class="wl-head">${i ? `<button type="button" class="icon-btn" data-wl="back" aria-label="Назад">${I.left}</button>` : '<span class="wl-sp"></span>'}
        <div class="wl-dots" aria-label="Шаг ${i + 1} из ${steps.length}">${steps.map((_, n) => `<i class="${n === i ? 'on' : n < i ? 'done' : ''}"></i>`).join('')}</div><span class="wl-sp"></span></header>
      <div class="wl-main" id="wl-main">${body}</div>
      <footer class="wl-foot">${foot}</footer>`;
    box.querySelector('#wl-main').scrollTop = 0;
  }

  function nameOk() {
    const inp = box.querySelector('#wl-name');
    if (!inp) return true;
    const ok = !!inp.value.trim();
    inp.classList.toggle('err', !ok);
    inp.setAttribute('aria-invalid', String(!ok));
    box.querySelector('#wl-name-why')?.classList.toggle('warn', !ok);
    if (!ok) inp.focus();
    return ok;
  }
  async function saveMe() {
    const name = (box.querySelector('#wl-name')?.value || '').trim().slice(0, 60);
    const depot = normDepot(box.querySelector('#wl-depot')?.value || '');
    const role = box.querySelector('[data-wl-role][aria-pressed="true"]')?.dataset.wlRole === 'driver' ? 'driver' : 'assistant';
    const tz = box.querySelector('#wl-tz')?.value;
    const patch = { role };
    if (name) patch.name = name;
    if (depot) patch.depot = depot;
    await saveProfile(patch);
    if (tz && ctx.tz.some(([v]) => v === tz) && tz !== S.settings.tz) await saveSettings({ tz });
  }
  // «Готово» на шаге персонажа: Премиум и вещи за приглашения снимаются, спросив (как в Профиле); «Ещё примерю» — остаёмся
  async function saveAvatar() {
    const a = await welcomeAvatarTake();
    if (!a) return false;
    cur = a;
    await saveProfile({ avatar: a });
    return true;
  }

  async function finish(how) {
    if (finished) return;
    finished = true;
    await setOnboarded().catch(() => {});
    if (el.isConnected) closeLayer(el);
    if (how === 'signup' || how === 'login') { ctx.account(how); return; } // «Быстрый старт» откроется, когда человек вернётся на главную
    ctx.rerender();
    if (how === 'later') { ctx.done(); return; } // закрыли крестиком «Назад» с первого шага — без «Быстрого старта» сразу, карточка на главной есть
    setTimeout(() => openQuickStart(ctx), 280);
  }

  box.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-wl-role]');
    if (r) { box.querySelectorAll('[data-wl-role]').forEach((b) => b.setAttribute('aria-pressed', String(b === r))); return; }
    const av = e.target.closest('[data-act^="av-"]');
    if (av) {
      const main = box.querySelector('#wl-main');
      const y = main.scrollTop;
      await welcomeAvatarClick(av.dataset.act, av);
      // другая вкладка — к началу её разделов; иначе экран не прыгает
      const top = box.querySelector('#wl-av')?.offsetTop || 0;
      main.scrollTop = av.dataset.act === 'av-group' ? Math.min(y, top) : y;
      return;
    }
    const b = e.target.closest('[data-wl]');
    if (!b || b.disabled) return;
    const step = steps[i];
    switch (b.dataset.wl) {
      case 'back': if (i > 0) { if (step === 'avatar') cur = welcomeAvatarLook() || cur; i--; draw(); } return;
      case 'next':
        // 2.53.3 (просьба Никиты): без имени или никнейма дальше нельзя — поле красное, подсказка жёлтая, курсор в поле
        if (step === 'me' && !nameOk()) return;
        b.disabled = true;
        try {
          if (step === 'me') await saveMe();
          if (step === 'avatar' && !(await saveAvatar())) return;
        } finally { b.disabled = false; }
        if (i < steps.length - 1) { i++; draw(); } else finish('guest');
        return;
      case 'signup': finish('signup'); return;
      case 'login': finish('login'); return;
      case 'guest': finish('guest'); return;
    }
  });
  // ползунки редактора (возраст, ширина лица…) — как на экране «Мой персонаж»
  box.addEventListener('input', (e) => {
    if (e.target.id === 'wl-name' && e.target.value.trim() && e.target.classList.contains('err')) nameOk();
    avatarInput(e.target);
  });
  box.addEventListener('change', (e) => { avatarChange(e); });
  draw();
  return el;
}

// Только что вошли или создали аккаунт из первого запуска — открыть «Быстрый старт» один раз (app.js зовёт, когда на главной нет окон)
export function quickStartDue() {
  const st = qsState();
  return !!(st && st.auto && !st.shown && !st.off && qsLeft().length);
}

// ---------------------------------------------------------------- «Быстрый старт»
// 2.50.2 (Никита 30.11.2026: «слишком много текста, человек читать не будет, и всё мелко»): все три шага — как удачный шаг «Ставка»:
// картинка, одна крупная мысль, короткая строка и большая кнопка.
const QS = {
  depot: () => ({
    title: 'Настройки депо',
    body: `${DEPOT_ART}
      <div class="wl-rate-txt">
        <div class="wl-eyebrow">Если у коллеги уже есть CABINA</div>
        <h3 class="wl-big">Возьмите настройки депо у коллеги</h3>
        <p class="wl-lead">Участки, нормы и дома отдыха заполнятся сами</p>
      </div>
      <ol class="wl-duo">
        <li><i>1</i><span>Коллега: <b>☰</b> → <b>«Поделиться настройками депо»</b></span></li>
        <li><i>2</i><span>Вы: <b>«Сканировать QR-код»</b></span></li>
      </ol>`,
    go: `<button type="button" class="btn btn-primary wl-go" data-qs="depot-scan">${small(I.camera, 20)} Сканировать QR-код</button>`,
  }),
  // Нажал — сразу выбор файла (просьба Никиты 29.11.2026: «не инструкция, а сразу загрузить файл»). Файл читается только в телефоне.
  trips: () => ({
    title: 'Прошлые поездки',
    body: `${TRIPS_ART}
      <div class="wl-rate-txt">
        <h3 class="wl-big">Уже записывали поездки?</h3>
        <p class="wl-lead">Перенесите их — сначала покажем, что нашлось</p>
      </div>
      <div class="wl-imp">
        ${impRow('bk', 'qs-bk', '.json,application/json', I.database, 'ok', 'Резервная копия CABINA', 'файл .json')}
        ${impRow('tbl', 'qs-tbl', '.csv,text/csv,.txt,text/plain', I.grid, 'warn', 'Таблица Excel', 'сохраните её как CSV')}
        ${impRow('bn', 'qs-bn', '', I.book, 'accent', '«Блокнот машиниста»', 'файл выгрузки .sqlite')}
      </div>
      <div class="wl-safe">${small(I.lock, 16)} Файл читается только в телефоне</div>`,
    go: '',
  }),
  // 2.49.1 (Никита: «мелкий текст вверху всем лень читать — крупнее, понятнее, красивее»): картинка «листок → ставка»,
  // одна крупная мысль и большая кнопка. 2.50.2 (Никита: крупное «Сфотографируйте» выглядит подозрительно) — «Прикрепите листок»:
  // PDF из сервисного портала или фото; листок разбирается прямо в телефоне.
  rate: () => ({
    title: 'Тарифная ставка',
    body: `${SLIP_ART}
      <div class="wl-rate-txt">
        <div class="wl-eyebrow">Чтобы CABINA считала заработок</div>
        <h3 class="wl-big">Прикрепите расчётный листок</h3>
        <p class="wl-lead">PDF из сервисного портала или фото листка. Ставку и доплаты CABINA найдёт сама.</p>
      </div>
      <div class="wl-safe">${small(I.lock, 16)} Обрабатывается в телефоне и никуда не уходит</div>`,
    go: `<label class="btn btn-primary wl-go" id="qs-slip-btn">${small(I.upload, 20)} Прикрепить PDF или фото<input type="file" id="qs-slip" data-qs-file="slip" accept="application/pdf,.pdf,image/*" multiple hidden></label>
      <button type="button" class="btn btn-ghost" data-qs="rate-open">Вписать вручную</button>`,
  }),
};
// Картинка шага «Настройки депо»: телефон коллеги с QR-кодом → ваш телефон с рамкой камеры → что заполнится. QR нарисован условно.
const QR_CELLS = ['1111111001011111111', '1000001011010000011', '1011101100111011101', '1011101011011011101', '1011101001111011101', '1000001010010000011',
  '1111111010101111111', '0000000011100000000', '1101011101011010011', '0110100010110101100', '1011011101001110101', '0000000010110010011',
  '1111111001101011010', '1000001011010110101', '1011101010110011011', '1011101101001101100', '1011101010111010011', '1000001001010101101', '1111111011100110110'];
const QR_SVG = `<svg viewBox="0 0 19 19" shape-rendering="crispEdges">${QR_CELLS.map((r, y) => [...r].map((c, x) => (c === '1' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : '')).join('')).join('')}</svg>`;
const DEPOT_ART = `<figure class="wl-dep" aria-hidden="true">
  <div class="wl-ph wl-ph-a"><small>коллега</small><div class="wl-ph-scr"><span class="wl-qr">${QR_SVG}</span></div></div>
  <span class="wl-dep-dots"><i></i><i></i><i></i></span>
  <div class="wl-ph wl-ph-b"><small>вы</small><div class="wl-ph-scr"><span class="wl-cam"><span class="wl-qr">${QR_SVG}</span><span class="wl-cam-line"></span></span></div></div>
  <div class="wl-dep-got"><span>${small(I.route, 14)} Участки</span><span class="d2">${small(I.check, 14)} Нормы</span><span class="d3">${small(I.bed, 14)} Дома отдыха</span></div>
</figure>`;
// Картинка шага «Прошлые поездки»: три файла уезжают в CABINA, в месяце появляются поездки.
const TRIPS_ART = `<figure class="wl-trp" aria-hidden="true">
  <div class="wl-files"><span class="f1">.json</span><span class="f2">.csv</span><span class="f3">.sqlite</span></div>
  <span class="wl-trp-arr">${small(I.right, 22)}</span>
  <div class="wl-month"><div class="wl-month-h"><img src="icons/icon-192.png" alt="" width="22" height="22"><b>Октябрь</b></div>
    <i class="r1"><b></b><s></s></i><i class="r2"><b></b><s></s></i><i class="r3"><b></b><s></s></i><i class="r4"><b></b><s></s></i></div>
</figure>`;
// Картинка шага «Ставка»: листок, по нему бежит полоса «сканера», найденная строка подсвечена, рядом — что подставится.
// Числа — пример (так и подписано), рисунок без надписей и логотипов РЖД.
const SLIP_ART = `<figure class="wl-slip" aria-hidden="true">
  <div class="wl-slip-paper">
    <i></i><i class="s"></i><i></i><i class="hit"><b>Тариф</b><b>287,40</b></i><i class="s"></i><i></i><i class="hit2"><b>Ночные</b><b>40 %</b></i><i class="s"></i>
    <span class="wl-slip-scan"></span>
  </div>
  <div class="wl-slip-out">
    <div class="wl-slip-chip"><small>ставка</small><b>287,40 ₽/ч</b></div>
    <div class="wl-slip-chip c2"><small>ночные</small><b>+40 %</b></div>
    <div class="wl-slip-chip c3"><small>премия</small><b>10 %</b></div>
    <span class="wl-slip-eg">например</span>
  </div>
</figure>`;
function impRow(k, id, accept, ico, c, t1, t2) {
  return `<label class="row wl-imp-item" data-qs-pick="${k}"><span class="ico" style="--c:var(--${c})">${ico}</span><div class="grow"><div class="t1">${t1}</div><div class="t2">${t2}</div></div><span class="wl-imp-go">${small(I.upload, 20)}</span>
      <input type="file" id="${id}" data-qs-file="${k}"${accept ? ` accept="${accept}"` : ''} hidden></label>`;
}

// from — с какого шага (карточка на главной открывает нужный); пропущенные и сделанные шаги — мимо
export function openQuickStart(ctx, from) {
  patchQs({ shown: true });
  const order = from && QS_STEPS.includes(from) ? [from, ...QS_STEPS.filter((s) => s !== from && !qsDone(s))] : qsLeft();
  if (!order.length) { ctx.done(); return null; }
  let i = 0;
  const el = openLayer('<section class="sheet tall wl-qs" role="dialog" aria-modal="true" aria-label="Быстрый старт" id="wl-qs"></section>', {
    onClose: () => { ctx.rerender(); ctx.done(); },
  });
  const box = el.querySelector('#wl-qs');
  function draw() {
    const step = order[i];
    const s = QS[step]();
    box.dataset.step = step;
    box.innerHTML = `<header class="sheet-head"><button class="icon-btn" data-close aria-label="Закрыть">${I.x}</button>
        <h2>${esc(s.title)}</h2><span class="wl-count">${i + 1} из ${order.length}</span></header>
      <div class="sheet-body wl-qs-body">${s.body}</div>
      <footer class="sheet-foot">${s.go}<button type="button" class="${s.go ? 'link-btn wl-skip' : 'btn btn-primary'}" data-qs="skip">${i < order.length - 1 ? (s.go ? 'Пропустить' : 'Дальше') : (s.go ? 'Позже' : 'Готово')}</button></footer>`;
  }
  function next() {
    i++;
    while (i < order.length && qsDone(order[i])) i++;
    if (i < order.length) { draw(); return; }
    closeLayer(el);
    toast(qsLeft().length ? 'Готово. Что осталось — в «Быстром старте» на главной' : 'Готово! CABINA настроена', { ms: 3500 });
  }
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-qs]');
    if (!b) return;
    if (b.dataset.qs === 'skip') next();
    else if (b.dataset.qs === 'depot-scan') openDepotReceive();
    else if (b.dataset.qs === 'rate-open') { closeLayer(el); ctx.tariffs(); }
  });
  box.addEventListener('change', async (e) => {
    const t = e.target;
    const k = t.dataset?.qsFile;
    if (!k || !t.files?.[0]) return;
    const f = t.files[0];
    if (k === 'slip') { const files = [...t.files]; t.value = ''; await fillFromPayslip(files); return; }
    t.value = '';
    if (k === 'bk') { if (await importBackup(f)) { ctx.afterRestore(); ctx.rerender(); } }
    else if (k === 'tbl') await importTableFile(f);
    else if (k === 'bn') await importBlocknotFile(f);
  });
  // Закрылось окно поверх (выбор поездок, настройки депо, ставки из листка, копия) и шаг теперь сделан — дальше сами
  const host = el.parentNode;
  new MutationObserver((_, o) => {
    if (!el.isConnected) { o.disconnect(); return; }
    const onTop = [...host.children].filter((x) => !x.classList.contains('closing')).pop() === el;
    if (onTop && i < order.length && qsDone(order[i])) next();
  }).observe(host, { childList: true });
  draw();
  return el;
}

// ---------------------------------------------------------------- карточка на главной
export function startCardHtml() {
  const st = qsState();
  if (!st || !st.auto || st.off) return '';
  const left = qsLeft();
  if (!left.length) return '';
  const row = {
    depot: [I.qr, 'accent', 'Настройки депо по QR коллеги'],
    trips: [I.upload, 'ok', 'Перенести поездки'],
    rate: [I.wallet, 'warn', 'Тарифная ставка'],
  };
  return `<section class="glass wl-card" id="wl-card" aria-label="Быстрый старт"><div class="wl-card-head"><b>Быстрый старт</b>
      <button type="button" class="link-btn" data-act="qs-off">Скрыть</button></div>
    ${left.map((k) => `<button type="button" class="row" data-act="qs-open" data-step="${k}"><span class="ico" style="--c:var(--${row[k][1]})">${row[k][0]}</span><div class="grow"><div class="t1">${row[k][2]}</div></div>${small(I.right, 18)}</button>`).join('')}
  </section>`;
}

export function welcomeClick(act, b, ctx) {
  if (act === 'qs-open') { openQuickStart(ctx, b.dataset.step); return true; }
  if (act === 'qs-off') { patchQs({ off: true }); toast('Скрыто. Всё это есть в ☰ и в Настройках → «Данные»'); ctx.rerender(); return true; }
  return false;
}
