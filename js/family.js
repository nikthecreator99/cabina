// «Семья» (2.50, решения Никиты 29.11.2026): машинист отправляет близкому ссылку, у близкого — своё розовое приложение
// CABINA Семья (data/family.html, js/family-app.js) только со статусом мужа. Аккаунт близкому не нужен: ссылка открывается
// один раз и привязывается к его телефону (на сервере — отпечаток ключа). Здесь — сторона машиниста:
// Настройки аккаунта → «Семья»: пригласить (ссылка и QR), кто открыл, что видит, убрать.
// Видят то же, что коллеги (status-line.js): без точного времени явки, часов, заработка и поездок; станции — только при «Где я».
// Как подписан близкий («Аня, жена»), — только в этом телефоне (cabina-family-names, стирается при выходе — forget() в auth.js).
import { I, esc, small, pageHead, openLayer, closeLayer, sheet, toast, confirmDialog, dayMonth } from './ui.js';
import { rpc } from './auth.js';
import { legalReady } from './legal.js';
import { qrSvg } from './share.js';
import { privacyOf } from './profile.js';
import {
  colSnap, colSub, colMine, colRerender, colError, colFamilyChanged, loadColleagues, ensureConsent, ensureCard, snapOrSay,
  needAccount, pill, myStatusLine, familyShare, FAMILY_MAX, cleanText, tzOffset,
} from './colleagues.js';

const F = { busy: false };
const NAMES = 'cabina-family-names';
const CODE_RE = /^[0-9A-F]{20}$/;
export const FAMILY_PAGE = 'data/family.html';
export const familyUrl = (code, base = location.href) => `${new URL(FAMILY_PAGE, new URL('/', base)).href}#family=${code}`;

// ---------------------------------------------------------------- подписи близких (только в телефоне)
function readNames() {
  try {
    const all = JSON.parse(localStorage.getItem(NAMES) || '{}');
    const mine = all && typeof all === 'object' ? all[colSub()] : null;
    return mine && typeof mine === 'object' ? mine : {};
  } catch { return {}; }
}
function writeName(id, name) {
  try {
    const all = JSON.parse(localStorage.getItem(NAMES) || '{}') || {};
    const mine = { ...(all[colSub()] || {}) };
    if (name) mine[id] = cleanText(name, 30); else delete mine[id];
    all[colSub()] = mine;
    localStorage.setItem(NAMES, JSON.stringify(all));
  } catch {}
}
const nameOf = (f, i) => readNames()[f.id] || `Близкий ${i + 1}`;

// ---------------------------------------------------------------- экран
// 2.53.6 (разбор экранов): «Семья» и в Профиле — строкой под «Группами», а не только на третьем экране настроек
export function familyProfileRowHtml() {
  if (!legalReady() || !colMine()) return '';
  const snap = colSnap();
  const joined = snap?.family?.filter((f) => f.joined != null) || [];
  const seen = joined.filter((f) => f.status);
  const sub = !joined.length ? 'Близкие видят, что вы в пути, — без часов и заработка' : seen.length
    ? `Статус видят: ${seen.map((f) => nameOf(f, snap.family.indexOf(f))).join(', ')}` : 'Статус сейчас никому не показывается';
  return `<button class="row" data-act="go" data-page="family" id="pr-family"><span class="ico" style="--c:var(--fam, #e75a9a)">${I.heart}</span>
      <div class="grow"><div class="t1">Семья</div><div class="t2">${esc(sub)}</div></div>${small(I.right, 18)}</button>`;
}
export function familyRowHtml() {
  if (!legalReady() || !colMine()) return '';
  const snap = colSnap();
  const joined = snap?.family?.filter((f) => f.joined != null) || [];
  const seen = joined.filter((f) => f.status);
  const sub = !joined.length ? 'Близкие видят ваш статус в своём приложении' : seen.length
    ? `Статус видят: ${seen.map((f) => nameOf(f, snap.family.indexOf(f))).join(', ')}` : 'Статус сейчас никому не показывается';
  return `<div class="group" id="acc-family"><div class="group-title">Семья</div>
    <div class="panel"><button class="row" data-act="go" data-page="family" id="fam-entry"><span class="ico" style="--c:var(--fam, #e75a9a)">${I.users}</span>
      <div class="grow"><div class="t1">Семья</div><div class="t2">${esc(sub)}</div></div>${small(I.right, 18)}</button></div></div>`;
}

const sw = (act, id, on, label, off = false) => `<button class="switch" role="switch" data-act="${act}" ${id ? `data-id="${esc(id)}"` : ''} aria-checked="${on}" aria-label="${esc(label)}" ${off ? 'disabled' : ''}></button>`;
const ini = (s) => esc((String(s).trim()[0] || '?').toUpperCase());

