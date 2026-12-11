// Профиль гостя (2.26, решение Никиты 10.11.2026, по его макету): кто без аккаунта, видит в «Профиле» не персонажа и награды,
// а что даёт аккаунт, кнопки «Зарегистрироваться» / «Войти» и честно — что CABINA за человеком не следит.
// Основное (поездки, часы, отдых, заработок, статистика, обучение) работает без аккаунта, как раньше.
// Ничего не стирается: персонаж остаётся в профиле, награды считаются из поездок — после входа всё на месте.
// Тексты — коротко (просьба Никиты: «люди боятся много читать»). Обещаем только то, что уже есть.
// «Мы за вами не следим» — правда: геолокации в приложении нет, поездки, номер поезда и точное время явки на сервер
// не уходят никогда (auth.js, colleagues.js), статус коллегам — только тем, кому человек сам его откроет.
import { I, esc, small, pageHead, plural, tileHtml } from './ui.js';
import { S } from './store.js';
import { computeAwards, AWARDS, MEDALS_TOTAL, awardArt } from './awards.js';
import { hasAvatar } from './avatar-edit.js';
import { SIGNUP_OPEN } from './legal.js';

// Сколько наград (ступеней) человек уже заработал своими поездками — они ждут его в аккаунте
export const guestMedals = () => { const { aw } = computeAwards(); return AWARDS.reduce((s, a) => s + aw[a.id].tier, 0); };
const medalsText = (n) => `${n} ${plural(n, 'награда', 'награды', 'наград')}`;
const medalsAcc = (n) => `${n} ${plural(n, 'награду', 'награды', 'наград')}`; // «заработали 1 награду»

const startBtns = (cls = '') => `<div class="gp-btns${cls}">
    <button class="btn btn-primary" data-act="acc-start" data-mode="signup" id="gp-signup">Зарегистрироваться</button>
    <button class="btn btn-ghost gp-login" data-act="acc-start" data-mode="login" id="gp-login">Войти</button></div>`;

export const TRUST_HTML = `<div class="notice ok gp-trust" id="gp-trust">${I.shield}<div><b>Мы за вами не следим.</b> Геолокации нет. Поездки, номер поезда и точное время явки остаются в телефоне. Статус видят только те, кому вы сами его откроете.</div></div>`;

// 11.12.2026 (разбор экранов, П3; Никите понравилось): профиль гостя — на один экран. Сверху «Аккаунт — бесплатно» и кнопки,
// ниже те же плитки, что у вошедшего: «Новости» открыты, «Коллеги», «Группы», «Награды» — с замочком. Про Плюс — одна строка:
// листок, статистика и обучение уже работают бесплатно, поэтому ни одного «скоро» у того, что уже есть.
const lockTile = (id, ico, title, sub, page) => tileHtml({ id, page, act: page ? 'go' : 'acc-start', mode: page ? '' : 'signup', ico, title, sub,
  badge: `<span class="pr-tile-badge gp-tile-lock" aria-hidden="true">${small(I.lock, 14)}</span>`, label: `${title}: ${sub}. Нужен аккаунт` });
export function guestProfileHtml(news = '') {
  const n = guestMedals();
  const { aw } = computeAwards();
  const best = AWARDS.find((a) => aw[a.id].tier) || AWARDS[0];
  const tiles = [news,
    lockTile('gp-t-team', `<span class="ico" style="--c:var(--ok)">${I.users}</span>`, 'Коллеги', 'Кто в пути, на отдыхе, дома'),
    lockTile('gp-t-groups', `<span class="ico" style="--c:var(--night)">${I.grid}</span>`, 'Группы', 'Бригада, депо'),
    lockTile('gp-t-awards', `<span class="pr-tile-aw${aw[best.id].tier ? '' : ' locked'}">${awardArt(best.id, 44, aw[best.id].tier || 1)}</span>`, 'Награды',
      n ? `${n} уже ${n % 10 === 1 && n % 100 !== 11 ? 'ждёт' : 'ждут'} вас` : `${MEDALS_TOTAL} за вашу работу`, 'awards')].filter(Boolean);
  return `${pageHead('Профиль', { right: `<button class="icon-btn" data-act="go" data-page="settings" aria-label="Настройки">${I.gear}</button>` })}
    <div class="pr-page gp-page">
    <section class="gp-hero" id="gp-hero">
      <h2>Аккаунт — бесплатно</h2>
      <p>Коллеги, группы, награды и персонаж${hasAvatar() ? ' — ваш персонаж уже ждёт' : ''}. Поездки остаются в телефоне.</p>
      ${startBtns()}
      ${SIGNUP_OPEN ? '' : '<div class="gp-free">По приглашению коллеги</div>'}
    </section>
    <div class="pr-tiles gp-tiles" id="gp-tiles">${tiles.join('')}</div>
    <div class="notice gp-plus" id="gp-plus">${I.info}<div>Листок, статистика, обучение — сейчас бесплатно для всех, позже — в CABINA Плюс.</div></div>
    ${TRUST_HTML}
    <div class="panel">
      <button class="row" data-act="inv-guest" id="inv-guest"><span class="ico" style="--c:var(--warn)">${I.gift}</span>
        <div class="grow"><div class="t1">Пригласить коллег</div><div class="t2">Отправьте ссылку на CABINA</div></div>${small(I.right, 18)}</button>
      <button class="row" data-act="go" data-page="profile-edit" id="gp-edit"><span class="ico" style="--c:var(--night)">${I.briefcase}</span>
        <div class="grow"><div class="t1">Должность, депо и стаж</div><div class="t2">Для расчёта заработка, только в телефоне</div></div>${small(I.right, 18)}</button>
    </div>
    </div>`;
}

// Экраны наград, рекордов и персонажа для гостя: что там будет и кнопка регистрации. Само содержимое не трогаем.
const LOCKS = {
  awards: { title: 'Награды', icon: I.medal, c: 'warn', h: 'Награды — с аккаунтом', p: (n) => (n ? `Вы уже заработали ${medalsAcc(n)}. Зарегистрируйтесь — и увидите ${n === 1 ? 'её' : 'их'}.` : 'За поездки, ночи, километры и технику. Зарегистрируйтесь — и начнёте собирать.') },
  records: { title: 'Рекорды', icon: I.medal, c: 'warn', h: 'Рекорды — с аккаунтом', p: () => 'Самая долгая и самая быстрая поездка, лучший месяц. Зарегистрируйтесь — и увидите свои.' },
  avatar: { title: 'Мой персонаж', icon: I.face, c: 'accent', h: 'Персонаж — с аккаунтом', p: () => (hasAvatar() ? 'Ваш персонаж сохранён. Войдите — и он снова с вами.' : 'Соберите себя: лицо, причёска, форма и фон.') },
};
export function guestLockHtml(kind) {
  const x = LOCKS[kind] || LOCKS.awards;
  return `${pageHead(x.title, { back: true })}
    <section class="gp-hero gp-lock" id="gp-lock">
      <span class="gp-lock-ico" style="--c:var(--${x.c})">${x.icon}<i>${small(I.lock, 16)}</i></span>
      <h2>${esc(x.h)}</h2>
      <p>${esc(x.p(kind === 'awards' ? guestMedals() : 0))}</p>
      ${startBtns()}
      <div class="gp-free">Бесплатно. Поездки остаются в телефоне.</div>
    </section>`;
}
