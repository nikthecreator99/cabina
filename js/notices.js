// Уведомления — «колокольчик» в Профиле (2.28, просьба Никиты 10.11.2026): слева от шестерёнки, у каждого, у кого есть аккаунт.
// Пока в нём три вида: «коллега просит показать ему ваш статус», «ответили на вашу идею» (принята / не подошла + комментарий)
// и — только у администратора — «новые идеи». Телефон не звонит: приложение в фоне не работает, а push через Google и Apple —
// это передача данных за границу. Просьбы и ответы видны, когда человек открывает CABINA: красная точка на колокольчике
// и на кнопке «Профиль» внизу. Ничего не включается само: «Включить» открывает окно коллеги, где человек сам решает.
import { I, esc, small, pageHead, openLayer, sheet } from './ui.js';
import { session } from './auth.js';
import { legalReady } from './legal.js';
import { colAsks, colSnap, answerAsk, openColleague, avaBox, cardSub, tripNotices, tripUnseen, markTripSeen, tripMuted, tripMutedCount, setTripMute, loadColleagues } from './colleagues.js';
import { tnText } from './trip-notices.js';
import { picSvg } from './grp-pic.js';
import { ideasUnseen, markIdeasSeen, adminNewIdeas, openAdminIdeas, loadIdeas } from './ideas.js';
import { supportUnseen, markSupportSeen, loadSupport, adminNewSupport, openAdminSupport } from './support.js';

const N = { shown: null, sup: null, fresh: new Set() };   // sup — ответы поддержки (2.44), так же   // ответы на идеи, которые человек видит на экране (после открытия они «прочитаны», но с экрана не пропадают)
let admin = () => false;
let rerender = () => {};
export function initNotices(h) { admin = h.isAdmin || admin; rerender = h.rerender || rerender; }

const isAdmin = () => !!session() && admin();
// Заявки в группы, где я администратор (2.33): по группам
const groupReqs = () => (colSnap()?.groups || []).filter((g) => g.admin && g.requests?.length);
// Сколько всего новых: просьбы мне + ответы на мои идеи + ответы поддержки + заявки в мои группы + (админу) новые идеи и вопросы в поддержку
export function noticeCount() {
  if (!session() || !legalReady()) return 0;
  return colAsks().length + tripUnseen() + ideasUnseen().length + supportUnseen().length + groupReqs().reduce((n, g) => n + g.requests.length, 0)
    + (isAdmin() ? adminNewIdeas() + adminNewSupport() : 0);
}
export const noticesOn = () => !!session() && legalReady();

// Колокольчик слева от шестерёнки: такого же размера
export function bellHtml() {
  if (!noticesOn()) return '';
  const n = noticeCount();
  return `<button class="icon-btn bell-btn" id="pr-bell" data-act="go" data-page="notices" aria-label="Уведомления${n ? `: новых ${n}` : ''}">${I.bell}${n ? `<span class="bell-dot" aria-hidden="true">${n > 9 ? '9+' : n}</span>` : ''}</button>`;
}

const STATE_TITLE = { accepted: 'Ваша идея принята', declined: 'Ваша идея не подошла' };
const brief = (t, n = 90) => (t.length > n ? `${t.slice(0, n).trim()}…` : t);

function askRow(a) {
  return `<div class="col-offer ntc-ask" data-id="${esc(a.id)}">
    <div class="col-who">${avaBox(a.card)}<div class="grow"><div class="t1">${esc(a.card.name)} просит показать ему ваш статус</div>
      <div class="t2">${esc(cardSub(a.card) || 'Ваш коллега')}. Ничего не включится, пока вы сами не включите.</div></div></div>
    <div class="col-btns"><button class="btn btn-plain btn-sm" data-act="ntc-later" data-id="${esc(a.id)}">Не сейчас</button><button class="btn btn-primary btn-sm" data-act="ntc-on" data-id="${esc(a.id)}">Включить</button></div>
    <button class="link-btn ntc-mute" data-act="ntc-mute" data-id="${esc(a.id)}">Больше не просить от него</button>
  </div>`;
}
// «Анна недавно начала новую поездку» / «… завершила поездку» (2.48, проще — с 2.49.1): без станции и времени, нажать нельзя
function tripRow(x) {
  return `<div class="row ntc-trip${x.seen ? '' : ' is-new'}">${avaBox(x.card)}
    <div class="grow"><div class="t1">${esc(tnText(x.k, x.card.name, x.sex))}</div></div>${x.seen ? '' : '<span class="ntc-new" aria-label="новое"></span>'}</div>`;
}
// «Настройки уведомлений»: убрать отметки о поездках отдельных коллег
const colleaguesAll = () => colSnap()?.colleagues || [];
function settingsRow() {
  const all = colleaguesAll();
  if (!all.length) return '';
  const off = tripMutedCount();
  return `<div class="panel"><button class="row" data-act="ntc-set" id="ntc-set"><span class="ico" style="--c:var(--accent)">${I.gear}</span>
    <div class="grow"><div class="t1">Настройки уведомлений</div><div class="t2">${off ? `Поездки коллег: убрано ${off} из ${all.length}` : 'Поездки коллег: от всех'}</div></div>${small(I.right, 18)}</button></div>`;
}
const muteRow = (c) => `<div class="row">${avaBox(c.card)}<div class="grow"><div class="t1">${esc(c.card.name)}</div>
    <div class="t2">${c.status ? esc(cardSub(c.card) || 'Ваш коллега') : 'Сейчас не показывает вам статус'}</div></div>
    <button class="switch" role="switch" data-id="${esc(c.id)}" aria-checked="${!tripMuted(c.id)}" aria-label="Поездки: ${esc(c.card.name)}"></button></div>`;