function memberRow(f, i) {
  const what = !f.status ? 'Статус не видит' : f.place ? 'Видит статус и где вы' : 'Видит статус';
  return `<button class="row fam-row" data-act="fam-open" data-id="${esc(f.id)}"><span class="fam-ava" aria-hidden="true">${ini(nameOf(f, i))}</span>
    <div class="grow"><div class="t1">${esc(nameOf(f, i))}</div><div class="t2">${what}</div></div>${small(I.right, 18)}</button>`;
}
function waitRow(f, i, off) {
  return `<div class="row fam-wait"><span class="fam-ava wait" aria-hidden="true">${ini(nameOf(f, i))}</span>
    <div class="grow"><div class="t1">${esc(nameOf(f, i))}</div><div class="t2">Ссылку ещё не открыли · ждёт до ${esc(dayMonth(f.waits + off))}</div></div>
    <button class="btn btn-plain btn-sm" data-act="fam-cancel" data-id="${esc(f.id)}">Отменить</button></div>`;
}

export function renderFamily() {
  const head = pageHead('Семья', { back: true });
  if (!legalReady() || !colMine()) {
    return `${head}<div class="notice ok">${I.shield}<div><b>Нужен аккаунт CABINA.</b> Статус доходит до близких через аккаунт — только до тех, кому вы сами отправили ссылку.</div></div>
      <button class="btn btn-primary" data-act="go" data-page="account">Настройки аккаунта</button>`;
  }
  const snap = colSnap();
  if (!snap) { loadColleagues({ force: true }); return `${head}<p class="hint" id="fam-loading">Загружаем…</p>`; }
  if (!snap.familyOn) return `${head}<div class="notice" id="fam-off">${I.info}<div>«Семья» на сервере ещё не включена. Попробуйте позже.</div></div>`;
  const off = tzOffset();
  const list = snap.family;
  const joined = list.filter((f) => f.joined != null);
  const waiting = list.filter((f) => f.joined == null);
  const anyOn = joined.some((f) => f.status);
  const line = anyOn ? myStatusLine(familyShare(snap, 'place')) : null;
  const pv = privacyOf();
  return `${head}
    <div class="fam-hero"><div class="fam-hero-ico" aria-hidden="true">${I.users}</div>
      <p>Отправьте ссылку близким — жене, маме, детям. У них откроется своё приложение <b>CABINA Семья</b>: только вы и ваш статус — «в пути», «на отдыхе», «между поездками». Аккаунт им не нужен.</p></div>
    ${joined.length ? `<div class="group"><div class="panel">
      <div class="row"><div class="grow"><div class="t1">Показывать статус семье</div><div class="t2">${anyOn ? 'Выключите — и близкие увидят «Статус сейчас не показывается»' : 'Сейчас никому не показывается'}</div></div>${sw('fam-all', '', anyOn, 'Показывать статус семье')}</div></div>
      ${line ? `<div class="hint pv-preview" id="fam-preview">Так вас видят: ${pill(line)}</div>` : anyOn ? '<div class="hint">Пока нечего показать: добавьте поездку.</div>' : ''}</div>` : ''}
    ${list.length ? `<div class="group"><div class="group-title">Близкие</div><div class="panel" id="fam-list">
      ${joined.map((f) => memberRow(f, list.indexOf(f))).join('')}${waiting.map((f) => waitRow(f, list.indexOf(f), off)).join('')}</div></div>` : ''}
    ${list.length < FAMILY_MAX ? `<button class="btn btn-primary fam-new" data-act="fam-new" id="fam-new">${small(I.plus, 18)} Пригласить близкого</button>`
      : `<p class="hint" id="fam-full">В «Семье» может быть до ${FAMILY_MAX} человек. Чтобы пригласить ещё, уберите кого-нибудь.</p>`}
    <div class="group"><div class="group-title">Что видят близкие</div><div class="panel">
      <div class="row"><div class="grow"><div class="t1">Персонаж</div><div class="t2">Коллегам и семье. Без этого — первая буква имени</div></div>
        <button class="switch" role="switch" data-act="pr-priv" data-k="avatar" aria-checked="${pv.avatar}" aria-label="Персонаж"></button></div></div>
      <div class="notice ok fam-truth">${I.shield}<div>Близкие видят только ваше имя и статус — как коллеги, без точного времени явки. Часы, заработок, поездки, номера поездов и причину отвлечения не видят никогда. Станции — только если вы включите «Где я». CABINA не работает в фоне: статус обновляется, когда приложение открыто, и телефон близкого не звонит.</div></div></div>`;
}

