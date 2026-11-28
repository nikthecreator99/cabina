// «Написать в поддержку» (2.44, просьба Никиты 26.11.2026, решение 28.11.2026: «Давай делать поддержку умным»).
// Не нашли ответ в «Помощи и поддержке» — человек с аккаунтом пишет вопрос (до 1000 знаков). Администратор видит его
// в колокольчике («Вопросы в поддержку») и отвечает прямо в CABINA; ответ приходит в колокольчик и в «Мои обращения».
// Человек может дописать уточнение, пока обращение не закрыто, и стереть его в любой момент.
// Это обращение к разработчику, а не переписка между пользователями: его видят только автор и администратор.
// Почты автора администратор не видит (она не нужна — ответ приходит в приложение). На сервере — текст, даты, состояние,
// тип и версия приложения (миграция 0017); через 90 дней после последнего сообщения обращение стирается.
// В телефоне ничего не хранится: список — только в памяти, пока открыто приложение.
import { I, esc, small, pageHead, openLayer, closeLayer, sheet, toast, confirmDialog, dayMonth, layerCount } from './ui.js';
import { legalReady } from './legal.js';
import { session, rpc, errorText, PLATFORM } from './auth.js';
import { ensureConsent, tzOffset, cleanText } from './colleagues.js';

export const SUP_MAX = 1000;
export const SUP_PER_DAY = 3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SUP_STATES = { open: 'Ждёт ответа', answered: 'Есть ответ', closed: 'Закрыто' };
const PLATFORMS = { web: 'сайт', android: 'Android', ios: 'iPhone' };
const when = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

// Обращения с сервера — непроверенное: известные состояния, текст через cleanText и esc() при выводе
export function cleanTickets(rows) {
  return (Array.isArray(rows) ? rows : []).filter((x) => x && UUID.test(String(x.id)) && Object.hasOwn(SUP_STATES, x.state))
    .map((x) => ({
      id: String(x.id).toLowerCase(), state: x.state, created: when(x.created_at), updated: when(x.updated_at), unseen: x.unseen === true,
      platform: Object.hasOwn(PLATFORMS, x.platform) ? x.platform : '',
      version: /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(String(x.version ?? '')) ? String(x.version) : '',
      msgs: (Array.isArray(x.msgs) ? x.msgs : []).filter((m) => m && typeof m === 'object')
        .map((m) => ({ admin: m.admin === true, body: cleanText(m.body, SUP_MAX), at: when(m.at) })).filter((m) => m.body).slice(0, 60),
    }))
    .filter((x) => x.msgs.length).slice(0, 300);
}
// Что отправим: без лишних пробелов и служебных символов (сервер чистит так же)
export const supText = (v) => cleanText(v, SUP_MAX);

const D = { sub: null, list: null, at: 0, err: '', loading: null, busy: false, fresh: new Set() };
let rerender = () => {};
let goPage = () => {};
let version = '';
let sent = () => {};
export function initSupport(h) { rerender = h.rerender || rerender; goPage = h.go || goPage; version = h.version || version; sent = h.sent || sent; }

const notReady = (r) => r && (r.status === 404 || /^(PGRST20\d|42883|42P01|42703)$/.test(String(r.data?.code || '')));
const msgOf = (r) => String(r?.data?.message || '');
const OFFLINE = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.';
const SERVER_OFF = 'Поддержка на сервере ещё не включена. Попробуйте позже.';
export function supportError(r, { reply = false } = {}) {
  if (!r) return OFFLINE;
  if (notReady(r)) return SERVER_OFF;
  const m = msgOf(r);
  if (/cabina: limit/.test(m)) return reply ? 'Сообщений на сегодня достаточно. Завтра можно дописать ещё.'
    : `На сегодня вопросов достаточно: не больше ${SUP_PER_DAY} новых в день. Завтра можно ещё.`;
  if (/cabina: empty/.test(m)) return 'Напишите вопрос хотя бы в несколько слов.';
  if (/cabina: closed/.test(m)) return 'Это обращение закрыто. Напишите новый вопрос.';
  if (/cabina: not found/.test(m)) return 'Обращение не найдено — возможно, его уже стёрли.';
  if (/consent required/.test(m)) return 'Сначала примите новую редакцию согласия.';
  return errorText(r);
}

