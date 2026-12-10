// «Новости CABINA» (2.55, просьба Никиты 10.12.2026): лента в приложении.
// Пишет только администратор (роль admin на сервере) — от имени «CABINA», без имени автора.
// Читают все, даже без аккаунта; реакции (один значок на новость) — с аккаунтом и согласием privacy-9.
// Комментариев, ответов и переписки нет (149-ФЗ). Кто поставил реакцию, не видит никто — только числа.
// Переслать — системным «Поделиться» телефона: ссылка на страницу новости data/news.html?n=… (через WhatsApp, Telegram, СМС
// самого человека, не через наш сервер). Сервер — миграция 0020. В телефоне хранится только время последней прочитанной
// новости (`cabina-news-seen`, для точки «новое») и скрытая карточка на главной — больше ничего.
import { I, esc, small, pageHead, openLayer, closeLayer, sheet, toast, confirmDialog, layerCount } from './ui.js';
import { legalReady } from './legal.js';
import { session, rpc, rpcOpen, errorText } from './auth.js';
import { ensureConsent } from './colleagues.js';
import { adminOk } from './avatar-edit.js';
import { REACTIONS, NEWS_TITLE_MAX, NEWS_BODY_MAX, NEWS_PAGE, cleanFeed, cleanNews, newsId, oneLine, cleanBody, cleanLink,
  bodyHtml, linkLabel, newsDate, shareUrl, shareText, countText } from './news-core.js';

const SEEN_KEY = 'cabina-news-seen';
const N = { list: null, at: 0, err: '', loading: null, more: false, busy: false, fresh: new Set() };
let rerender = () => {};
let goPage = () => {};
export function initNews(h) { rerender = h.rerender || rerender; goPage = h.go || goPage; }

