// «CABINA Плюс» (data/plus.html): страница подписки. Текст, цены, оферта и продавец — в самой разметке
// (их видит и проверяющий платёжного сервиса без скриптов). Здесь — только «Назад», выбор срока и кнопка оплаты.
// Оплата пока не подключена (PAY_LIVE = false): кнопка просит войти или честно говорит, что оплата подключается.
// Подключать — вместе с учётом подписки на сервере и изменениями в Роскомнадзор (платёжный сервис — получатель данных).
import { I } from './ui.js';
import { session } from './auth.js';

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
// Пока оплата не подключена, кнопка честно отвечает: войти в аккаунт / оплата подключается. Денег не берём.
pay.addEventListener('click', () => {
  const signed = !!session()?.sub;
  // ответ — над кнопкой, у выбора срока: прокрутить к нему
  requestAnimationFrame(() => status.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
  if (!signed) { status.textContent = 'Чтобы оплатить, войдите в аккаунт CABINA: Настройки → «Настройки аккаунта». Подписка привязывается к аккаунту.'; return; }
  if (!PAY_LIVE) { status.textContent = 'Оплата картой и через СБП подключается. Загляните чуть позже — деньги сейчас не списываются.'; return; }
});
document.querySelectorAll('input[name=plan]').forEach((r) => r.addEventListener('change', update));
update();