export function loadSupport({ force = false } = {}) {
  const s = session();
  if (!s || !legalReady()) return Promise.resolve(null);
  if (D.sub !== s.sub) Object.assign(D, { sub: s.sub, list: null, at: 0, err: '', fresh: new Set() });
  if (D.loading) return D.loading;
  if (!force && D.list && Date.now() - D.at < 30e3) return Promise.resolve(D.list);
  if (!force && D.err && Date.now() - D.at < 60e3) return Promise.resolve(D.list); // не получилось — не долбим сервер
  const sub = D.sub;
  D.loading = (async () => {
    const r = await rpc('my_support');
    if (session()?.sub !== sub) return null;
    D.at = Date.now();
    if (!r?.ok) { D.err = !r ? 'offline' : notReady(r) ? 'server' : 'error'; return D.list; }
    D.list = cleanTickets(r.data); D.err = '';
    return D.list;
  })().finally(() => { D.loading = null; });
  return D.loading.then((l) => { if (!layerCount()) rerender(); return l; });
}

// Ответы поддержки, которые человек ещё не открывал (для колокольчика); открыл — отмечаем прочитанными
export const supportUnseen = () => (session() && D.sub === session().sub ? D.list || [] : []).filter((x) => x.unseen);
let seenBusy = null;
export function markSupportSeen() {
  if (!session() || !supportUnseen().length) return Promise.resolve();
  if (seenBusy) return seenBusy;
  seenBusy = (async () => {
    try {
      const r = await rpc('support_seen');
      if (r?.ok && D.list) D.list = D.list.map((x) => (x.unseen ? { ...x, unseen: false } : x));
    } finally { seenBusy = null; }
  })();
  return seenBusy;
}

// ---------------------------------------------------------------- вид
const wall = (abs) => abs + tzOffset();
function stamp(ms) {
  if (ms == null) return '';
  const w = new Date(wall(ms));
  return `${dayMonth(wall(ms))}, ${String(w.getUTCHours()).padStart(2, '0')}:${String(w.getUTCMinutes()).padStart(2, '0')}`;
}
const brief = (t, n = 90) => (t.length > n ? `${t.slice(0, n).trim()}…` : t);
const lastAdmin = (t) => [...t.msgs].reverse().find((m) => m.admin);

function msgHtml(m, me = 'Вы') {
  return `<div class="sup-msg ${m.admin ? 'adm' : 'me'}"><div class="sup-who">${m.admin ? `${small(I.shield, 14)} Поддержка CABINA` : esc(me)}${m.at != null ? ` · ${esc(stamp(m.at))}` : ''}</div>
    <div class="sup-body">${esc(m.body)}</div></div>`;
}
function ticketHtml(t) {
  return `<div class="sup-t st-${t.state}${D.fresh.has(t.id) ? ' fresh' : ''}" data-id="${esc(t.id)}">
    <div class="sup-t-head"><span class="sup-chip">${esc(SUP_STATES[t.state])}</span><span class="t2">${esc(t.created != null ? dayMonth(wall(t.created)) : '')}</span>
      <button class="icon-btn sup-del" data-act="sup-del" data-id="${esc(t.id)}" aria-label="Стереть обращение">${small(I.trash, 18)}</button></div>
    ${t.msgs.map((m) => msgHtml(m)).join('')}
    ${t.state !== 'closed' ? `<button class="btn btn-plain btn-sm sup-more" data-act="sup-more" data-id="${esc(t.id)}">${small(I.edit, 16)} Дописать</button>`
      : '<div class="hint sup-closed">Обращение закрыто. Остался вопрос — напишите новый.</div>'}
  </div>`;
}

