// «CABINA Плюс» (data/plus.html): страница подписки. Текст, цены, оферта и продавец — в самой разметке
// (их видит и проверяющий платёжного сервиса без скриптов). Здесь — «Назад», выбор срока, оплата, «Мой Плюс» и,
// у администратора, оплаты с чеками.
// Оплата — через сервис оплаты на нашем сервере (server/pay → ЮKassa). Срок Плюса знает только сервер (my_plus).
// PAY_LIVE = false: обычным людям кнопка честно говорит, что оплата подключается; администратор может платить, когда сервер
// включён (тестовый магазин ЮKassa — PAY_MODE=test). Включать для всех — после изменения уведомления в Роскомнадзор.
import { I, esc } from './ui.js';
import { session, rpc, myRole, payStatus, payCall } from './auth.js';

const PAY_LIVE = false;
const fmt = (n) => n.toLocaleString('ru-RU').replace(/ /g, ' ') + ' ₽';

// «Назад»: пришли из приложения (app.js кладёт отметку cabina-back с адресом этой страницы) — назад в тот же экран,
// иначе — в CABINA. Referer сайт не передаёт, поэтому на document.referrer не опираемся.
const back = document.querySelector('.plus-back');
back.innerHTML = I.left;
back.addEventListener('click', (e) => {
  let from = null;
  try { from = JSON.parse(sessionStorage.getItem('cabina-back')); } catch {}
  if (from && Date.now() - from.t < 30 * 60000 && from.url === location.pathname + location.search && history.length > 1) {
    e.preventDefault();
    history.back();
  }
});

const pay = document.querySelector('#plus-pay');
// 2.54.5: кнопка оплаты внизу появляется, когда долистали до тарифов, и дальше остаётся.
// Пока человек читает, что входит в Плюс, она не закрывает пятую часть маленького экрана.
const bar = document.querySelector('.plus-bar');
const buy = document.querySelector('.plus-buy');
if (bar && buy && 'IntersectionObserver' in window) {
  bar.classList.add('wait');
  const io = new IntersectionObserver((es) => {
    if (es.some((e) => e.isIntersecting)) { bar.classList.remove('wait'); io.disconnect(); }
  }, { rootMargin: '0px 0px -15% 0px' });
  io.observe(buy);
}
const status = document.querySelector('#plus-status');
const plan = () => document.querySelector('input[name=plan]:checked');
const payTxt = document.querySelector('#plus-pay-txt');
const payTerm = document.querySelector('#plus-pay-term');
// Цена на кнопке «добегает» до новой при смене срока (0,35 с); «Уменьшить движение» — сразу
const still = matchMedia('(prefers-reduced-motion: reduce)');
let shown = 0, raf = 0;
function showPrice(to) {
  cancelAnimationFrame(raf);
  if (still.matches || !shown) { shown = to; payTxt.textContent = 'Оплатить ' + fmt(to); return; }
  const from = shown, t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 350), v = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
    shown = v; payTxt.textContent = 'Оплатить ' + fmt(v);
    if (k < 1) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
