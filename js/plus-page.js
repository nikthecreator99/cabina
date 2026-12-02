// «CABINA Плюс» (data/plus.html): страница подписки. Текст, цены, оферта и продавец — в самой разметке
// (их видит и проверяющий платёжного сервиса без скриптов). Здесь — только «Назад», выбор срока и кнопка оплаты.
// Оплата пока не подключена (PAY_LIVE = false): кнопка не нажимается, честно «скоро откроется».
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
function update() {
  pay.textContent = 'Оплатить ' + fmt(Number(plan().dataset.price));
  if (!PAY_LIVE) { pay.disabled = true; status.textContent = 'Приём оплаты скоро откроется.'; return; }
  const signed = !!session()?.sub;
  pay.disabled = !signed;
  status.textContent = signed ? '' : 'Чтобы оплатить, войдите в аккаунт CABINA: Настройки → «Настройки аккаунта».';
}
document.querySelectorAll('input[name=plan]').forEach((r) => r.addEventListener('change', update));
update();