// Строка «Мои обращения» на экране «Помощь и поддержка» — только когда обращения есть
export function supportRowHtml() {
  if (!session() || !legalReady()) return '';
  const list = D.list || [];
  if (!list.length) return '';
  const fresh = list.filter((x) => x.unseen).length;
  const wait = list.filter((x) => x.state === 'open').length;
  const sub = fresh ? `Новый ответ поддержки${fresh > 1 ? `: ${fresh}` : ''}` : wait ? `Ждут ответа: ${wait}` : `Обращений: ${list.length}`;
  return `<div class="panel sup-entry"><button class="row" data-act="go" data-page="support" id="sup-mine"><span class="ico" style="--c:var(--accent)">${I.chat}</span>
    <div class="grow"><div class="t1">Мои обращения</div><div class="t2${fresh ? ' sup-new' : ''}">${esc(sub)}</div></div>${fresh ? '<span class="bell-dot sup-dot" aria-hidden="true"></span>' : ''}${small(I.right, 18)}</button></div>`;
}

export function renderSupport() {
  const head = pageHead('Мои обращения', { back: true });
  if (!legalReady() || !session()) {
    return `${head}<div class="empty"><div class="em-ico">${I.chat}</div><b>Обращения — с аккаунтом</b><p>Так ответ придёт именно вам. Записи из телефона при этом никуда не уходят.</p></div>
      <button class="btn btn-primary" data-act="go" data-page="account">Настройки аккаунта</button>`;
  }
  if (!D.list && !D.loading && !(D.err && Date.now() - D.at < 30e3)) loadSupport({ force: true });
  const list = D.list;
  const body = list && list.length ? `<div class="sup-list" id="sup-list">${list.map(ticketHtml).join('')}</div>`
    : list ? `<div class="empty sup-empty"><div class="em-ico">${I.chat}</div><b>Обращений пока нет</b><p>Не нашли ответ в «Помощи и поддержке» — напишите нам.</p></div>`
      : `<div class="hint" id="sup-load">${D.err ? esc(D.err === 'server' ? SERVER_OFF : D.err === 'offline' ? OFFLINE : 'Не удалось загрузить обращения. Попробуйте позже.') : 'Загружаем ваши обращения…'}</div>`;
  return `${head}
    <button class="btn btn-primary sup-new-btn" data-act="sup-write" id="sup-write-top">${small(I.plus, 18)} Новый вопрос</button>
    ${body}
    <p class="hint sup-foot">Обращение видите только вы и разработчик CABINA. Ответ приходит сюда и в колокольчик в Профиле — телефон при этом не звонит. Обращение стирается через 90 дней после последнего сообщения.</p>`;
}

// Открыли «Мои обращения»: новые ответы подсвечиваем, на сервере отмечаем прочитанными
export function supportEnter() {
  D.fresh = new Set(supportUnseen().map((x) => x.id));
  loadSupport({ force: true }).then(async (l) => {
    if (!l) return;
    for (const x of supportUnseen()) D.fresh.add(x.id);
    if (supportUnseen().length) { await markSupportSeen(); if (!layerCount()) rerender(); }
  });
}

// ---------------------------------------------------------------- окна
// Окно с полем: { title, lead, value, ok, extra } → { text, close } или undefined (закрыли); close — галочка «Закрыть обращение» у администратора
function textSheet({ title, lead = '', value = '', ok, placeholder = '', extra = '' }) {
  return new Promise((resolve) => {
    let result;
    const el = openLayer(sheet({ title, body: `${lead}
      <div class="idea-form"><textarea class="input idea-text sup-text" id="sup-text" aria-label="${esc(title)}" rows="6" maxlength="${SUP_MAX}" placeholder="${esc(placeholder)}">${esc(value)}</textarea>
        <div class="idea-count hint" id="sup-count" aria-live="polite">${value.length} / ${SUP_MAX}</div></div>
      <div class="notice">${I.alert}<div>Не пишите имена, телефоны, номера поездов и служебную информацию. Вопрос читает только разработчик CABINA — без вашей почты.</div></div>${extra}`,
    foot: `<button class="btn btn-primary" data-act="sup-ok" id="sup-send">${esc(ok)}</button>` }), { onClose: () => resolve(result) });
    const box = el.querySelector('#sup-text');
    box.addEventListener('input', () => { el.querySelector('#sup-count').textContent = `${box.value.length} / ${SUP_MAX}`; });
    el.querySelector('[data-act="sup-ok"]').addEventListener('click', () => {
      const text = supText(box.value);
      if (text.length < 3) { toast('Напишите вопрос хотя бы в несколько слов', { error: true }); box.focus(); return; }
      result = { text, close: el.querySelector('#sup-close-tick')?.checked === true };
      closeLayer(el);
    });
    setTimeout(() => { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }, 80);
  });
}