function openTripSettings() {
  const list = () => colleaguesAll().map(muteRow).join('');
  const el = openLayer(sheet({ title: 'Настройки уведомлений', body: `
    <div class="group-title">Поездки коллег</div>
    <p class="hint">«Анна недавно начала новую поездку» и «… завершила поездку» — только о тех, кто сам показывает вам свой статус. Без станций и времени.</p>
    <div class="panel" id="ntc-mute-list">${list()}</div>` }), { onClose: () => rerender() });
  el.querySelector('#ntc-mute-list').addEventListener('click', (e) => {
    const b = e.target.closest('.switch[data-id]');
    if (!b) return;
    setTripMute(b.dataset.id, b.getAttribute('aria-checked') === 'true');
    el.querySelector('#ntc-mute-list').innerHTML = list();
  });
}
function ideaRow(x) {
  return `<button class="row ntc-idea" data-act="go" data-page="ideas"><span class="ico" style="--c:var(--${x.state === 'accepted' ? 'ok' : 'warn'})">${I.idea}</span>
    <div class="grow"><div class="t1">${STATE_TITLE[x.state] || 'Ответ на вашу идею'}</div><div class="t2">«${esc(brief(x.body))}»</div>
      ${x.note ? `<div class="idea-note"><b>Ответ:</b> ${esc(x.note)}</div>` : ''}</div>${small(I.right, 18)}</button>`;
}

// Ответ поддержки (2.44): последний ответ — коротко, нажатие ведёт в «Мои обращения»
function supRow(t) {
  const last = [...t.msgs].reverse().find((m) => m.admin);
  const ask = t.msgs.find((m) => !m.admin);
  return `<button class="row ntc-sup" data-act="go" data-page="support"><span class="ico" style="--c:var(--accent)">${I.chat}</span>
    <div class="grow"><div class="t1">Ответ поддержки</div>${ask ? `<div class="t2">«${esc(brief(ask.body))}»</div>` : ''}
      ${last ? `<div class="idea-note"><b>Ответ:</b> ${esc(brief(last.body, 160))}</div>` : ''}</div>${small(I.right, 18)}</button>`;
}

