// «Новости CABINA» (2.55, просьба Никиты 10.12.2026): лента в приложении.
// Пишет только администратор (роль admin на сервере) — от имени «CABINA», без имени автора.
// Читают все, даже без аккаунта; реакции (один значок на новость) — с аккаунтом и согласием privacy-9.
// Комментариев, ответов и переписки нет (149-ФЗ). Кто поставил реакцию, не видит никто — только числа.
// Переслать — системным «Поделиться» телефона: ссылка на страницу новости data/news.html?n=… (через WhatsApp, Telegram, СМС
// самого человека, не через наш сервер). Сервер — миграция 0020. В телефоне хранится только время последней прочитанной
// новости (`cabina-news-seen`, для точки «новое») и скрытая карточка на главной — больше ничего.
import { I, esc, small, pageHead, openLayer, closeLayer, sheet, toast, confirmDialog, layerCount, tileHtml } from './ui.js';
import { legalReady } from './legal.js';
import { S, saveNewsSaved } from './store.js';
import { session, rpc, rpcOpen, errorText } from './auth.js';
import { ensureConsent, personRowHtml, colleaguesClick } from './colleagues.js';
import { adminOk } from './avatar-edit.js';
import { REACTIONS, NEWS_TITLE_MAX, NEWS_BODY_MAX, NEWS_PAGE, cleanFeed, cleanNews, newsId, oneLine, cleanBody, cleanLink,
  bodyHtml, linkLabel, newsDate, shareUrl, shareText, countText, PHOTO_MAX, photoSrc, photoHtml, byText } from './news-core.js';

const SEEN_KEY = 'cabina-news-seen';
const N = { list: null, at: 0, err: '', loading: null, more: false, busy: false, fresh: new Set(), tab: 'all', q: '', found: null,
  sug: 'off', mine: null, pending: 0 }; // sug — можно ли мне предлагать (шаг 21): on / plus / off
let rerender = () => {};
let goPage = () => {};
let leavePage = () => {};
export function initNews(h) { rerender = h.rerender || rerender; goPage = h.go || goPage; leavePage = h.leave || leavePage; }

const notReady = (r) => r && (r.status === 404 || /^(PGRST20\d|42883|42P01|42703)$/.test(String(r.data?.code || '')));
const msgOf = (r) => String(r?.data?.message || '');
const OFFLINE = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
export function newsError(r) {
  if (!r) return OFFLINE;
  if (notReady(r)) return 'Новости на сервере ещё не включены.';
  const m = msgOf(r);
  if (/cabina: not found/.test(m)) return 'Новость не найдена — возможно, её уже удалили.';
  if (/cabina: bad photo/.test(m)) return 'Фото не подошло. Выберите другое (JPEG, PNG или снимок с камеры).';
  if (/cabina: suggest off/.test(m)) return 'Предлагать новости пока нельзя.';
  if (/cabina: plus required/.test(m)) return 'Предлагать новости могут подписчики CABINA Плюс.';
  if (/cabina: limit/.test(m)) return 'Сегодня вы уже предложили 3 новости (или 5 ждут проверки). Попробуйте завтра.';
  if (/cabina: name/.test(m)) return 'Напишите подпись — имя, которое увидят все.';
  if (/cabina: empty/.test(m)) return 'Напишите заголовок (от 3 знаков) и текст новости.';
  if (/consent required/.test(m)) return 'Сначала примите новую редакцию согласия.';
  return errorText(r);
}

// Ленту показываем, только когда сервер её отдаёт (старый сервер без шага 20 — ни строки, ни карточки)
export const newsOn = () => legalReady() && Array.isArray(N.list);

export function loadNews({ force = false } = {}) {
  if (!legalReady()) return Promise.resolve(null);
  if (N.loading) return N.loading;
  if (!force && N.list && Date.now() - N.at < 120e3) return Promise.resolve(N.list);
  if (!force && N.err && Date.now() - N.at < 120e3) return Promise.resolve(N.list);
  const before = sig();
  N.loading = (async () => {
    const r = await rpcOpen('news_feed', {});
    N.at = Date.now();
    if (!r?.ok) { N.err = !r ? 'offline' : notReady(r) ? 'server' : 'error'; if (N.err === 'server') N.list = null; return N.list; }
    const page = cleanFeed(r.data);
    // уже подгруженные «Показать ещё» не теряем: новые сверху, старше — как были
    const older = (N.list || []).filter((x) => page.length && x.at < page.at(-1).at && !page.some((p) => p.id === x.id));
    N.list = [...page, ...older]; N.err = '';
    N.more = Array.isArray(r.data) && r.data.length >= NEWS_PAGE;
    return N.list;
  })().finally(() => { N.loading = null; });
  return N.loading.then((l) => { if (sig() !== before && !layerCount()) rerender(); return l; });
}
const sig = () => (N.list ? JSON.stringify(N.list) + N.more : String(N.err));