// Без аккаунта: объяснение и вход
function guestSheet() {
  const el = openLayer(sheet({ title: 'Написать в поддержку', body: `<p>Вопрос в поддержку можно задать с аккаунтом — так ответ придёт именно вам, прямо в CABINA.
    Записи из телефона при этом никуда не уходят.</p>
    <p class="hint">Не получается войти в аккаунт? Напишите на почту <b class="sel">cabina.help@mail.ru</b> — ответим письмом.</p>`,
  foot: '<button class="btn btn-primary" data-act="sup-acc">Войти или создать аккаунт</button>' }));
  el.querySelector('[data-act="sup-acc"]').addEventListener('click', () => { closeLayer(el); goPage('account'); });
}

async function call(name, args, opts) {
  let r = await rpc(name, args);
  if (r && !r.ok && /consent required/.test(msgOf(r))) {
    if (!(await ensureConsent())) return null;
    r = await rpc(name, args);
  }
  if (!r?.ok) { toast(supportError(r, opts), { error: true, ms: 6000 }); return null; }
  return r;
}

// Новый вопрос; prefill — то, что человек уже написал в поле «Помощи»
export async function openSupportWrite(prefill = '') {
  if (!legalReady()) { toast('Поддержка скоро появится', { ms: 4000 }); return; }
  if (!session()) { guestSheet(); return; }
  const text = await textSheet({ title: 'Написать в поддержку', value: supText(prefill), ok: 'Отправить', placeholder: 'Например: не считается переотдых после второй поездки',
    lead: '<p class="hint sup-lead">Опишите, что случилось или что непонятно. Ответ придёт сюда, в «Мои обращения», и в колокольчик в Профиле.</p>',
    extra: `<div class="hint sup-ver">К вопросу добавится версия приложения${version ? ` (${esc(version)})` : ''} — так проще понять, о чём речь. Не больше ${SUP_PER_DAY} новых вопросов в день.</div>` });
  if (!text) return;
  const r = await call('support_ask', { p_body: text.text, p_platform: PLATFORM, p_version: version || null });
  if (!r) return;
  toast('Вопрос отправлен. Ответ придёт в колокольчик');
  sent();
  await loadSupport({ force: true });
  goPage('support');
}

export async function supportClick(act, b, { q = '' } = {}) {
  if (act === 'sup-write') { await openSupportWrite(q); return true; }
  if (act !== 'sup-more' && act !== 'sup-del') return false;
  if (D.busy) return true;
  const id = String(b.dataset.id || '').toLowerCase();
  if (!UUID.test(id)) return true;
  D.busy = true;
  try {
    if (act === 'sup-more') {
      const text = await textSheet({ title: 'Дописать к обращению', ok: 'Отправить', placeholder: 'Например: телефон Android, версия браузера…' });
      if (!text) return true;
      if (!(await call('support_reply', { p_ticket: id, p_body: text.text }, { reply: true }))) return true;
      toast('Дописано');
    } else {
      const ok = await confirmDialog({ title: 'Стереть обращение?', text: 'Оно удалится с сервера вместе с ответами поддержки.', ok: 'Стереть' });
      if (!ok) return true;
      const r = await rpc('support_delete', { p_ticket: id });
      if (!r?.ok) { toast(supportError(r), { error: true, ms: 5000 }); return true; }
      toast('Обращение стёрто');
    }
    await loadSupport({ force: true });
  } finally { D.busy = false; }
  return true;
}