// ---------------------------------------------------------------- действия
async function invite() {
  const snap = await snapOrSay();
  if (!snap) return;
  if (!snap.familyOn) { toast('«Семья» на сервере ещё не включена', { error: true }); return; }
  if (snap.family.length >= FAMILY_MAX) { toast(`В «Семье» может быть до ${FAMILY_MAX} человек`, { error: true }); return; }
  const name = await askName();
  if (name == null) return;
  if (!(await ensureConsent()) || !(await ensureCard())) return;
  const r = await rpc('family_invite');
  if (!r?.ok) { toast(familyError(r), { error: true, ms: 5000 }); loadColleagues({ force: true }); return; }
  const code = String(r.data?.code || '');
  const id = String(r.data?.id || '').toLowerCase();
  if (!CODE_RE.test(code)) { toast(colError({ status: 500 }), { error: true }); return; }
  if (name) writeName(id, name);
  await showLink(code, name);
  await loadColleagues({ force: true });
  colRerender();
}
function familyError(r) {
  const m = String(r?.data?.message || '');
  if (/family full/.test(m)) return `В «Семье» может быть до ${FAMILY_MAX} человек.`;
  if (/name required/.test(m)) return 'Сначала укажите имя в профиле — по нему вас узнают.';
  return colError(r);
}

function askName() {
  return new Promise((resolve) => {
    let out = null;
    const el = openLayer(sheet({ title: 'Пригласить близкого', body: `
      <label class="field"><span class="lbl">Как подписать</span>
        <input class="input" id="fam-name" maxlength="30" autocomplete="off" placeholder="Например: Аня, жена"></label>
      <p class="hint">Подпись видите только вы, в этом телефоне. На сервер она не уходит.</p>`,
    foot: '<button class="btn btn-primary" data-act="fam-make" id="fam-make">Создать ссылку</button>' }), { onClose: () => resolve(out) });
    const go = () => { out = el.querySelector('#fam-name').value.trim(); closeLayer(el); };
    el.querySelector('#fam-make').addEventListener('click', go);
    el.querySelector('#fam-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  });
}

export const familyText = (url, name) => `${name ? `${name}, ` : ''}это CABINA Семья: здесь видно, где я — в пути, на отдыхе или уже между поездками. Откройте ссылку на своём телефоне: ${url}\nСсылка откроется только один раз и только на одном телефоне.`;

async function showLink(code, name) {
  const url = familyUrl(code);
  const canShare = typeof navigator.share === 'function';
  const el = openLayer(sheet({ title: 'Ссылка для семьи', tall: true, body: `<div class="share-box">
      <div class="qr-wrap" id="fam-qr"><div class="hint">Готовим QR-код…</div></div>
      <p class="share-how">Покажите QR-код — на него наводят камеру телефона. Или отправьте ссылку в мессенджере.</p>
      <p class="share-ttl">${small(I.clock, 16)} Ждёт 14 дней, откроется только на одном телефоне</p>
      <div class="notice">${I.shield}<div>Ссылка видна только сейчас: на сервере хранится лишь её зашифрованный отпечаток. Отправляйте только тому, кого приглашаете.</div></div></div>`,
  foot: `${canShare ? `<button class="btn btn-primary" data-act="fam-share">${small(I.share, 18)} Отправить</button>` : ''}<button class="btn ${canShare ? 'btn-plain' : 'btn-primary'}" data-act="fam-copy">Скопировать ссылку</button>` }));
  const text = familyText(url, name);
  el.querySelector('[data-act="fam-share"]')?.addEventListener('click', async () => {
    try { await navigator.share({ title: 'CABINA Семья', text }); } catch (err) { if (err?.name !== 'AbortError') toast('Не удалось открыть «Поделиться»', { error: true }); }
  });
  el.querySelector('[data-act="fam-copy"]').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); toast('Ссылка скопирована'); } catch { toast('Не удалось скопировать', { error: true }); }
  });
  const svg = await qrSvg(url, 'QR-код для семьи').catch(() => '');
  const box = el.querySelector('#fam-qr');
  if (box) box.innerHTML = svg || '<div class="hint">Не удалось нарисовать QR-код — отправьте ссылку.</div>';
}

async function setOne(f, status, place) {
  if (status && !(await ensureConsent())) return false;
  const r = await rpc('family_set', { p_id: f.id, p_status: status, p_place: status && place });
  if (!r?.ok) { toast(familyError(r), { error: true, ms: 5000 }); return false; }
  f.status = status; f.place = status && place;
  colFamilyChanged();
  return true;
}