export function renderNotices() {
  const head = pageHead('Уведомления', { back: true });
  if (!noticesOn()) return `${head}<div class="empty"><div class="em-ico">${I.bell}</div><b>Уведомления — с аккаунтом</b><p>Здесь появятся просьбы коллег и ответы на ваши идеи.</p></div>`;
  const asks = colAsks();
  const ideas = N.shown || [];
  const sup = N.sup || [];
  const adm = isAdmin() ? adminNewIdeas() : 0;
  const admSup = isAdmin() ? adminNewSupport() : 0;
  const parts = [];
  if (asks.length) parts.push(`<div class="group-title">Просят показать статус</div><div class="panel ntc-list" id="ntc-asks">${asks.map(askRow).join('')}</div>`);
  const trips = tripNotices();
  for (const i of trips) if (!i.seen) N.fresh.add(`${i.id}:${i.at}`);
  markTripSeen();                // новые видны выделенными, пока человек на экране; прочитанными становятся сразу
  if (trips.length) parts.push(`<div class="group-title">Поездки коллег</div><div class="panel" id="ntc-trips">${trips.map((i) => tripRow({ ...i, seen: !N.fresh.has(`${i.id}:${i.at}`) })).join('')}</div>`);
  const reqs = groupReqs();
  if (reqs.length) {
    parts.push(`<div class="group-title">Заявки в ваши группы</div><div class="panel" id="ntc-groups">${reqs.map((g) => `<button class="row" data-act="grp-open" data-id="${esc(g.id)}">
      <span class="grp-pic" aria-hidden="true">${picSvg(g.pic, { size: 40 })}</span><div class="grow"><div class="t1">${esc(g.name)}</div>
      <div class="t2">Хотят вступить: ${g.requests.length}</div></div>${small(I.right, 18)}</button>`).join('')}</div>`);
  }
  if (sup.length) parts.push(`<div class="group-title">Ответы поддержки</div><div class="panel" id="ntc-support">${sup.map(supRow).join('')}</div>`);
  if (ideas.length) parts.push(`<div class="group-title">Ответы на ваши идеи</div><div class="panel" id="ntc-ideas">${ideas.map(ideaRow).join('')}</div>`);
  if (isAdmin()) {
    parts.push(`<div class="group-title ntc-admin-title">Для администратора</div><div class="panel"><button class="row" data-act="ntc-admin" id="ntc-admin"><span class="ico" style="--c:var(--warn)">${I.idea}</span>
      <div class="grow"><div class="t1">Идеи пользователей</div><div class="t2">${adm ? `Новых: ${adm}` : 'Новых нет'}</div></div>${small(I.right, 18)}</button>
      <button class="row" data-act="ntc-sup-admin" id="ntc-sup-admin"><span class="ico" style="--c:var(--accent)">${I.chat}</span>
      <div class="grow"><div class="t1">Вопросы в поддержку</div><div class="t2">${admSup ? `Новых: ${admSup}` : 'Новых нет'}</div></div>${small(I.right, 18)}</button></div>`);
  }
  if (!asks.length && !ideas.length && !sup.length && !reqs.length && !trips.length) parts.unshift(`<div class="empty ntc-empty"><div class="em-ico">${I.bell}</div><b>Пока уведомлений нет</b><p>Здесь появятся просьбы коллег показать статус, отметки «коллега начал или завершил поездку», ответы на ваши идеи и ответы поддержки.</p></div>`);
  parts.push(settingsRow());
  parts.push('<p class="hint ntc-hint">Телефон не звонит: уведомления видны, когда вы открываете CABINA.</p>');
  return `${head}<div id="ntc-page">${parts.join('')}</div>`;
}

// Открыли «Уведомления»: ответы на идеи запоминаем для показа и сразу отмечаем прочитанными
export function noticesEnter() {
  N.fresh = new Set();
  // свежий снимок «Коллег»: появилась новая отметка — перерисовать, если человек ещё здесь
  const key = () => JSON.stringify(tripNotices());
  const was = key();
  loadColleagues({ force: true }).then(() => { if (document.getElementById('ntc-page') && key() !== was) rerender(); });
  N.shown = ideasUnseen();
  const mine = N.shown;
  loadIdeas({ force: true }).then(async () => {
    if (N.shown !== mine) return;                      // за это время ушли с экрана и вернулись
    const fresh = ideasUnseen().filter((x) => !mine.some((m) => m.id === x.id)); // уже отмеченные ниже — второй раз не отмечаем
    if (!fresh.length) return;
    N.shown = [...new Map([...mine, ...fresh].map((x) => [x.id, x])).values()];
    await markIdeasSeen();
    rerender();
  });
  if (mine.length) markIdeasSeen().then(() => rerender());
  // ответы поддержки — так же: показываем, что было новым, и отмечаем прочитанным
  N.sup = supportUnseen();
  const sup = N.sup;
  loadSupport({ force: true }).then(async () => {
    if (N.sup !== sup) return;
    const fresh = supportUnseen();
    if (!fresh.length) return;
    N.sup = [...new Map([...sup, ...fresh].map((x) => [x.id, x])).values()];
    await markSupportSeen();
    rerender();
  });
  if (sup.length) markSupportSeen().then(() => rerender());
}

export async function noticesClick(act, b) {
  if (!act.startsWith('ntc-')) return false;
  const id = String(b.dataset.id || '').toLowerCase();
  if (act === 'ntc-set') { openTripSettings(); return true; }
  if (act === 'ntc-on') { openColleague(id, { ask: true }); return true; }
  if (act === 'ntc-later') { await answerAsk(id, false); return true; }
  if (act === 'ntc-mute') { await answerAsk(id, true); return true; }
  if (act === 'ntc-admin') { await openAdminIdeas(() => rerender()); return true; }
  if (act === 'ntc-sup-admin') { await openAdminSupport(() => rerender()); return true; }
  return false;
}
