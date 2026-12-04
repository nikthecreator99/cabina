// «Подключить ПЛЮС» и пометки «доступно с ПЛЮС» (просьба Никиты 04.12.2026: «пока только для админа, чтобы я посмотрел»).
// Видит только администратор (та же отметка роли admin, что у Премиума — premiumOk в avatar-edit.js); у остальных — пусто,
// приложение не меняется. Функции подпиской пока НЕ закрыты: это только вид. Нажатие — страница data/plus.html (data-act="plus-go",
// обрабатывает app.js первым, поэтому пометка работает и внутри других кнопок).
// Свой модуль без тяжёлых импортов: его берут stats.js, learn.js, payslip.js, avatar-edit.js и профиль.
import { session } from './auth.js';

const PREM_KEY = 'cabina-premium-dev'; // то же, что в avatar-edit.js
export function plusPreview() {
  try { const s = session(); return !!s && localStorage.getItem(PREM_KEY) === s.sub; } catch { return false; }
}

const PLUS_MARK = '<svg class="plus-mk" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>';

// Пометка «доступно с ПЛЮС». span, а не button: её ставят и внутрь других кнопок.
export function plusTag(cls = '') {
  if (!plusPreview()) return '';
  return `<span class="plus-tag${cls ? ` ${cls}` : ''}" data-act="plus-go" role="link" tabindex="0" aria-label="Доступно с CABINA Плюс — открыть">${PLUS_MARK}<span>доступно с <b>ПЛЮС</b></span></span>`;
}

// Карточка «Подключить ПЛЮС» в профиле, под карточкой человека.
export function plusProfileHtml() {
  if (!plusPreview()) return '';
  return `<button class="plus-cta" id="pr-plus" data-act="plus-go" aria-label="Подключить CABINA Плюс">
    <span class="plus-cta-txt"><span class="plus-cta-k">CABINA ${PLUS_MARK}</span><b>Подключить ПЛЮС</b><small>Листок, статистика, обучение, персонажи</small></span>
    <span class="plus-cta-go" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
  </button>`;
}