function openMember(id) {
  const snap = colSnap();
  const f = snap?.family.find((x) => x.id === id && x.joined != null);
  if (!f) return;
  const i = snap.family.indexOf(f);
  const body = () => `
    <div class="fam-who"><span class="fam-ava big" aria-hidden="true">${ini(nameOf(f, i))}</span>
      <label class="field grow"><span class="lbl">Подпись (только у вас)</span><input class="input" id="fam-rename" maxlength="30" value="${esc(readNames()[f.id] || '')}" placeholder="${esc(nameOf(f, i))}"></label></div>
    <p class="hint">Открыл(а) ссылку ${esc(dayMonth(f.joined + tzOffset()))}.</p>
    <div class="panel" id="fam-member">
      <div class="row"><div class="grow"><div class="t1">Мой статус</div><div class="t2">В пути, на отдыхе, между поездками</div></div>${sw('fam-st', f.id, f.status, 'Мой статус')}</div>
      <div class="row"><div class="grow"><div class="t1">Где я</div><div class="t2">${f.status ? 'Станции и дом отдыха' : 'Сначала включите статус'}</div></div>${sw('fam-pl', f.id, f.place, 'Где я', !f.status)}</div>
    </div>
    <button class="btn btn-danger fam-remove" data-act="fam-remove">${small(I.trash, 18)} Убрать из «Семьи»</button>
    <p class="hint">Уберёте — статус на телефоне близкого пропадёт сразу. Пригласить снова можно новой ссылкой.</p>`;
  const el = openLayer(sheet({ title: nameOf(f, i), body: body() }), { onClose: () => colRerender() });
  const redraw = () => { el.querySelector('.sheet-body').innerHTML = body(); bind(); };
  function bind() {
    el.querySelector('#fam-rename').addEventListener('change', (e) => { writeName(f.id, e.target.value.trim()); el.querySelector('.sheet-head h2').textContent = nameOf(f, i); });
    el.querySelectorAll('.switch').forEach((b) => b.addEventListener('click', async () => {
      if (F.busy) return;
      F.busy = true;
      try {
        const ok = b.dataset.act === 'fam-st' ? await setOne(f, !f.status, f.place) : await setOne(f, true, !f.place);
        if (ok) { redraw(); toast('Сохранено'); }
      } finally { F.busy = false; }
    }));
    el.querySelector('[data-act="fam-remove"]').addEventListener('click', async () => {
      if (!(await confirmDialog({ title: `Убрать «${nameOf(f, i)}» из «Семьи»?`, text: "Ваш статус на телефоне близкого пропадёт сразу.", ok: 'Убрать' }))) return;
      const r = await rpc('family_remove', { p_id: f.id });
      if (!r?.ok) { toast(familyError(r), { error: true }); return; }
      writeName(f.id, '');
      snap.family = snap.family.filter((x) => x.id !== f.id);
      colFamilyChanged();
      closeLayer(el);
      toast('Убрано');
      loadColleagues({ force: true });
    });
  }
  bind();
}

export async function familyClick(act, b) {
  if (!act.startsWith('fam-')) return false;
  if (!colMine()) { needAccount(); return true; }
  if (act === 'fam-open') { openMember(b.dataset.id); return true; }
  if (F.busy) return true;
  F.busy = true;
  try {
    const snap = colSnap();
    if (act === 'fam-new') await invite();
    else if (act === 'fam-cancel' && snap) {
      const f = snap.family.find((x) => x.id === b.dataset.id);
      if (f && await confirmDialog({ title: 'Отменить приглашение?', text: 'Ссылка перестанет работать.', ok: 'Отменить приглашение', cancel: 'Оставить' })) {
        const r = await rpc('family_remove', { p_id: f.id });
        if (r?.ok) { writeName(f.id, ''); snap.family = snap.family.filter((x) => x !== f); toast('Приглашение отменено'); }
        else toast(familyError(r), { error: true });
      }
    } else if (act === 'fam-all' && snap) {
      const on = !snap.family.some((f) => f.joined != null && f.status);
      if (on && !(await ensureConsent())) return true;
      const r = await rpc('family_all', { p_on: on });
      if (!r?.ok) { toast(familyError(r), { error: true }); return true; }
      // выключили всё — и «где я» тоже (так же на сервере); включили — только статус
      for (const f of snap.family) if (f.joined != null) { f.status = on; f.place = false; }
      colFamilyChanged();
      toast(on ? 'Статус снова виден семье' : 'Статус семье больше не показывается');
    }
    colRerender();
  } finally { F.busy = false; }
  return true;
}