const notReady = (r) => r && (r.status === 404 || /^(PGRST20\d|42883|42P01|42703)$/.test(String(r.data?.code || '')));
const msgOf = (r) => String(r?.data?.message || '');
const OFFLINE = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
export function newsError(r) {
  if (!r) return OFFLINE;
  if (notReady(r)) return 'Новости на сервере ещё не включены.';
  const m = msgOf(r);
  if (/cabina: not found/.test(m)) return 'Новость не найдена — возможно, её уже удалили.';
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

// Карточка в Профиле (решение Никиты 10.12.2026: не на главной, а в Профиле + точка на вкладке).
// Видна, пока новости есть; непрочитанные — «новых: N» и красная точка, открыли ленту — прочитано.
export function newsCardHtml() {
  if (!newsOn() || (!N.list.length && !adminOk())) return '';
  const fresh = newsUnseen();
  const n = fresh[0] || N.list[0];
  const kick = fresh.length ? `Новости CABINA · новых: ${fresh.length}` : 'Новости CABINA';
  const title = n ? n.title : 'Написать первую новость';
  return `<div class="news-card${fresh.length ? ' fresh' : ''}" id="news-card"><button class="news-card-main" data-act="go" data-page="news" aria-label="Новости CABINA${fresh.length ? `, новых: ${fresh.length}` : ''}: ${esc(title)}">
      <img class="news-logo" src="icons/icon-192.png" alt="" width="40" height="40" decoding="async">
      <span class="grow"><span class="t2 news-card-kicker">${esc(kick)}</span><span class="t1 news-card-title">${esc(title)}</span></span>
      ${fresh.length ? '<span class="bell-dot news-dot" aria-hidden="true"></span>' : ''}<span class="chev">${small(I.right, 18)}</span></button></div>`;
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

// ---------------------------------------------------------------- экран
function reactHtml(n) {
  return `<div class="news-reacts" role="group" aria-label="Реакции">${REACTIONS.map((r) => {
    const c = n.counts[r.k];
    const on = n.mine === r.k;
    return `<button class="news-r${on ? ' on' : ''}${c ? '' : ' zero'}" data-act="news-react" data-id="${esc(n.id)}" data-k="${r.k}" aria-pressed="${on}"
      aria-label="${esc(r.name)}${c ? `: ${c}` : ''}${on ? ' — ваша реакция' : ''}"><span class="news-e" aria-hidden="true">${r.e}</span>${c ? `<span class="news-c">${esc(countText(c))}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
function itemHtml(n, admin) {
  const src = n.link ? `<a class="news-src" href="${esc(n.link)}" target="_blank" rel="noopener noreferrer">${small(I.external, 16)} Источник: ${esc(linkLabel(n.link))}</a>` : '';
  return `<article class="news-item${N.fresh.has(n.id) ? ' fresh' : ''}" data-id="${esc(n.id)}">
    <header class="news-by"><img class="news-logo" src="icons/icon-192.png" alt="" width="36" height="36" decoding="async">
      <div class="grow"><div class="t1">CABINA</div><div class="t2">${esc(newsDate(n.at))}${n.edited ? ' · изменено' : ''}</div></div>
      ${admin ? `<button class="icon-btn" data-act="news-edit" data-id="${esc(n.id)}" aria-label="Изменить новость">${small(I.edit, 18)}</button>
        <button class="icon-btn" data-act="news-del" data-id="${esc(n.id)}" aria-label="Удалить новость">${small(I.trash, 18)}</button>` : ''}</header>
    <h2 class="news-title">${esc(n.title)}</h2>
    <div class="news-body">${bodyHtml(n.body)}</div>
    ${src}
    <div class="news-foot">${reactHtml(n)}<button class="icon-btn news-share" data-act="news-share" data-id="${esc(n.id)}" aria-label="Переслать новость">${small(I.share, 20)}</button></div>
  </article>`;
}

export function renderNews() {
  const admin = adminOk();
  const head = pageHead('Новости CABINA', { back: true });
  if (!legalReady()) return `${head}<div class="empty"><div class="em-ico">${I.info}</div><b>Новости скоро появятся</b></div>`;
  if (!N.list && !N.loading && !(N.err && Date.now() - N.at < 30e3)) loadNews({ force: true });
  const list = N.list;
  const top = admin ? `<button class="btn btn-primary" data-act="news-new" id="news-new">${small(I.plus, 18)} Написать новость</button>` : '';
  const body = list && list.length ? `<div class="news-list" id="news-list">${list.map((n) => itemHtml(n, admin)).join('')}</div>
      ${N.more ? `<button class="btn btn-plain" data-act="news-more" id="news-more">Показать ещё</button>` : ''}`
    : list ? `<div class="empty"><div class="em-ico">${I.info}</div><b>Новостей пока нет</b><p>Здесь появятся новости об индексации, законах о труде и новом в CABINA.</p></div>`
      : `<div class="hint" id="news-load">${N.err ? esc(N.err === 'server' ? 'Новости на сервере ещё не включены.' : N.err === 'offline' ? OFFLINE : 'Не удалось загрузить новости. Попробуйте позже.') : 'Загружаем новости…'}</div>`;
  return `${head}${top}${body}
    <p class="hint news-about">Новости публикует CABINA. Комментариев нет. Реакции видны только числами — кто их поставил, не видит никто${session() ? '' : '. Поставить реакцию можно с аккаунтом'}.</p>`;
}

// Открыли ленту: свежие подсвечиваем и считаем прочитанными
export function newsEnter() {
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

// Окно новости для администратора: заголовок, текст, ссылка на источник → {title, body, link} или undefined
function formSheet({ title = '', body = '', link = '', ok, head }) {
  return new Promise((resolve) => {
    let result;
    const el = openLayer(sheet({ title: head, tall: true, body: `
      <div class="field"><label for="nw-title">Заголовок</label><input class="input" id="nw-title" maxlength="${NEWS_TITLE_MAX}" value="${esc(title)}" placeholder="Например: Индексация с 1 января" autocomplete="off"></div>
      <div class="field"><label for="nw-body">Текст</label><textarea class="input idea-text" id="nw-body" rows="8" maxlength="${NEWS_BODY_MAX}" placeholder="Коротко и по делу. Пустая строка — новый абзац.">${esc(body)}</textarea>
        <span class="idea-count hint" id="nw-count" aria-live="polite">${body.length} / ${NEWS_BODY_MAX}</span></div>
      <div class="field"><label for="nw-link">Ссылка на источник <span class="opt">необязательно</span></label><input class="input" id="nw-link" inputmode="url" maxlength="300" value="${esc(link)}" placeholder="https://…" autocomplete="off"></div>
      <div class="notice">${I.alert}<div>Новость увидят все — даже без аккаунта, от имени «CABINA». Только открытые сведения со ссылкой на источник: приказ, колдоговор, официальное сообщение. Без слухов, документов «ДСП», имён и номеров поездов.</div></div>`,
    foot: `<button class="btn btn-primary" data-act="nw-ok" id="nw-ok">${esc(ok)}</button>` }), { onClose: () => resolve(result) });
    const t = el.querySelector('#nw-title');
    const b = el.querySelector('#nw-body');
    const l = el.querySelector('#nw-link');
    b.addEventListener('input', () => { el.querySelector('#nw-count').textContent = `${b.value.length} / ${NEWS_BODY_MAX}`; });
    el.querySelector('#nw-ok').addEventListener('click', () => {
      const v = { title: oneLine(t.value, NEWS_TITLE_MAX), body: cleanBody(b.value), link: l.value.trim() };
      if (v.title.length < 3) { toast('Напишите заголовок', { error: true }); t.focus(); return; }
      if (v.body.length < 2) { toast('Напишите текст новости', { error: true }); b.focus(); return; }
      if (v.link && !cleanLink(v.link)) { toast('Ссылка должна начинаться с https://', { error: true }); l.focus(); return; }
      result = { ...v, link: cleanLink(v.link) };
      closeLayer(el);
    });
    setTimeout(() => (title ? b : t).focus(), 80);
  });
}

export async function newsClick(act, b) {
  if (!['news-react', 'news-share', 'news-new', 'news-edit', 'news-del', 'news-more'].includes(act)) return false;
  const id = newsId(b?.dataset.id);
  if (act === 'news-share') { await share(id); return true; }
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
      if (!(await guarded('news_post', { p_title: v.title, p_body: v.body, p_link: v.link || null }))) return true;
      toast('Новость опубликована');
      await loadNews({ force: true });
      markNewsSeen();
    } else if (act === 'news-edit') {
      const n = find(id);
      if (!n) return true;
      const v = await formSheet({ ...n, ok: 'Сохранить', head: 'Изменить новость' });
      if (!v) return true;
      if (!(await guarded('news_edit', { p_id: id, p_title: v.title, p_body: v.body, p_link: v.link || null }))) return true;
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