// ---------------------------------------------------------------- для администратора (колокольчик)
// Без почты и id автора: только текст, даты, тип и версия приложения
const AD = { sub: null, n: null, at: 0, loading: null };
export const adminNewSupport = () => AD.n || 0;
export function checkAdminSupport({ force = false } = {}) {
  const s = session();
  if (!s || !legalReady()) return Promise.resolve(null);
  if (AD.sub !== s.sub) Object.assign(AD, { sub: s.sub, n: null, at: 0 });
  if (AD.loading) return AD.loading;
  if (!force && Date.now() - AD.at < 60e3) return Promise.resolve(AD.n);
  const sub = AD.sub;
  AD.loading = (async () => {
    const r = await rpc('admin_support');
    if (session()?.sub !== sub) return null;
    AD.at = Date.now();
    const before = AD.n;
    AD.n = r?.ok ? cleanTickets(r.data).filter((x) => x.unseen).length : null;
    return before !== AD.n;
  })().finally(() => { AD.loading = null; });
  return AD.loading.then((changed) => { if (changed && !layerCount()) rerender(); return AD.n; });
}

export async function openAdminSupport(onClose) {
  const r = await rpc('admin_support');
  if (!r?.ok) { toast(supportError(r), { error: true, ms: 5000 }); return; }
  let list = cleanTickets(r.data);
  const fresh = new Set(list.filter((x) => x.unseen).map((x) => x.id));
  if (fresh.size) rpc('admin_support_seen');
  AD.n = 0; AD.at = Date.now();
  const rowHtml = (t) => `<div class="sup-t st-${t.state}${fresh.has(t.id) ? ' fresh' : ''}" data-id="${esc(t.id)}">
    <div class="sup-t-head"><span class="sup-chip">${esc(SUP_STATES[t.state])}</span><span class="t2">${esc([t.created != null ? dayMonth(wall(t.created)) : '',
      PLATFORMS[t.platform] || '', t.version].filter(Boolean).join(' · '))}</span></div>
    ${t.msgs.map((m) => msgHtml(m, 'Автор')).join('')}
    <div class="idea-ans"><button class="btn btn-primary btn-sm" data-sup-ans data-id="${esc(t.id)}">Ответить</button>
      ${t.state !== 'closed' ? `<button class="btn btn-plain btn-sm" data-sup-close data-id="${esc(t.id)}">Закрыть</button>` : ''}</div></div>`;
  const body = () => (list.length ? `<div class="hint">Новых: ${fresh.size}. Почты и имени автора здесь нет: ответ придёт ему в приложение.</div><div class="sup-list">${list.map(rowHtml).join('')}</div>`
    : '<div class="hint">Вопросов пока нет.</div>');
  const el = openLayer(sheet({ title: 'Вопросы в поддержку', tall: true, body: `<div id="adm-sup">${body()}</div>` }), { onClose });
  let busy = false;
  el.addEventListener('click', async (e) => {
    const ans = e.target.closest('[data-sup-ans]');
    const cl = e.target.closest('[data-sup-close]');
    const b = ans || cl;
    if (!b || busy) return;
    const id = String(b.dataset.id || '').toLowerCase();
    if (!UUID.test(id)) return;
    busy = true;
    try {
      let args;
      if (ans) {
        const text = await textSheet({ title: 'Ответ автору', ok: 'Ответить', placeholder: 'Например: исправили в 2.44, обновите приложение',
          extra: '<div class="acc-consent sup-close-tick"><input type="checkbox" id="sup-close-tick"><label for="sup-close-tick">Закрыть обращение<span class="hint">Автор больше не сможет дописать к нему</span></label></div>' });
        if (!text) return;
        args = { p_ticket: id, p_body: text.text, p_close: text.close };
      } else {
        if (!(await confirmDialog({ title: 'Закрыть обращение?', text: 'Автор больше не сможет дописать к нему. Ответ при этом не уйдёт.', ok: 'Закрыть', danger: false }))) return;
        args = { p_ticket: id, p_close: true };
      }
      const a = await rpc('admin_support_answer', args);
      if (!a?.ok) { toast(supportError(a), { error: true, ms: 5000 }); return; }
      toast(ans ? 'Ответ отправлен' : 'Обращение закрыто');
      const again = await rpc('admin_support');
      if (again?.ok) list = cleanTickets(again.data);
      fresh.delete(id);
      el.querySelector('#adm-sup').innerHTML = body();
    } finally { busy = false; }
  });
  return el;
}