// ---------------------------------------------------------------- «новое»
function seenAt() { try { const v = Number(localStorage.getItem(SEEN_KEY)); return Number.isFinite(v) && v > 0 ? v : null; } catch { return null; } }
function setSeen(ms) { try { if (ms > (seenAt() || 0)) localStorage.setItem(SEEN_KEY, String(ms)); } catch {} }
// Новые — позже последней прочитанной; кто ещё не открывал ленту — за последние 7 дней
export function newsUnseen(now = Date.now()) {
  if (!newsOn()) return [];
  const since = seenAt() ?? now - 7 * 864e5;
  return N.list.filter((x) => x.at > since);
}
export function markNewsSeen() { if (N.list?.length) setSeen(N.list[0].at); }

// Плитка в Профиле (решения Никиты 10–11.12.2026: не на главной, а в Профиле + точка на вкладке «Профиль»).
// Видна, пока новости есть; непрочитанные — «Новых: N» и красная точка, открыли ленту — прочитано.
export function newsTileHtml() {
  if (!newsOn() || (!N.list.length && !adminOk())) return '';
  const fresh = newsUnseen().length;
  const sub = fresh ? `Новых: ${fresh}` : N.list.length ? 'Всё прочитано' : 'Написать первую';
  return tileHtml({ id: 'news-card', page: 'news', ico: '<img class="news-logo" src="icons/icon-192.png" alt="" width="40" height="40" decoding="async">',
    title: 'Новости', sub, badge: fresh ? '<span class="bell-dot news-dot pr-tile-badge" aria-hidden="true"></span>' : '', label: `Новости CABINA${fresh ? `, новых: ${fresh}` : ''}` });
}

// Строка в «Ещё»
export function newsRowHtml() {
  if (!newsOn() || (!N.list.length && !adminOk())) return ''; // новостей нет — строки нет (администратору — есть: написать первую)
  const fresh = newsUnseen().length;
  const last = N.list[0];
  const sub = fresh ? `Новых: ${fresh}` : last ? last.title : 'Индексация, законы о труде, новое в CABINA';
  return `<button class="row" data-act="go" data-page="news" data-key="news" id="extra-news"><span class="ico news-ico"><img src="icons/icon-192.png" alt="" width="28" height="28" decoding="async"></span>
    <div class="grow"><div class="t1">Новости CABINA</div><div class="t2${fresh ? ' news-new' : ''}">${esc(sub)}</div></div>${fresh ? '<span class="bell-dot news-dot" aria-hidden="true"></span>' : ''}${small(I.right, 18)}</button>`;
}

// ---------------------------------------------------------------- фото (11.12.2026, просьба Никиты)
// Фото приходит отдельно от ленты (лента остаётся лёгкой) и хранится только в памяти, пока открыто приложение.
const PH = new Map(); // `${id}:${версия}` → data:-адрес ('' — не загрузилось)
const phKey = (n) => `${n.id}:${n.photo}`;
async function loadPhoto(n) {
  const key = phKey(n);
  if (PH.has(key)) return;
  PH.set(key, null);
  const r = await rpcOpen('news_photo', { p_id: n.id });
  const src = r?.ok ? photoSrc(r.data) : '';
  if (!r?.ok) PH.delete(key); else PH.set(key, src);
  for (const box of document.querySelectorAll(`.news-photo-box[data-ph="${key}"]`)) {
    if (src) { box.innerHTML = photoHtml(src, n.title); box.classList.remove('wait'); } else if (r?.ok) box.remove();
  }
}
function photoBoxHtml(n) {
  if (!n.photo) return '';
  const src = PH.get(phKey(n));
  if (src === '') return '';
  if (!src) queueMicrotask(() => loadPhoto(n));
  return `<div class="news-photo-box${src ? '' : ' wait'}" data-ph="${esc(phKey(n))}">${src ? photoHtml(src, n.title) : ''}</div>`;
}

// Снимок из телефона → JPEG не больше PHOTO_MAX, перерисованный заново: EXIF (место съёмки, модель телефона) не уходит
async function photoFromFile(file) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('type');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    for (const side of [1600, 1280, 1024, 800, 640]) {
      const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // у PNG с прозрачностью — белый фон
      g.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.85, 0.75, 0.65]) {
        const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
        if (blob && blob.size <= PHOTO_MAX && blob.size >= 1000) {
          const b64 = await new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = no; fr.readAsDataURL(blob); });
          return b64;
        }
      }
    }
    throw new Error('size');
  } finally { URL.revokeObjectURL(url); }
}

// ---------------------------------------------------------------- сохранённые и поиск (11.12.2026, просьба Никиты)
// Сохранённые — копии новостей только в этом телефоне (meta newsSaved, входит в резервную копию). Удалили новость на сервере —
// копия остаётся у человека. Фото не копируем: оно подгружается с сервера, пока новость там есть.
const SAVED_MAX = 300;
const savedRaw = () => (Array.isArray(S.newsSaved) ? S.newsSaved : []);
export const savedList = () => cleanFeed(savedRaw());
const isSaved = (id) => savedRaw().some((x) => x?.id === id);
const rawOf = (n) => ({ id: n.id, title: n.title, body: n.body, link: n.link || null, at: n.iso, edited: n.edited, photo: n.photo || null });
async function toggleSave(id) {
  if (isSaved(id)) {
    await saveNewsSaved(savedRaw().filter((x) => x?.id !== id));
    toast('Убрано из сохранённых');
    return;
  }
  const n = find(id) || (N.found?.list || []).find((x) => x.id === id);
  if (!n) return;
  await saveNewsSaved([rawOf(n), ...savedRaw()].slice(0, SAVED_MAX));
  toast('Сохранено — в «Новости» → «Сохранённые»');
}

