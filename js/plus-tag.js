// «Подключить ПЛЮС» и пометки «доступно с ПЛЮС» (просьба Никиты 04.12.2026: «пока только для админа, чтобы я посмотрел»).
// Видит только администратор (та же отметка роли admin, что у Премиума — premiumOk в avatar-edit.js); у остальных — пусто,
// приложение не меняется. Функции подпиской пока НЕ закрыты: это только вид. Нажатие — страница data/plus.html (data-act="plus-go",
// обрабатывает app.js первым, поэтому пометка работает и внутри других кнопок).
// Свой модуль без тяжёлых импортов: его берут stats.js, learn.js, payslip.js и профиль (у персонажа пометки нет — Никита 04.12.2026).
import { session } from './auth.js';

const PREM_KEY = 'cabina-premium-dev'; // то же, что в avatar-edit.js
// Плюс оплачен и не истёк — срок знает сервер (my_plus), в телефоне — копия ответа (avatar-edit.js, тот же ключ).
export function plusOn() {
  try { const s = session(); const t = s && Date.parse(localStorage.getItem('cabina-plus-' + s.sub) || ''); return !!t && t > Date.now(); } catch { return false; }
}
export function plusPreview() {
  try { const s = session(); return !!s && localStorage.getItem(PREM_KEY) === s.sub; } catch { return false; }
}


// Пометка «доступно с ПЛЮС». span, а не button: её ставят и внутрь других кнопок.
export function plusTag(cls = '') {
  if (!plusPreview()) return '';
  return `<span class="plus-tag${cls ? ` ${cls}` : ''}" data-act="plus-go" role="link" tabindex="0" aria-label="Доступно с CABINA Плюс — открыть"><span>доступно с <b>ПЛЮС</b></span></span>`;
}

// Карточка в профиле, под карточкой человека. 2.54.2 (Никита 10.12.2026): у кого Плюс — та же плашка, но «Подписка активна» и дата окончания
// (видят все, у кого Плюс по серверу); у остальных — «Подключить ПЛЮС», пока только администратору.
const DATE = (iso) => { try { return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Moscow' }); } catch { return ''; } };
export function plusProfileHtml() {
  const on = plusOn();
  if (!on && !plusPreview()) return '';
  const until = on ? DATE(localStorage.getItem('cabina-plus-' + session().sub)) : '';
  const title = on ? 'Подписка активна' : 'Подключить ПЛЮС';
  const sub = on ? (until ? `до ${until}` : 'CABINA Плюс подключён') : 'Листок, статистика, обучение, персонажи';
  return `<button class="plus-cta${on ? ' on' : ''}" id="pr-plus" data-act="plus-go" aria-label="${on ? `CABINA Плюс: подписка активна${until ? ` до ${until}` : ''}` : 'Подключить CABINA Плюс'}">
    <span class="plus-cta-txt"><span class="plus-cta-k">CABINA ПЛЮС</span><b>${title}</b><small>${sub}</small></span>
    <span class="plus-cta-go" aria-hidden="true">${on
      ? '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'
      : '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'}</span>
  </button>`;
}
