// Страница политики для магазина (data/shop-privacy.html). Текст — тот же, что в приложении
// (policyHtml в legal.js), поэтому отдельная копия не расходится с ним при новой редакции.
import { policyHtml } from './legal.js';

document.querySelector('#policy').innerHTML = policyHtml();

// Пришли со страницы подписки (data/plus.html) — «Назад» ведёт туда, а не в магазин
if (new URLSearchParams(location.search).get('from') === 'plus') {
  const back = document.querySelector('main > a');
  back.href = 'plus.html';
  back.textContent = '← CABINA Плюс';
}