// Поиск: сразу — по тому, что уже в телефоне (лента и сохранённые), через 0,6 с — по всем новостям на сервере (от 2 знаков)
const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е');
const qOf = () => norm(oneLine(N.q, 60));
const matches = (n, q) => !q || norm(n.title).includes(q) || norm(n.body).includes(q);
let findTimer = 0;
function scheduleFind() {
  clearTimeout(findTimer);
  const q = qOf();
  if (N.tab !== 'all' || q.length < 2 || !legalReady()) { N.found = null; return; }
  if (N.found?.q === q) return;
  N.found = { q, list: null };
  findTimer = setTimeout(async () => {
    if (qOf() !== q) return;
    const r = await rpcOpen('news_search', { p_q: q });
    if (qOf() !== q) return;
    N.found = { q, list: r?.ok ? cleanFeed(r.data) : [], err: r?.ok ? '' : newsError(r) };
    paintList();
  }, 600);
}
function paintList() {
  const box = document.getElementById('news-body');
  if (box) box.innerHTML = bodyListHtml(adminOk());
}
export function newsInput(t) {
  if (t.id !== 'news-q') return false;
  N.q = t.value;
  scheduleFind();
  paintList();
  const x = t.parentElement.querySelector('.search-x');
  if (N.q && !x) t.parentElement.insertAdjacentHTML('beforeend', `<button class="search-x" data-act="news-q-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>`);
  else if (!N.q && x) x.remove();
  return true;
}
export function newsReset() { N.q = ''; N.found = null; N.tab = 'all'; clearTimeout(findTimer); }

