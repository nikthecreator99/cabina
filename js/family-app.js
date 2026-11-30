// CABINA Семья (2.50, решения Никиты 29.11.2026): отдельное розовое приложение для близкого машиниста — жены, мамы.
// Только он и его статус крупно; ни поездок, ни часов, ни заработка. Аккаунта нет: ссылка #family=КОД открывается
// один раз и привязывается к этому телефону — телефон сам создаёт случайный ключ, сервер хранит только его отпечаток.
// Ярлык: при добавлении на главный экран — один из 4 значков Никиты (выбор — в начале и в «Настройках»), название — «CABINA».
// Здесь нет ничего из основного приложения (записей, входа, «Коллег»): только status-line.js, avatar.js и адрес сервера.
import { API, ANON_KEY } from './auth.js';
import { cleanStatus, statusLine, updatedLine, cleanText } from './status-line.js';
import { avatarSvg, normalizeAvatar } from './avatar.js';
import { esc } from './ui.js';
import { policyHtml, OPERATOR } from './legal.js';

const KEY = 'cabina-family-device';     // ключ этого телефона (на сервер уходит он, хранится — отпечаток)
const ICON = 'cabina-family-icon';      // выбранный значок
const THEME = 'cabina-family-theme';    // light | dark | auto
const LAST = 'cabina-family-last';      // последний ответ — показать без интернета
const CODE = 'cabina-family-code';      // код из ссылки до «Принять» (sessionStorage: только эта вкладка)
const MAX_PEOPLE = 5;
const STALE = 6 * 3600e3;               // статус старше 6 ч — пометка «давно не обновлялся»
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CODE_RE = /^[0-9A-F]{20}$/;
const KEY_RE = /^[A-Za-z0-9_-]{32,128}$/;

// 4 значка Никиты (29.11.2026); первый — по умолчанию (розовый)
export const ICONS = [
  { id: 'pink', name: 'Розовый' },
  { id: 'rose', name: 'Белый с розовым' },
  { id: 'night', name: 'Чёрный' },
  { id: 'mono', name: 'Белый с чёрным' },
];
const KINDS_RING = { soon: 'soon', trip: 'trip', rest: 'rest', wait: 'wait', dayoff: 'home', between: 'home', abs: 'abs' };

const $ = (s) => document.querySelector(s);
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} },
};
const ss = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch {} },
};

// ---------------------------------------------------------------- ключ телефона
// iPhone даёт приложению с главного экрана своё хранилище, поэтому ключ лежит ещё и в cookie этой страницы
// (только путь /data/family, HttpOnly нет — читает сам скрипт; сервер её не читает, журнала обращений к сайту нет).
const COOKIE = 'cabina_family';
function cookieKey() {
  const m = /(?:^|;\s*)cabina_family=([A-Za-z0-9_-]{32,128})(?:;|$)/.exec(document.cookie || '');
  return m ? m[1] : null;
}
function saveKey(k) {
  ls.set(KEY, k);
  try { document.cookie = `${COOKIE}=${k}; Path=/data/family; Max-Age=34560000; SameSite=Strict${location.protocol === 'https:' ? '; Secure' : ''}`; } catch {}
}
export function deviceKey(create = false) {
  let k = ls.get(KEY);
  if (!KEY_RE.test(k || '')) k = cookieKey();
  if (KEY_RE.test(k || '')) { if (ls.get(KEY) !== k || !cookieKey()) saveKey(k); return k; }
  if (!create) return null;
  const b = crypto.getRandomValues(new Uint8Array(32));
  k = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  saveKey(k);
  return k;
}
function forgetKey() {
  ls.set(KEY, null); ls.set(LAST, null);
  try { document.cookie = `${COOKIE}=; Path=/data/family; Max-Age=0`; } catch {}
}