function update() {
  showPrice(Number(plan().dataset.price));
  payTerm.textContent = plan().dataset.term;
  status.textContent = '';
}
// ---------------------------------------------------------------- состояние: вход, роль, включена ли оплата
const P = { admin: false, mode: 'off', busy: false };
const canPay = () => !!session()?.sub && P.mode !== 'off' && (PAY_LIVE || P.admin);
const say = (text) => {
  status.textContent = text;
  // ответ — над кнопкой, у выбора срока: прокрутить к нему
  requestAnimationFrame(() => status.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' }));
};
const day = (iso) => new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' });
const TERM = { 30: '1 месяц', 90: '3 месяца', 180: '6 месяцев', 365: '1 год' };
const RECEIPT = /^https:\/\/lknpd\.nalog\.ru\/api\/v1\/receipt\/[0-9]{10,12}\/[A-Za-z0-9]{4,40}\/print$/;
const okOrder = (o) => o && typeof o === 'object' && typeof o.id === 'string' && TERM[o.days] && Number.isFinite(o.amount);

pay.addEventListener('click', async () => {
  if (P.busy) return;
  if (!session()?.sub) { say('Чтобы оплатить, войдите в аккаунт CABINA: Настройки → «Настройки аккаунта». Подписка привязывается к аккаунту.'); return; }
  if (!canPay()) { say('Оплата картой и через СБП подключается. Загляните чуть позже — деньги сейчас не списываются.'); return; }
  P.busy = true; pay.disabled = true;
  say(P.mode === 'test' ? 'Тестовый магазин ЮKassa: деньги не списываются. Переходим к оплате…' : 'Переходим на защищённую страницу ЮKassa…');
  const r = await payCall('create', { days: Number(plan().dataset.days), ...(IN_APP ? { app: true } : {}) });
  const url = r?.ok ? r.data?.url : '';
  if (typeof url === 'string' && /^https:\/\/([a-z0-9-]+\.)*yoomoney\.ru\//.test(url)) {
    // С экрана «Домой» ЮKassa открывается поверх приложения; вернутся сюда же — тогда и проверим оплату
    if (IN_APP && typeof r.data.order === 'string') localStorage.setItem(PENDING, JSON.stringify({ order: r.data.order, t: Date.now() }));
    location.assign(url); return;
  }
  P.busy = false; pay.disabled = false;
  const code = r?.data?.error;
  say(!r ? 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.'
    : code === 'limit' ? 'Сегодня было много попыток оплаты. Попробуйте завтра или напишите нам: cabina.help@mail.ru.'
    : code === 'auth' ? 'Вход в аккаунт устарел. Откройте CABINA, войдите снова и вернитесь сюда.'
    : 'Не получилось начать оплату. Деньги не списаны — попробуйте ещё раз чуть позже.');
});

// ---------------------------------------------------------------- «Мой Плюс»: срок и оплаты (с чеком)
const mine = document.querySelector('#plus-mine');
async function loadMine() {
  if (!session()?.sub) return;
  const r = await rpc('my_plus');
  if (!r?.ok || !r.data) return;   // старый сервер без шага 19 или нет связи — блока нет
  const list = (Array.isArray(r.data.orders) ? r.data.orders : []).filter((o) => okOrder(o) && (o.status === 'paid' || o.status === 'refunded'));
  const active = r.data.active === true && typeof r.data.until === 'string';
  if (!active && !list.length) { mine.hidden = true; return; }
  document.querySelector('#plus-until').innerHTML = active
    ? `Действует до <b>${esc(day(r.data.until))}</b>`
    : 'Сейчас не подключён';
  document.querySelector('#plus-orders').innerHTML = list.length ? `<h3 class="plus-mine-h">Мои оплаты</h3><ul class="plus-orders">${list.map((o) => `
    <li><span class="plus-o-main"><b>${esc(TERM[o.days])} · ${esc(fmt(o.amount))}${o.test ? ' <em class="plus-o-test">тест</em>' : ''}</b>
      <small>${o.paid_at ? esc(day(o.paid_at)) : ''} · № ${esc(String(o.no || ''))}${o.status === 'refunded' ? ' · деньги возвращены' : ''}</small></span>
      ${typeof o.receipt === 'string' && RECEIPT.test(o.receipt)
        ? `<a class="plus-o-rc" href="${esc(o.receipt)}" target="_blank" rel="noopener noreferrer">Чек</a>`
        : `<span class="plus-o-wait">чек готовится</span>`}</li>`).join('')}</ul>` : '';
  mine.hidden = false;
}

// Оплату начали в CABINA с экрана «Домой» (на iPhone у неё свои данные, отдельно от браузера)
const IN_APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const PENDING = 'cabina-plus-pending';
const isId = (id) => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id);

// Спрашиваем сервер о заказе, пока ЮKassa не ответит (до ~20 с)
async function pollOrder(id) {
  if (!isId(id) || !session()?.sub || P.polling) return;
  P.polling = true;
  say('Проверяем оплату…');
  try {
    for (let i = 0; i < 8; i++) {
      const r = await payCall('check', { order: id });
      const st = r?.ok ? r.data?.status : null;
      if (st === 'paid') { localStorage.removeItem(PENDING); say('Оплачено. Спасибо! CABINA Плюс подключён.'); await loadMine(); return; }
      if (st === 'canceled') { localStorage.removeItem(PENDING); say('Оплата не прошла, деньги не списаны. Можно попробовать ещё раз.'); return; }
      await new Promise((ok) => setTimeout(ok, 2500));
    }
    say('Платёж ещё обрабатывается. Обновите страницу через минуту — Плюс включится сам.');
  } finally { P.polling = false; }
}

// Закрыли окно ЮKassa и снова видим приложение — проверяем заказ, который ждёт ответа (не дольше 2 часов)
function checkPending() {
  if (document.visibilityState !== 'visible') return;
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PENDING) || 'null'); } catch {}
  if (!p || !isId(p.order) || !(Date.now() - p.t < 2 * 3600000)) { localStorage.removeItem(PENDING); return; }
  pollOrder(p.order);
}

