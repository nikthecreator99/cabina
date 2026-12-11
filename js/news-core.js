// «Новости CABINA» (2.55, просьба Никиты 10.12.2026): общее для ленты в приложении (news.js) и страницы
// пересланной новости (data/news.html, news-page.js). Без экрана и без хранилища — только проверка и вид.
//
// Новости пишет только администратор от имени «CABINA»; люди с аккаунтом ставят реакции (один значок на новость).
// Комментариев и ответов нет. Кто поставил реакцию, не видит никто — с сервера приходят только числа и своя реакция.
import { esc } from './ui.js';

export const NEWS_TITLE_MAX = 120;
export const NEWS_BODY_MAX = 2000;
export const NEWS_LINK_MAX = 300;
export const PHOTO_MAX = 180000; // фото новости, байт JPEG (сервер принимает до 200 000; запрос к базе — до 256 КБ)
export const NEWS_PAGE = 30; // сколько новостей сервер отдаёт за раз
export const SITE = 'https://cabina-app.ru/';
// Ссылка на CABINA в RuStore — пустая, пока приложения там нет (кнопка «Скачать в RuStore» не показывается)
export const RUSTORE_URL = '';
export const ABOUT = 'Учёт рабочих часов машиниста и помощника';

// Пять значков реакций; ключи — те же, что на сервере (миграция 0020)
export const REACTIONS = [
  { k: 'like', e: '👍', name: 'Нравится' },
  { k: 'heart', e: '❤️', name: 'Сердце' },
  { k: 'fire', e: '🔥', name: 'Огонь' },
  { k: 'wow', e: '😮', name: 'Удивительно' },
  { k: 'sad', e: '😢', name: 'Грустно' },
];
const KINDS = new Set(REACTIONS.map((r) => r.k));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const newsId = (v) => (UUID.test(String(v ?? '')) ? String(v).toLowerCase() : '');

// Одна строка: без служебных символов и лишних пробелов
export const oneLine = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\s]+/g, ' ').trim().slice(0, max).trim();
// Текст с абзацами (как чистит сервер): переводы строк сохраняются, не больше одной пустой строки подряд
export function cleanBody(v, max = NEWS_BODY_MAX) {
  return String(v ?? '').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/ {2,}/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim().slice(0, max).trim();
}
// Ссылка на источник — только https, без пробелов и кавычек
export function cleanLink(v) {
  const s = String(v ?? '').trim();
  return s.length <= NEWS_LINK_MAX && /^https:\/\/[^\s<>"'`\\]+$/.test(s) ? s : '';
}
const when = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };
const count = (v) => (Number.isInteger(v) && v > 0 && v < 1e7 ? v : 0);

// Новость с сервера — непроверенное: всё через эту функцию, на экран — через esc()
export function cleanNews(x) {
  if (!x || typeof x !== 'object') return null;
  const id = newsId(x.id);
  const title = oneLine(x.title, NEWS_TITLE_MAX);
  const body = cleanBody(x.body);
  const at = when(x.at);
  if (!id || !body || at == null) return null; // заголовок необязателен (Никита 11.12.2026)
  const c = x.counts && typeof x.counts === 'object' ? x.counts : {};
  const counts = Object.fromEntries(REACTIONS.map((r) => [r.k, count(c[r.k])]));
  const photo = Number.isSafeInteger(x.photo) && x.photo > 0 ? x.photo : 0; // есть фото — номер его версии
  // Предложено пользователем (шаг 21): подпись — только если автор сам подписал; карточка (если его можно найти) проверяется в news.js
  const by = x.by && typeof x.by === 'object' ? { name: oneLine(x.by.name, 40), card: x.by.card && typeof x.by.card === 'object' ? x.by.card : null } : null;
  return { id, title, body, link: cleanLink(x.link), at, iso: String(x.at), edited: x.edited === true, counts, mine: KINDS.has(x.mine) ? x.mine : null, photo, by };
}

// Фото с сервера — непроверенное: только JPEG (base64 начинается с «/9j/»), иначе не показываем
export function photoSrc(b64) {
  const s = typeof b64 === 'string' ? b64.replace(/\s+/g, '') : '';
  return s.length <= 270000 && s.startsWith('/9j/') && /^[A-Za-z0-9+/]+=*$/.test(s) ? `data:image/jpeg;base64,${s}` : '';
}
// Строка под «CABINA» у предложенной новости (без рода: пол автора неизвестен)
export const byText = (by) => (by.name ? `Предложено: ${by.name}` : 'Предложено пользователем');
export const photoHtml = (src, alt = '') => (src ? `<img class="news-photo" src="${esc(src)}" alt="${esc(alt)}" decoding="async">` : '');
export const cleanFeed = (rows) => {
  const seen = new Set();
  return (Array.isArray(rows) ? rows : []).map(cleanNews).filter((n) => n && !seen.has(n.id) && seen.add(n.id)).slice(0, 500);
};

// Текст новости на экран: абзацы по пустой строке, переносы внутри абзаца
export const bodyHtml = (body) => body.split(/\n\n/).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
// Источник: имя сайта, без http и пути
export function linkLabel(link) {
  try { return new URL(link).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// Дата новости по Москве (так её видят все одинаково): «10 декабря, 14:05», другой год — с годом
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
export function newsDate(ms, now = Date.now()) {
  const d = new Date(ms + 3 * 3600e3);
  const y = new Date(now + 3 * 3600e3).getUTCFullYear();
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${d.getUTCFullYear() !== y ? ` ${d.getUTCFullYear()}` : ''}, ${hm}`;
}

// Короткое название новости: заголовок, а без него — начало текста (для строки в «Ещё», «Поделиться», вкладки браузера)
export function headOf(n) {
  if (n.title) return n.title;
  const s = n.body.replace(/\s+/g, ' ').trim();
  if (s.length <= 80) return s;
  const cut = s.slice(0, 80);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > 40 ? cut.slice(0, sp) : cut).replace(/[\s,.:;—-]+$/, '')}…`;
}
// Пересылка: ссылка на страницу новости и короткий текст (без имени и данных человека)
export const shareUrl = (id) => `${SITE}data/news.html?n=${id}`;
export function shareText(n) {
  const lead = n.body.replace(/\s+/g, ' ');
  return `${n.title ? `${n.title}\n\n` : ''}${lead.length > 220 ? `${lead.slice(0, 220).trim()}…` : lead}\n\nCABINA — ${ABOUT.toLowerCase()}`;
}

// Числа реакций: «1,2 тыс.» вместо длинных чисел
export const countText = (n) => (n >= 10000 ? `${Math.round(n / 1000)} тыс.` : n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} тыс.` : String(n));