// ---------------------------------------------------------------- экран
function reactHtml(n) {
  return `<div class="news-reacts" role="group" aria-label="Реакции">${REACTIONS.map((r) => {
    const c = n.counts[r.k];
    const on = n.mine === r.k;
    return `<button class="news-r${on ? ' on' : ''}${c ? '' : ' zero'}" data-act="news-react" data-id="${esc(n.id)}" data-k="${r.k}" aria-pressed="${on}"
      aria-label="${esc(r.name)}${c ? `: ${c}` : ''}${on ? ' — ваша реакция' : ''}"><span class="news-e" aria-hidden="true">${r.e}</span>${c ? `<span class="news-c">${esc(countText(c))}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
// «Предложено …» (шаг 21): имя — только если автор подписал; нажать — только если его можно найти (карточка пришла с сервера)
function byHtml(n) {
  if (!n.by) return '';
  const card = n.by.name && n.by.card ? n.by.card : null;
  return card ? `<button class="news-sugg link-btn" data-act="news-author" data-id="${esc(n.id)}">${esc(byText(n.by))}</button>`
    : `<div class="news-sugg">${esc(byText(n.by))}</div>`;
}
function saveBtn(n) {
  const on = isSaved(n.id);
  return `<button class="icon-btn news-save${on ? ' on' : ''}" data-act="news-save" data-id="${esc(n.id)}" aria-pressed="${on}" aria-label="${on ? 'Убрать из сохранённых' : 'Сохранить новость'}">${small(I.bookmark, 20)}</button>`;
}
// live = false — копия из «Сохранённых», которой уже нет в ленте: без реакций и кнопок администратора
function itemHtml(n, admin, live = true) {
  admin = admin && live;
  const src = n.link ? `<a class="news-src" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">${small(I.external, 16)} Источник: ${esc(linkLabel(n.link))}</a>` : '';
  return `<article class="news-item${N.fresh.has(n.id) ? ' fresh' : ''}" data-id="${esc(n.id)}">
    <header class="news-by"><img class="news-logo" src="icons/icon-192.png" alt="" width="36" height="36" decoding="async">
      <div class="grow"><div class="t1">CABINA</div><div class="t2">${esc(newsDate(n.at))}${n.edited ? ' · изменено' : ''}</div>${byHtml(n)}</div>
      ${admin ? `<button class="icon-btn" data-act="news-edit" data-id="${esc(n.id)}" aria-label="Изменить новость">${small(I.edit, 18)}</button>
        <button class="icon-btn" data-act="news-del" data-id="${esc(n.id)}" aria-label="Удалить новость">${small(I.trash, 18)}</button>` : ''}</header>
    <h2 class="news-title">${esc(n.title)}</h2>
    ${photoBoxHtml(n)}
    <div class="news-body">${bodyHtml(n.body)}</div>
    ${src}
    <div class="news-foot">${live ? reactHtml(n) : '<div class="news-reacts"></div>'}${saveBtn(n)}<button class="icon-btn news-share" data-act="news-share" data-id="${esc(n.id)}" aria-label="Переслать новость">${small(I.share, 20)}</button></div>
  </article>`;
}

export function renderNews() {
  const admin = adminOk();
  const head = pageHead('Новости CABINA', { back: true });
  if (!legalReady()) return `${head}<div class="empty"><div class="em-ico">${I.info}</div><b>Новости скоро появятся</b></div>`;
  if (!N.list && !N.loading && !(N.err && Date.now() - N.at < 30e3)) loadNews({ force: true });
  const list = N.list;
  const saved = savedRaw().length;
  if (N.tab === 'saved' && !saved) N.tab = 'all';
  const mineN = N.mine?.list.length || 0;
  const top = `${admin ? `<button class="btn btn-primary" data-act="news-new" id="news-new">${small(I.plus, 18)} Написать новость</button>` : ''}
    ${N.sug !== 'off' ? `<button class="btn btn-plain" data-act="news-suggest" id="news-suggest">${small(I.idea, 18)} Предложить новость</button>` : ''}
    ${admin && N.pending ? `<button class="row news-row" data-act="news-review" id="news-review"><span class="ico" style="--c:var(--accent)">${I.idea}</span><div class="grow"><div class="t1">Предложения на проверке</div><div class="t2">Ждут вашего решения: ${N.pending}</div></div><span class="bell-dot" aria-hidden="true"></span>${small(I.right, 18)}</button>` : ''}
    ${mineN ? `<button class="row news-row" data-act="news-mine" id="news-mine"><span class="ico" style="--c:var(--ok)">${I.note}</span><div class="grow"><div class="t1">Мои предложения</div><div class="t2">${N.mine.unseen ? `Новых решений: ${N.mine.unseen}` : `Всего: ${mineN}`}</div></div>${N.mine.unseen ? '<span class="bell-dot" aria-hidden="true"></span>' : ''}${small(I.right, 18)}</button>` : ''}`;
  const search = (list && list.length) || saved ? `<div class="search news-search"><span aria-hidden="true">${small(I.search, 18)}</span><input type="search" class="input" id="news-q" placeholder="Поиск по новостям" autocomplete="off" enterkeyhint="search" maxlength="60" value="${esc(N.q)}" aria-label="Поиск по новостям">${N.q ? `<button class="search-x" data-act="news-q-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>` : ''}</div>` : '';
  const tabs = saved ? `<div class="seg news-tabs" id="news-tabs" role="group" aria-label="Какие новости показать">
      <button data-act="news-tab" data-v="all" aria-pressed="${N.tab === 'all'}">Все</button>
      <button data-act="news-tab" data-v="saved" aria-pressed="${N.tab === 'saved'}">${small(I.bookmark, 16)} Сохранённые · ${saved}</button></div>` : '';
  const body = N.tab === 'saved' || (list && list.length) ? `<div id="news-body">${bodyListHtml(admin)}</div>`
    : list ? `<div class="empty"><div class="em-ico">${I.info}</div><b>Новостей пока нет</b><p>Здесь появятся новости об индексации, законах о труде и новом в CABINA.</p></div>`
      : `<div class="hint" id="news-load">${N.err ? esc(N.err === 'server' ? 'Новости на сервере ещё не включены.' : N.err === 'offline' ? OFFLINE : 'Не удалось загрузить новости. Попробуйте позже.') : 'Загружаем новости…'}</div>`;
  return `${head}${top}${search}${tabs}${body}
    <p class="hint news-about">Новости публикует CABINA. Комментариев нет. Реакции видны только числами — кто их поставил, не видит никто${session() ? '' : '. Поставить реакцию можно с аккаунтом'}.</p>`;
}

// Список под поиском: вкладка «Все» или «Сохранённые», с учётом строки поиска
function bodyListHtml(admin) {
  const q = qOf();
  const live = new Map((N.list || []).map((n) => [n.id, n]));
  if (N.tab === 'saved') {
    const items = savedList().map((n) => live.get(n.id) || n).filter((n) => matches(n, q));
    return items.length ? `<div class="news-list" id="news-list">${items.map((n) => itemHtml(n, admin, live.has(n.id))).join('')}</div>`
      : `<div class="hint news-none" id="news-none">${q ? 'Среди сохранённых такого нет.' : 'Сохранённых новостей нет.'}</div>`;
  }
  if (!q) {
    return `<div class="news-list" id="news-list">${(N.list || []).map((n) => itemHtml(n, admin)).join('')}</div>
      ${N.more ? `<button class="btn btn-plain" data-act="news-more" id="news-more">Показать ещё</button>` : ''}`;
  }
  const found = N.found?.q === q && N.found.list ? N.found.list : [];
  const seen = new Set();
  const items = [...(N.list || []).filter((n) => matches(n, q)), ...found].filter((n) => !seen.has(n.id) && seen.add(n.id))
    .sort((a, b) => b.at - a.at);
  if (items.length) return `<div class="news-list" id="news-list">${items.map((n) => itemHtml(n, admin)).join('')}</div>`;
  const waiting = q.length >= 2 && N.found?.q === q && !N.found.list;
  return `<div class="hint news-none" id="news-none">${waiting ? 'Ищем…' : N.found?.err ? esc(N.found.err) : q.length < 2 ? 'Напишите хотя бы 2 буквы.' : 'Ничего не нашли. Попробуйте другое слово.'}</div>`;
}

// Открыли ленту: свежие подсвечиваем и считаем прочитанными
// Можно ли мне предлагать, мои предложения, у администратора — сколько ждёт (старый сервер без шага 21 — ничего этого нет)
async function loadSuggest() {
  if (!session() || !legalReady()) { N.sug = 'off'; N.mine = null; N.pending = 0; return; }
  const [st, mine, pend] = await Promise.all([rpc('news_suggest_state'), rpc('my_news_suggestions'), adminOk() ? rpc('admin_news_pending') : null]);
  const before = `${N.sug}|${JSON.stringify(N.mine)}|${N.pending}`;
  N.sug = st?.ok && ['on', 'plus'].includes(st.data) ? st.data : 'off';
  N.mine = mine?.ok && mine.data && Array.isArray(mine.data.list) ? { list: mine.data.list.map(cleanSug).filter(Boolean), unseen: Number.isInteger(mine.data.unseen) ? mine.data.unseen : 0 } : null;
  N.pending = pend?.ok && Number.isInteger(pend.data) && pend.data > 0 ? pend.data : 0;
  if (before !== `${N.sug}|${JSON.stringify(N.mine)}|${N.pending}` && !layerCount()) rerender();
}
const SUG_STATES = new Set(['new', 'rejected', 'published']);
function cleanSug(x) {
  if (!x || typeof x !== 'object') return null;
  const id = newsId(x.id);
  const title = oneLine(x.title, NEWS_TITLE_MAX);
  const body = cleanBody(x.body);
  if (!id || !title || !body || !SUG_STATES.has(x.state)) return null;
  return { id, title, body, link: cleanLink(x.link), photo: x.photo === true, name: x.sign === true ? oneLine(x.name, 40) : '',
    state: x.state, news: newsId(x.news), at: typeof x.at === 'string' ? Date.parse(x.at) || 0 : 0 };
}

export function newsEnter() {
  loadSuggest();
  N.fresh = new Set(newsUnseen().map((x) => x.id));
  markNewsSeen();
  loadNews({ force: true }).then((l) => {
    if (!l) return;
    for (const x of newsUnseen()) N.fresh.add(x.id);
    markNewsSeen();
  });
}

// ---------------------------------------------------------------- действия
function guestSheet() {
  const el = openLayer(sheet({ title: 'Реакции — с аккаунтом', body: `<p>Читать новости можно и так, а поставить реакцию — с аккаунтом: так одна реакция остаётся одной.
    Кто её поставил, не видит никто — только числа. Записи из телефона при этом никуда не уходят.</p>`,
  foot: '<button class="btn btn-primary" data-act="news-acc">Войти или создать аккаунт</button>' }));
  el.querySelector('[data-act="news-acc"]').addEventListener('click', () => { closeLayer(el); goPage('account'); });
}

async function guarded(name, args) {
  let r = await rpc(name, args);
  if (r && !r.ok && /consent required/.test(msgOf(r))) {
    if (!(await ensureConsent())) return null;
    r = await rpc(name, args);
  }
  if (!r?.ok) { toast(newsError(r), { error: true, ms: 5000 }); return null; }
  return r;
}
const put = (n) => { if (n && N.list) N.list = N.list.map((x) => (x.id === n.id ? n : x)); };
const find = (id) => (N.list || []).find((x) => x.id === id);

async function react(id, k) {
  if (!session()) { guestSheet(); return; }
  const n = find(id);
  if (!n) return;
  const r = await guarded('news_react', { p_id: id, p_kind: n.mine === k ? null : k });
  if (!r) return;
  put(cleanNews(r.data));
  rerender();
}

async function share(id) {
  const n = find(id);
  if (!n) return;
  const url = shareUrl(n.id);
  const text = shareText(n);
  if (navigator.share) {
    try { await navigator.share({ title: n.title, text, url }); } catch {}
    return;
  }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Текст и ссылка скопированы — вставьте коллеге в чат'); }
  catch { toast(url, { ms: 8000 }); }
}

// Окно новости для администратора: заголовок, фото, текст, ссылка на источник → {title, body, link, photo} или undefined.
// photo: undefined — фото не трогали, null — убрать, строка — новое фото (JPEG в base64)
function formSheet({ title = '', body = '', link = '', ok, head, photoSrc: had = '', suggest = false }) {
  return new Promise((resolve) => {
    let result;
    let photo; // undefined — как было
    let shown = had;
    const el = openLayer(sheet({ title: head, tall: true, body: `
      <div class="field"><label for="nw-title">Заголовок</label><input class="input" id="nw-title" maxlength="${NEWS_TITLE_MAX}" value="${esc(title)}" placeholder="Например: Индексация с 1 января" autocomplete="off"></div>
      <div class="field"><span class="label">Фото <span class="opt">необязательно</span></span>
        <div class="nw-photo" id="nw-photo"></div>
        <div class="nw-pick-row"><label class="btn btn-plain nw-pick" id="nw-pick-l"><input type="file" accept="image/*" id="nw-pick" hidden>${small(I.image, 18)} <span id="nw-pick-t">Добавить фото</span></label></div>
        <span class="hint">Без людей крупным планом, номеров локомотивов и поездов, документов «ДСП». Место съёмки из фото не уходит.</span></div>
      <div class="field"><label for="nw-body">Текст</label><textarea class="input idea-text" id="nw-body" rows="8" maxlength="${NEWS_BODY_MAX}" placeholder="Коротко и по делу. Пустая строка — новый абзац.">${esc(body)}</textarea>
        <span class="idea-count hint" id="nw-count" aria-live="polite">${body.length} / ${NEWS_BODY_MAX}</span></div>
      <div class="field"><label for="nw-link">Ссылка на источник <span class="opt">необязательно</span></label><input class="input" id="nw-link" inputmode="url" maxlength="300" value="${esc(link)}" placeholder="https://…" autocomplete="off"></div>
      ${suggest ? `<div class="field nw-sign"><div class="acc-consent"><input type="checkbox" id="nw-sign"><label for="nw-sign">Подписать моим именем</label></div>
        <input class="input" id="nw-name" maxlength="40" value="${esc(signName())}" placeholder="Например: Иван П." autocomplete="off" hidden>
        <span class="hint" id="nw-sign-hint">Без галочки новость выйдет от «CABINA» с пометкой «Предложено пользователем» — кто вы, не увидит никто, кроме администратора CABINA.</span></div>` : ''}
      <div class="notice">${I.alert}<div>${suggest ? 'Новость появится только после проверки администратором CABINA — он может поправить текст или отказать.' : 'Новость увидят все — даже без аккаунта, от имени «CABINA».'} Только открытые сведения со ссылкой на источник: приказ, колдоговор, официальное сообщение. Без слухов, документов «ДСП», имён и номеров поездов.</div></div>`,
    foot: `<button class="btn btn-primary" data-act="nw-ok" id="nw-ok">${esc(ok)}</button>` }), { onClose: () => resolve(result) });
    const t = el.querySelector('#nw-title');
    const b = el.querySelector('#nw-body');
    const l = el.querySelector('#nw-link');
    const sg = el.querySelector('#nw-sign');
    const nm = el.querySelector('#nw-name');
    sg?.addEventListener('change', () => {
      nm.hidden = !sg.checked;
      el.querySelector('#nw-sign-hint').textContent = sg.checked ? 'Эту подпись увидят все под новостью. Если вас можно найти в «Коллегах», по ней откроется ваша карточка.'
        : 'Без галочки новость выйдет от «CABINA» с пометкой «Предложено пользователем» — кто вы, не увидит никто, кроме администратора CABINA.';
      if (sg.checked) nm.focus();
    });
    b.addEventListener('input', () => { el.querySelector('#nw-count').textContent = `${b.value.length} / ${NEWS_BODY_MAX}`; });
    const box = el.querySelector('#nw-photo');
    const drawPhoto = () => {
      box.innerHTML = shown ? `${photoHtml(shown)}<button type="button" class="btn btn-plain nw-unphoto" id="nw-unphoto">${small(I.trash, 16)} Убрать фото</button>` : '';
      el.querySelector('#nw-pick-t').textContent = shown ? 'Заменить фото' : 'Добавить фото';
      box.querySelector('#nw-unphoto')?.addEventListener('click', () => { shown = ''; photo = had ? null : undefined; drawPhoto(); });
    };
    drawPhoto();
    const pick = el.querySelector('#nw-pick');
    pick.addEventListener('change', async () => {
      const f = pick.files?.[0];
      pick.value = '';
      if (!f) return;
      try {
        const b64 = await photoFromFile(f);
        photo = b64; shown = photoSrc(b64); drawPhoto();
      } catch { toast('Это фото не получилось открыть. Выберите другое.', { error: true }); }
    });
    el.querySelector('#nw-ok').addEventListener('click', () => {
      const v = { title: oneLine(t.value, NEWS_TITLE_MAX), body: cleanBody(b.value), link: l.value.trim() };
      if (v.title.length < 3) { toast('Напишите заголовок', { error: true }); t.focus(); return; }
      if (v.body.length < 2) { toast('Напишите текст новости', { error: true }); b.focus(); return; }
      if (v.link && !cleanLink(v.link)) { toast('Ссылка должна начинаться с https://', { error: true }); l.focus(); return; }
      const sign = !!sg?.checked;
      const name = sign ? oneLine(nm.value, 40) : '';
      if (sign && name.length < 2) { toast('Напишите подпись или снимите галочку', { error: true }); nm.focus(); return; }
      result = { ...v, link: cleanLink(v.link), photo, sign, name };
      closeLayer(el);
    });
    setTimeout(() => (title ? b : t).focus(), 80);
  });
}

// Подпись по умолчанию — имя из профиля, фамилия — первой буквой («Иван Петров» → «Иван П.»): человек поправит сам
function signName() {
  const parts = oneLine(S.profile?.name, 40).split(' ').filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[1][0].toUpperCase()}.` : parts[0] || '';
}

const STATE_TEXT = { new: 'На проверке', rejected: 'Не опубликована', published: 'Опубликована' };
function mineSheet() {
  const list = N.mine?.list || [];
  const el = openLayer(sheet({ title: 'Мои предложения', tall: true, back: true, body: list.length ? `<div class="panel">${list.map((s) => `
    <div class="row news-mine-row" data-id="${esc(s.id)}"><div class="grow"><div class="t1">${esc(s.title)}</div>
      <div class="t2"><span class="news-st ${s.state}">${STATE_TEXT[s.state]}</span>${s.name ? ` · подпись: ${esc(s.name)}` : ' · без подписи'}</div></div>
      ${s.state === 'published' ? '' : `<button class="btn btn-plain btn-sm" data-act="news-sug-del" data-id="${esc(s.id)}">${s.state === 'new' ? 'Отозвать' : 'Стереть'}</button>`}</div>`).join('')}</div>
    <p class="hint">Отказ хранится 30 дней и стирается сам. Опубликованную убрать может только администратор — напишите в поддержку.</p>`
    : '<div class="hint">Предложений нет.</div>' }));
  if (N.mine?.unseen) { rpc('news_suggestions_seen'); N.mine.unseen = 0; }
  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act="news-sug-del"]');
    if (!btn) return;
    const id = newsId(btn.dataset.id);
    if (!(await confirmDialog({ title: 'Убрать предложение?', text: 'Оно сотрётся с сервера.', ok: 'Убрать' }))) return;
    if (!(await guarded('news_suggest_delete', { p_id: id }))) return;
    N.mine.list = N.mine.list.filter((x) => x.id !== id);
    btn.closest('.row').remove();
    toast('Предложение убрано');
  });
}

// Администратор: предложения на проверке — по одному, «Одобрить» открывает ту же форму (можно поправить), «Отклонить» — с вопросом
async function reviewSheet() {
  const r = await guarded('admin_news_suggestions', {});
  if (!r) return;
  const list = (Array.isArray(r.data) ? r.data : []).map(cleanSug).filter(Boolean);
  N.pending = list.length;
  const photos = new Map();
  const el = openLayer(sheet({ title: 'Предложения на проверке', tall: true, back: true, body: list.length ? list.map((s) => `
    <article class="news-item news-rev" data-id="${esc(s.id)}">
      <div class="news-sugg">${esc(s.name ? `Подпись: ${s.name}` : 'Без подписи — выйдет «Предложено пользователем»')}</div>
      <h2 class="news-title">${esc(s.title)}</h2>
      ${s.photo ? `<div class="news-photo-box wait" data-rev-ph="${esc(s.id)}"></div>` : ''}
      <div class="news-body">${bodyHtml(s.body)}</div>
      ${s.link ? `<a class="news-src" href="${esc(s.link)}" target="_blank" rel="noopener noreferrer">${small(I.external, 16)} Источник: ${esc(linkLabel(s.link))}</a>` : ''}
      <div class="news-rev-btns"><button class="btn btn-plain" data-act="rev-no" data-id="${esc(s.id)}">Отклонить</button>
        <button class="btn btn-primary" data-act="rev-ok" data-id="${esc(s.id)}">Проверить и опубликовать</button></div>
    </article>`).join('') : '<div class="hint">Предложений нет.</div>' }), { onClose: () => rerender() });
  for (const s of list.filter((x) => x.photo)) {
    rpc('admin_news_suggestion_photo', { p_id: s.id }).then((p) => {
      const src = p?.ok ? photoSrc(p.data) : '';
      photos.set(s.id, src);
      const box = el.querySelector(`[data-rev-ph="${s.id}"]`);
      if (box) { if (src) { box.innerHTML = photoHtml(src); box.classList.remove('wait'); } else box.remove(); }
    });
  }
  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act="rev-ok"], [data-act="rev-no"]');
    if (!btn || N.busy) return;
    const s = list.find((x) => x.id === newsId(btn.dataset.id));
    if (!s) return;
    N.busy = true;
    try {
      if (btn.dataset.act === 'rev-no') {
        if (!(await confirmDialog({ title: 'Отклонить предложение?', text: 'Автор увидит «Не опубликована». Через 30 дней предложение сотрётся.', ok: 'Отклонить' }))) return;
        if (!(await guarded('admin_news_decide', { p_id: s.id, p_ok: false }))) return;
        toast('Предложение отклонено');
      } else {
        const v = await formSheet({ ...s, photoSrc: photos.get(s.id) || '', ok: 'Опубликовать', head: 'Проверить и опубликовать' });
        if (!v) return;
        if (!(await confirmDialog({ title: 'Опубликовать для всех?', ok: 'Опубликовать', danger: false,
          text: `Новость сразу увидят все — от имени «CABINA», с пометкой «${s.name ? `Предложено: ${s.name}` : 'Предложено пользователем'}». Отвечаете за неё вы.` }))) return;
        if (!(await guarded('admin_news_decide', { p_id: s.id, p_ok: true, p_title: v.title, p_body: v.body, p_link: v.link || null, p_photo: v.photo !== null }))) return;
        if (typeof v.photo === 'string') toast('Новость опубликована. Новое фото добавьте через «Изменить»', { ms: 5000 });
        else toast('Новость опубликована');
        await loadNews({ force: true });
      }
      list.splice(list.indexOf(s), 1);
      N.pending = list.length;
      btn.closest('.news-rev').remove();
      if (!list.length) closeLayer(el);
    } finally { N.busy = false; }
  });
}

async function suggestNews() {
  if (N.sug === 'plus') {
    const el = openLayer(sheet({ title: 'Предложить новость', body: '<p>Предлагать новости в CABINA могут подписчики CABINA Плюс. Читать новости и ставить реакции — бесплатно для всех.</p>',
      foot: '<button class="btn btn-primary" data-act="plus-go">Подробнее о CABINA Плюс</button>' }));
    el.querySelector('[data-act="plus-go"]').addEventListener('click', () => { closeLayer(el); leavePage('data/plus.html'); });
    return;
  }
  const v = await formSheet({ ok: 'Отправить на проверку', head: 'Предложить новость', suggest: true });
  if (!v) return;
  const r = await guarded('news_suggest', { p_title: v.title, p_body: v.body, p_link: v.link || null, p_photo: typeof v.photo === 'string' ? v.photo : null, p_sign: v.sign, p_name: v.sign ? v.name : null });
  if (!r) return;
  toast('Отправлено на проверку. Решение — в «Мои предложения»', { ms: 5000 });
  await loadSuggest();
  rerender();
}

function authorSheet(id) {
  const n = find(id);
  const card = n?.by?.card;
  const row = card ? personRowHtml(card) : '';
  if (!row) return;
  const el = openLayer(sheet({ title: 'Автор новости', body: `<div class="panel">${row}</div>
    <p class="hint">Человек сам подписал новость и разрешил находить себя в CABINA. Статус и всё остальное он показывает только коллегам — по своему выбору.</p>` }));
  el.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act="col-offer"], [data-act="col-accept"]');
    if (!btn) return;
    closeLayer(el);
    await colleaguesClick(btn.dataset.act, btn);
  });
}

export async function newsClick(act, b) {
  if (!['news-react', 'news-share', 'news-new', 'news-edit', 'news-del', 'news-more', 'news-save', 'news-tab', 'news-q-clear',
    'news-suggest', 'news-mine', 'news-review', 'news-author'].includes(act)) return false;
  const id = newsId(b?.dataset.id);
  if (act === 'news-share') { await share(id); return true; }
  if (act === 'news-q-clear') { N.q = ''; N.found = null; rerender(); document.getElementById('news-q')?.focus(); return true; }
  if (act === 'news-tab') { N.tab = b.dataset.v === 'saved' ? 'saved' : 'all'; scheduleFind(); rerender(); return true; }
  if (act === 'news-save') { if (id) await toggleSave(id); return true; }
  if (act === 'news-mine') { mineSheet(); return true; }
  if (act === 'news-author') { if (id) authorSheet(id); return true; }
  if (act === 'news-review') { await reviewSheet(); return true; }
  if (act === 'news-suggest') { await suggestNews(); return true; }
  if (N.busy) return true;
  N.busy = true;
  try {
    if (act === 'news-react') { if (id) await react(id, String(b.dataset.k)); }
    else if (act === 'news-more') {
      const last = N.list?.at(-1);
      if (!last) return true;
      const r = await rpcOpen('news_feed', { p_before: last.iso });
      if (!r?.ok) { toast(newsError(r), { error: true }); return true; }
      const add = cleanFeed(r.data).filter((x) => !N.list.some((y) => y.id === x.id));
      N.list = [...N.list, ...add];
      N.more = Array.isArray(r.data) && r.data.length >= NEWS_PAGE;
      rerender();
    } else if (act === 'news-new') {
      const v = await formSheet({ ok: 'Опубликовать', head: 'Новая новость' });
      if (!v) return true;
      if (!(await confirmDialog({ title: 'Опубликовать для всех?', text: 'Новость сразу увидят все в CABINA и по ссылке — от имени «CABINA».', ok: 'Опубликовать', danger: false }))) return true;
      const r = await guarded('news_post', { p_title: v.title, p_body: v.body, p_link: v.link || null });
      if (!r) return true;
      if (v.photo && !(await guarded('news_set_photo', { p_id: newsId(r.data), p_photo: v.photo }))) toast('Новость опубликована без фото — добавьте его через «Изменить»', { error: true, ms: 6000 });
      else toast('Новость опубликована');
      await loadNews({ force: true });
      markNewsSeen();
    } else if (act === 'news-edit') {
      const n = find(id);
      if (!n) return true;
      const v = await formSheet({ ...n, photoSrc: n.photo ? PH.get(phKey(n)) || '' : '', ok: 'Сохранить', head: 'Изменить новость' });
      if (!v) return true;
      if (!(await guarded('news_edit', { p_id: id, p_title: v.title, p_body: v.body, p_link: v.link || null }))) return true;
      if (v.photo !== undefined && !(await guarded('news_set_photo', { p_id: id, p_photo: v.photo }))) return true;
      toast('Новость изменена');
      await loadNews({ force: true });
    } else if (act === 'news-del') {
      if (!(await confirmDialog({ title: 'Удалить новость?', text: 'Она пропадёт у всех вместе с реакциями. Вернуть её будет нельзя.', ok: 'Удалить' }))) return true;
      if (!(await guarded('news_delete', { p_id: id }))) return true;
      N.list = N.list.filter((x) => x.id !== id);
      toast('Новость удалена');
      rerender();
    }
  } finally { N.busy = false; }
  return true;
}