// Вернулись со страницы ЮKassa: ?order=… (&app=1 — платили из приложения с экрана «Домой»)
function checkReturn() {
  const q = new URLSearchParams(location.search);
  const id = q.get('order');
  if (!id) return false;
  history.replaceState(null, '', location.pathname);
  if (q.get('app') === '1' && !IN_APP) {
    // Мы в браузере, а данные человека — в приложении: не пускаем в «пустую» CABINA, просим вернуться
    document.querySelector('.plus').classList.add('plus-in-browser');
    document.querySelector('#plus-ret').hidden = false;
    return true;
  }
  pollOrder(id);
  return false;
}

// ---------------------------------------------------------------- администратор: режим оплаты, суммы, чеки «Мой налог»
const adm = document.querySelector('#plus-adm');
async function loadAdmin() {
  const r = await rpc('admin_plus_orders');
  if (!r?.ok || !r.data) return;
  const list = (Array.isArray(r.data.orders) ? r.data.orders : []).filter(okOrder);
  const mode = { off: 'выключена', test: 'тестовый магазин ЮKassa, деньги ненастоящие', live: 'настоящие деньги' }[P.mode];
  adm.innerHTML = `<h2 id="adm-h" class="plus-h">Оплаты</h2>
    <p class="plus-adm-sum">Видите только вы, как администратор.<br>Оплата: <b>${esc(mode)}</b>${PAY_LIVE ? '' : ' · для всех пока закрыта'}<br>
      За месяц: <b>${esc(fmt(Number(r.data.month) || 0))}</b> · за год: <b>${esc(fmt(Number(r.data.year) || 0))}</b> (лимит самозанятого — 2,4 млн ₽)<br>
      Без чека: <b>${esc(String(Number(r.data.no_receipt) || 0))}</b></p>
    <p class="plus-adm-hint">Чек выбивайте в «Мой налог» в день оплаты: услуга — «Доступ к CABINA Плюс на …», сумма, покупатель — физлицо. Ссылку на чек («Поделиться» → «Скопировать») вставьте сюда — покупатель увидит её у своей оплаты.</p>
    ${list.length ? `<ul class="plus-orders">${list.map((o) => `
      <li class="plus-adm-o"><span class="plus-o-main"><b>${esc(TERM[o.days])} · ${esc(fmt(o.amount))}${o.test ? ' <em class="plus-o-test">тест</em>' : ''}</b>
        <small>${o.paid_at ? esc(day(o.paid_at)) : ''} · № ${esc(String(o.no || ''))}${o.status === 'refunded' ? ' · возврат' : ''}${o.orphan ? ' · аккаунт удалён — верните деньги' : ''}</small></span>
        <span class="plus-adm-rc"><input type="url" inputmode="url" placeholder="https://lknpd.nalog.ru/…" aria-label="Ссылка на чек № ${esc(String(o.no || ''))}" value="${esc(typeof o.receipt === 'string' ? o.receipt : '')}" data-order="${esc(o.id)}">
        <button type="button" class="plus-adm-save" data-order="${esc(o.id)}">${o.receipt ? 'Сохранено' : 'Сохранить'}</button></span></li>`).join('')}</ul>`
      : '<p class="plus-adm-hint">Оплат пока нет.</p>'}`;
  adm.hidden = false;
}
adm.addEventListener('click', async (e) => {
  const b = e.target.closest('.plus-adm-save');
  if (!b) return;
  const input = adm.querySelector(`input[data-order="${CSS.escape(b.dataset.order)}"]`);
  const url = input.value.trim();
  if (url && !RECEIPT.test(url)) { b.textContent = 'Не та ссылка'; input.focus(); return; }
  b.disabled = true;
  const r = await rpc('admin_plus_receipt', { p_order: b.dataset.order, p_url: url });
  b.disabled = false;
  b.textContent = r?.ok ? 'Сохранено' : 'Ошибка';
});

async function init() {
  if (checkReturn()) return;
  if (!session()?.sub) return;
  checkPending();
  document.addEventListener('visibilitychange', checkPending);
  const [role, st] = await Promise.all([myRole(), payStatus()]);
  P.admin = role === 'admin';
  P.mode = st?.ok && ['test', 'live'].includes(st.data?.mode) ? st.data.mode : 'off';
  loadMine();
  if (P.admin) loadAdmin();
}
document.querySelectorAll('input[name=plan]').forEach((r) => r.addEventListener('change', update));
update();
init();