// ---------------------------------------------------------------- сервер
async function rpc(name, body) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(`${API}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: { apikey: ANON_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      signal: ctl.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
    });
    const txt = await r.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch {}
    return { ok: r.ok, status: r.status, data };
  } catch { return null; } finally { clearTimeout(t); }
}
const msg = (r) => String(r?.data?.message || '');

// Всё с сервера — непроверенное: только известные поля, текст — через cleanText и esc
export function cleanPerson(x) {
  if (!x || typeof x !== 'object' || !UUID.test(String(x.id))) return null;
  const av = x.avatar && typeof x.avatar === 'object' && !Array.isArray(x.avatar) ? normalizeAvatar(x.avatar, { premium: true }) : null;
  return {
    id: String(x.id).toLowerCase(), name: typeof x.name === 'string' ? cleanText(x.name) || 'Без имени' : 'Без имени',
    avatar: av, shown: x.shown === true, status: x.shown === true && x.status && typeof x.status === 'object' ? cleanStatus(x.status) : null,
  };
}
export const cleanPeople = (list) => (Array.isArray(list) ? list.map(cleanPerson).filter(Boolean).slice(0, MAX_PEOPLE) : []);

// ---------------------------------------------------------------- оформление и ярлык
const iconOf = () => (ICONS.some((i) => i.id === ls.get(ICON)) ? ls.get(ICON) : 'pink');
function applyIcon(id = iconOf()) {
  $('#fam-manifest')?.setAttribute('href', `family-${id}.webmanifest`);
  $('#fam-touch')?.setAttribute('href', `../icons/family/${id}-180.png`);
  $('#fam-favicon')?.setAttribute('href', `../icons/family/${id}-192.png`);
}
const themeOf = () => (['light', 'dark', 'auto'].includes(ls.get(THEME)) ? ls.get(THEME) : 'light');
function applyTheme() {
  const t = themeOf();
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1c1018' : '#ff4f97');
}
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvt = null;

// ---------------------------------------------------------------- состояние
const V = { screen: 'loading', people: [], at: 0, err: '', peek: null, code: null, busy: false, sheet: null };
const off = () => -new Date().getTimezoneOffset() * 60000;

function personAva(p, size) {
  if (p.avatar) return avatarSvg(p.avatar, { size, cls: 'fm-ava-svg' });
  return `<span class="fm-ini">${esc((p.name.trim()[0] || '?').toUpperCase())}</span>`;
}

function personCard(p) {
  const now = Date.now();
  const line = p.status ? statusLine(p.status, now, off()) : null;
  const ring = line ? KINDS_RING[line.kind] || 'home' : 'none';
  const stale = p.status?.at != null && now - p.status.at > STALE;
  let body;
  if (!p.shown) body = `<div class="fm-label fm-muted">Статус сейчас не показывается</div><p class="fm-note">Показ статуса выключен. Когда его включат, статус появится здесь.</p>`;
  else if (!line) body = `<div class="fm-label fm-muted">Пока без статуса</div><p class="fm-note">Статус появится, когда ${esc(p.name)} откроет CABINA.</p>`;
  else {
    body = `<div class="fm-label">${esc(line.label)}</div>${line.sub ? `<div class="fm-sub">${esc(line.sub)}</div>` : ''}
      <div class="fm-upd">${esc(updatedLine(p.status.at, now, off()))}</div>
      ${stale ? '<p class="fm-note">Давно не обновлялся: статус приходит, когда CABINA открыта на его телефоне.</p>' : ''}`;
  }
  return `<article class="fm-card" data-id="${esc(p.id)}">
    <div class="fm-ring r-${ring}">${personAva(p, 132)}</div>
    <h2 class="fm-name">${esc(p.name)}</h2>${body}</article>`;
}

const iconPicker = (cur) => `<div class="fm-icons" role="radiogroup" aria-label="Значок на главном экране">${ICONS.map((i) =>
  `<button class="fm-icon${i.id === cur ? ' on' : ''}" role="radio" aria-checked="${i.id === cur}" data-act="icon" data-icon="${i.id}" aria-label="${esc(i.name)}">
    <img src="../icons/family/${i.id}-192.png" alt="" width="72" height="72"></button>`).join('')}</div>`;

function installHtml() {
  if (standalone()) return '';
  if (installEvt) return '<button class="fm-btn" data-act="install">Добавить на главный экран</button>';
  if (isApple()) return '<p class="fm-how">Чтобы CABINA была на главном экране: нажмите «Поделиться» <span aria-hidden="true">⬆︎</span> внизу Safari → «На экран „Домой“» → «Добавить».</p>';
  return '<p class="fm-how">Чтобы CABINA была на главном экране: откройте меню браузера ⋮ → «Добавить на главный экран».</p>';
}

const top = (title, gear = true) => `<header class="fm-top"><div class="fm-brand"><img src="../icons/family/${iconOf()}-192.png" alt="" width="28" height="28"><span>${esc(title)}</span></div>
  ${gear ? '<button class="fm-gear" data-act="settings" aria-label="Настройки"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Zm7.4-2.5.06-1-.06-1 2.1-1.65-2-3.46-2.48 1a7.6 7.6 0 0 0-1.73-1L14.9 2h-4l-.38 2.9c-.62.25-1.2.59-1.73 1l-2.48-1-2 3.46L6.4 10l-.06 1 .06 1-2.1 1.65 2 3.46 2.48-1c.53.41 1.1.75 1.73 1L10.9 22h4l.38-2.9c.62-.25 1.2-.59 1.73-1l2.48 1 2-3.46L19.4 13Z"/></svg></button>' : ''}</header>`;

function render() {
  const el = $('#fam');
  if (!el) return;
  let html = '';
  if (V.screen === 'loading') html = '<div class="fm-loading" role="status">Загружаем…</div>';
  else if (V.screen === 'invite') {
    const p = V.peek;
    html = `${top('CABINA Семья', false)}<section class="fm-invite">
      <div class="fm-ring r-pink">${personAva(p, 132)}</div>
      <h1>${esc(p.name)} приглашает вас</h1>
      <p>Здесь будет видно, где ${esc(p.name)} сейчас: в пути, на отдыхе или уже между поездками. Без точного времени, часов и заработка.</p>
      <p class="fm-small">Ссылка откроется только на этом телефоне. Аккаунт не нужен.</p>
      ${V.err ? `<p class="fm-err" role="alert">${esc(V.err)}</p>` : ''}
      <button class="fm-btn" data-act="accept" ${V.busy ? 'disabled' : ''}>${V.busy ? 'Подождите…' : 'Принять'}</button>
      <button class="fm-link" data-act="policy">Как обрабатываются данные</button></section>`;
  } else if (V.screen === 'used') {
    html = `${top('CABINA Семья', false)}<section class="fm-empty">${V.err ? `<h1>Нет интернета</h1><p>${esc(V.err)}</p>` : `<h1>Ссылка уже не работает</h1>
      <p>Её уже открыли на другом телефоне, её отменили или прошло 14 дней. Попросите прислать новую: CABINA → Настройки аккаунта → «Семья».</p>`}
      ${deviceKey() ? '<button class="fm-btn" data-act="home">Открыть мою «Семью»</button>' : ''}</section>`;
  } else if (V.screen === 'icon') {
    html = `${top('CABINA Семья', false)}<section class="fm-pick"><h1>Выберите значок</h1>
      <p>Такой значок будет у CABINA на главном экране телефона.</p>${iconPicker(iconOf())}
      ${installHtml()}
      <button class="fm-btn ${standalone() || installEvt ? 'fm-btn-plain' : ''}" data-act="home">Готово</button>
      <p class="fm-small">Поменять значок потом можно в настройках, но на главном экране он сменится, только если удалить ярлык и добавить снова.</p></section>`;
  } else if (V.screen === 'none') {
    html = `${top('CABINA Семья')}<section class="fm-empty"><h1>CABINA Семья</h1>
      <p>Здесь видно, где ваш близкий-железнодорожник: в пути, на отдыхе или уже между поездками.</p>
      <p>Попросите его прислать ссылку: в CABINA — Настройки аккаунта → «Семья» → «Пригласить близкого».</p></section>`;
  } else {
    const list = V.people;
    html = `${top('CABINA Семья')}
      ${V.err ? `<p class="fm-err" role="status">${esc(V.err)}</p>` : ''}
      ${list.length ? `<div class="fm-list">${list.map(personCard).join('')}</div>`
        : `<section class="fm-empty"><h1>Здесь пока никого</h1><p>Вас убрали из «Семьи» или вы вышли сами. Попросите прислать новую ссылку.</p></section>`}
      <button class="fm-refresh" data-act="refresh" ${V.busy ? 'disabled' : ''}>${V.busy ? 'Обновляем…' : 'Обновить'}</button>
      ${!standalone() && list.length ? `<div class="fm-install">${installHtml()}</div>` : ''}`;
  }
  el.innerHTML = html;
}

// ---------------------------------------------------------------- окно настроек
function openSheet(html) {
  closeSheet();
  const w = document.createElement('div');
  w.className = 'fm-layer';
  w.innerHTML = `<div class="fm-scrim" data-act="close"></div><section class="fm-sheet" role="dialog" aria-modal="true">${html}</section>`;
  document.body.appendChild(w);
  V.sheet = w;
  w.querySelector('button')?.focus();
}
function closeSheet() { V.sheet?.remove(); V.sheet = null; }

function settingsHtml() {
  const t = themeOf();
  const opt = (v, label) => `<button class="fm-seg${t === v ? ' on' : ''}" data-act="theme" data-theme="${v}" aria-pressed="${t === v}">${label}</button>`;
  return `<header class="fm-sheet-head"><h2>Настройки</h2><button class="fm-x" data-act="close" aria-label="Закрыть">×</button></header>
    <h3>Значок на главном экране</h3>${iconPicker(iconOf())}
    <p class="fm-small">Если CABINA уже на главном экране, новый значок появится после того, как вы удалите ярлык и добавите его снова.</p>
    ${installHtml()}
    <h3>Оформление</h3><div class="fm-segs">${opt('light', 'Светлое')}${opt('dark', 'Тёмное')}${opt('auto', 'Как в телефоне')}</div>
    ${V.people.length ? `<h3>Кого я вижу</h3>${V.people.map((p) => `<div class="fm-row"><span>${esc(p.name)}</span><button class="fm-link fm-danger" data-act="leave" data-id="${esc(p.id)}">Выйти</button></div>`).join('')}` : ''}
    <h3>Данные</h3>
    <p class="fm-small">На этом телефоне хранится только его случайный ключ и последний полученный статус. На сервере о вас — только необратимый отпечаток этого ключа, без имени, почты и номера телефона.</p>
    <button class="fm-link" data-act="policy">Политика обработки данных</button>
    <p class="fm-small">Вопросы: ${esc(OPERATOR.email)}. CABINA — независимый проект, не является официальной системой ОАО «РЖД».</p>`;
}

// ---------------------------------------------------------------- действия
async function load() {
  const k = deviceKey();
  if (!k) { V.screen = 'none'; render(); return; }
  V.busy = true; if (V.screen === 'home') render();
  const r = await rpc('family_view', { p_device: k });
  V.busy = false;
  if (r?.ok) {
    V.people = cleanPeople(r.data); V.at = Date.now(); V.err = '';
    ls.set(LAST, JSON.stringify({ at: V.at, people: r.data }));
  } else {
    V.err = r ? 'Сервер сейчас не отвечает. Показываем последний статус.' : 'Нет интернета. Показываем последний статус.';
  }
  V.screen = 'home';
  render();
}

async function accept() {
  if (V.busy || !V.code) return;
  V.busy = true; V.err = ''; render();
  const r = await rpc('family_claim', { p_code: V.code, p_device: deviceKey(true) });
  V.busy = false;
  if (r?.ok) {
    ss.set(CODE, null); V.code = null;
    await load();
    V.screen = 'icon'; render();
    return;
  }
  const m = msg(r);
  if (/already/.test(m)) V.err = 'Вы уже видите его статус на этом телефоне.';
  else if (/limit/.test(m)) V.err = `На одном телефоне можно видеть не больше ${MAX_PEOPLE} человек. Выйдите из чьей-то «Семьи» в настройках.`;
  else if (/not found/.test(m)) { ss.set(CODE, null); V.screen = 'used'; V.err = ''; render(); return; }
  else V.err = r ? 'Не получилось. Попробуйте ещё раз.' : 'Нет интернета. Проверьте подключение и попробуйте ещё раз.';
  render();
}

async function leave(id) {
  const p = V.people.find((x) => x.id === id);
  if (!p) return;
  const r = await rpc('family_leave', { p_device: deviceKey(), p_id: id });
  if (!r?.ok) { const e = V.sheet?.querySelector('.fm-err'); if (e) e.textContent = r ? 'Не получилось. Попробуйте ещё раз.' : 'Нет интернета.'; return; }
  V.people = V.people.filter((x) => x.id !== id);
  if (!V.people.length) forgetKey(); else ls.set(LAST, JSON.stringify({ at: Date.now(), people: V.people.map((x) => ({ id: x.id, name: x.name, avatar: x.avatar, shown: x.shown, status: null })) }));
  closeSheet(); render();
}

function wire() {
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (V.screen === 'home' || V.screen === 'icon') render(); });
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b || b.disabled) return;
  const act = b.dataset.act;
  if (act === 'accept') accept();
  else if (act === 'home') { V.screen = 'home'; render(); load(); }
  else if (act === 'refresh') load();
  else if (act === 'settings') openSheet(settingsHtml());
  else if (act === 'close') closeSheet();
  else if (act === 'icon') {
    ls.set(ICON, b.dataset.icon); applyIcon();
    if (V.sheet) V.sheet.querySelector('.fm-sheet').innerHTML = settingsHtml();
    render();
  } else if (act === 'theme') {
    ls.set(THEME, b.dataset.theme); applyTheme();
    if (V.sheet) V.sheet.querySelector('.fm-sheet').innerHTML = settingsHtml();
  } else if (act === 'install' && installEvt) {
    const ev = installEvt; installEvt = null;
    try { await ev.prompt(); } catch {}
    render();
  } else if (act === 'leave') {
    const p = V.people.find((x) => x.id === b.dataset.id);
    if (p) openSheet(`<header class="fm-sheet-head"><h2>Выйти из «Семьи»?</h2><button class="fm-x" data-act="close" aria-label="Закрыть">×</button></header>
      <p>Статус «${esc(p.name)}» пропадёт с этого телефона. Вернуться можно только по новой ссылке.</p><p class="fm-err" role="alert"></p>
      <button class="fm-btn fm-btn-danger" data-act="leave-yes" data-id="${esc(p.id)}">Выйти</button><button class="fm-btn fm-btn-plain" data-act="settings">Отмена</button>`);
  } else if (act === 'leave-yes') leave(b.dataset.id);
  else if (act === 'policy') openSheet(`<header class="fm-sheet-head"><h2>Политика обработки данных</h2><button class="fm-x" data-act="close" aria-label="Закрыть">×</button></header><div class="fm-legal">${policyHtml()}</div>`);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && V.screen === 'home' && Date.now() - V.at > 30e3) load(); });
setInterval(() => { if (document.visibilityState === 'visible' && V.screen === 'home' && !V.sheet) load(); }, 60e3);
}

async function start() {
  applyTheme(); applyIcon();
  // код из ссылки сразу убираем из адреса (как #invite= и #group= в основном приложении)
  const m = /#family=([0-9A-Fa-f]{20})\b/.exec(location.hash);
  if (location.hash) history.replaceState(null, '', location.pathname);
  if (m) ss.set(CODE, m[1].toUpperCase());
  const code = ss.get(CODE);
  // последнее, что видели, — сразу (без интернета тоже)
  try { const last = JSON.parse(ls.get(LAST) || 'null'); if (last && deviceKey()) { V.people = cleanPeople(last.people); V.at = 0; } } catch {}
  if (code && CODE_RE.test(code)) {
    V.code = code;
    const r = await rpc('family_peek', { p_code: code });
    if (r?.ok && r.data && typeof r.data === 'object') {
      V.peek = { name: typeof r.data.name === 'string' ? cleanText(r.data.name) || 'Ваш близкий' : 'Ваш близкий',
        avatar: r.data.avatar && typeof r.data.avatar === 'object' && !Array.isArray(r.data.avatar) ? normalizeAvatar(r.data.avatar, { premium: true }) : null };
      V.screen = 'invite'; render(); return;
    }
    if (r?.ok) { ss.set(CODE, null); V.screen = 'used'; render(); return; }
    V.screen = 'used'; V.err = 'Нет интернета — не получилось проверить ссылку. Подключитесь и откройте её ещё раз.'; render(); return;
  }
  if (deviceKey()) { V.screen = 'home'; render(); load(); return; }
  V.screen = 'none'; render();
}

if (typeof document !== 'undefined' && document.getElementById('fam')) {
  wire();
  start();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('family-sw.js', { scope: './family' }).catch(() => {});
}
