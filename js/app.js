// CABINA — главный модуль: экраны, навигация, настройки.
import { I, esc, small, pageHead, openLayer, closeLayer, sheet, toast, confirmDialog, attachSwipe, attachLongPress, attachReorder, MONTHS, MONTHS_PREP, MONTHS_SHORT, WD, hm, whenShort, dayMonth, plural, fmtSize, layerCount, highlight, searchWords, normSearch } from './ui.js';
import { S, loadAll, onChange, emit, timeNorms, statsOf, nowLocal, routeOf, locoLabel, locoKey, locosOf, locoChips, saveSettings, setOnboarded, deleteNote, deleteTrip, isLive, isPending, tripNow, refreshLive, myPay, overRestByTrip, saveBackupInfo, EXTRA_KEYS, extraOrder, TEXT_SIZES, textSize } from './store.js';
import { monthSummary, normSoFar, fmtDur, fmtHours, parseLocal, MIN, DAY, dateKeyOf } from './calc.js';
import { yearInfo, officialYears, mergeCalendarData, normWeek } from './calendar.js';
import { openTripForm, openDayOffEdit, openAbsenceForm, openAbsenceList, openNoteForm, openLocoNotesSheet, ABS_TYPES, setNavigator, setTariffsOpener, fmtDate } from './forms.js';
import { colNotesListHtml } from './loconotes.js';
import { renderDocs, hydrateThumbs, uploadFiles, mkdir, openDoc, docMenu, docState, docsCount } from './docs.js';
import { exportBackup, importBackup } from './backup.js';
import { skyPhase } from './sun.js';
import { renderSearch, searchResultsHtml } from './search.js';
import { loadTours, resetTours, tourActive, setTourScreen, noteTourScreen, toursOff, setToursOff, tourUsed } from './tour.js';
import { homeTour, swipeTour, settingsTour, workTour, tariffsTour, housesTour, fixTour, careerTour, calDayTour, moneyTour, payModeTour, colleaguesTour, shareTour } from './tours.js';
import { isMemoryMode } from './db.js';
import { currentRest, turnaroundNow } from './rest.js';
import { payMonth, tripPay, overRestIntervals, hasRate, fmtRub } from './pay.js';
import { lockOn, lockScreen, initLock, openLockSettings } from './lock.js';
import { initMoney, applyMoney, toggleMoney, eyeBtn, flipOn, setFlip } from './money.js';
import { renderWork, renderRoutes, renderTariffs, renderHouses, workClick, workChange, openTariffSection } from './work.js';
import { renderProfile, renderProfileEdit, profileClick, profileChange } from './profile.js';
import { plusOn } from './plus-tag.js';
import { renderAvatarEdit, avatarClick, avatarInput, avatarChange, premiumOk, adminOk, refreshPremium, hasAvatar, avatarRights, resumeAvatarEditor } from './avatar-edit.js';
import { avatarSvg, normalizeAvatar } from './avatar.js';
import { renderStats, statsClick, statsTap, statsAt } from './stats.js';
import { renderGrowth, growthClick } from './growth.js';
import { payslipCard, renderPayslip, loadPayslip, clearPayslip, payslipAction, choosePayslipMonth } from './payslip.js';
import { initAi, renderAi, aiClick, aiInput, aiKey, aiEnter, aiCardHtml } from './ai.js';
import { renderVu45, bindVu45 } from './vu45.js';
import { renderFix, fixInput, fixSlope } from './fix.js';
import { renderPhones, phonesListHtml, openPhoneForm, forgetGroup } from './phones.js';
import { renderCareer, careerClick, careerChange, loyaltyReminder, reminderHtml } from './career.js';
import { medReminder, medBannerHtml, medClick } from './med.js';
import { yearNagHtml, yearClick } from './year.js';
import { openWelcome, openQuickStart, quickStartDue, startCardHtml, welcomeClick } from './welcome.js';
import { guideModes, guideHtml, introHtml } from './install-guide.js';
import { openRemind, restRemindKind } from './remind.js';
import { renderAccount, accountClick, accountSubmit, accountEnter, accountRedirect, setAccountVersion, accountRowHtml, startSignup, startAccount } from './account.js';
import { guestLockHtml } from './guest.js';
import { consumeAuthRedirect, touch, session, inviteFromHash, rememberInvite, savedInvite, isGuest } from './auth.js';
import { initColleagues, colleaguesHtml, colTileHtml, renderTeam, teamReset, renderColleagues, colleaguesClick, colleaguesSubmit, colleaguesInput, colleaguesTick, colleaguesWake, myDataHtml,
  colleaguesAccountHtml, renderPrivacy, loadColleagues, colleaguesError, openShowMe, colNotesAll, notesUseful } from './colleagues.js';
import { initPull, pullDemo, PULL_STYLES, pullStyle } from './pull.js';
import { legalReady, policyHtml, APP_URL, GROUPS_LIVE, SIGNUP_OPEN } from './legal.js';
import { renderAwards, renderRecords, openAward, awardSnapshot, awardNews, celebrate, grantAccountAward, awardsTileHtml } from './awards.js';
import { openShareSheet, checkShareHash, shareable } from './share.js';
import { checkDepotHash } from './depot.js';
import { openTableExport, importTableFile } from './table.js';
import { importBlocknotFile } from './blocknot.js';
import { renderHelp, helpListHtml } from './help.js';
import { groupsRowHtml, groupsTileHtml, renderGroups, renderGroup, groupsClick, groupsInput, groupsReset, groupFromHash, joinByCode } from './groups.js';
import { renderFamily, familyRowHtml, familyProfileRowHtml, familyClick } from './family.js';
import { initInvites, renderInvites, invitesClick, loadInvites, signupNagHtml, nagClick } from './invites.js';
import { initIdeas, renderIdeas, ideasClick, ideasInput, loadIdeas, ideasRowHtml, checkAdminIdeas } from './ideas.js';
import { initNotices, bellHtml, renderNotices, noticesEnter, noticesClick, noticeCount } from './notices.js';
import { initNews, renderNews, newsEnter, newsClick, loadNews, newsTileHtml, newsRowHtml, newsUnseen, newsInput, newsReset } from './news.js';
import { initSupport, renderSupport, supportEnter, supportClick, supportRowHtml, loadSupport, checkAdminSupport } from './support.js';
import { initLearn, renderLearn, renderLearnRoad, renderLearnModules, renderLearnMe, learnClick, learnAfter, learnResume, streakNagHtml, streakNudgeNow, streakClick } from './learn.js';

export const VERSION = '2.55.0';
const app = document.getElementById('app');
// tab — вкладка нижнего меню; pages — открытые поверх неё экраны (последний — текущий)
const V = { tab: 'home', pages: [], y: 2026, m: 10, extra: null, notesQ: '', tripQ: '', phonesQ: '', phonesGroup: null, sel: null, helpQ: '', helpOpen: new Set() };
const page = () => V.pages[V.pages.length - 1] || null;

const p2 = (n) => String(n).padStart(2, '0');

// ---------------------------------------------------------------- тема
// Крупный шрифт телефона (2.52.2): Chrome на Android увеличивает весь текст страницы по настройке «Размер шрифта»
// телефона, а рамки кнопок и строк — нет, и вёрстка разъезжалась. Узнаём, во сколько раз браузер увеличил текст
// (ширина надписи на странице против той же надписи на холсте — холст браузер не увеличивает), и включаем
// ту же раскладку, что у своего «крупного» / «очень крупного» текста, а свой множитель уменьшаем, чтобы текст
// не увеличился дважды. Получается больший из двух размеров: телефона или выбранного в CABINA, но не больше SYS_MAX
// (на телефонах шрифт можно увеличить вдвое — экраны CABINA при этом не помещаются; мельче можно раздвинуть пальцами).
const FS = { m: 1, l: 1.15, xl: 1.3 };
const SYS_MAX = 1.3;
function sysTextScale() {
  try {
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { const t = +localStorage.getItem('cabina-test-sysscale'); if (t) return t; }
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'position:absolute;left:0;top:0;opacity:0;pointer-events:none;white-space:nowrap;font:400 40px/1 sans-serif;letter-spacing:0';
    el.textContent = 'MMMMMMMMMM';
    document.body.appendChild(el);
    const dom = el.getBoundingClientRect().width;
    el.remove();
    const cx = document.createElement('canvas').getContext('2d');
    cx.font = '400 40px sans-serif';
    const r = dom / cx.measureText('MMMMMMMMMM').width;
    return Number.isFinite(r) && r > 1.05 && r < 3 ? Math.round(r * 100) / 100 : 1;
  } catch { return 1; }
}
function applyTheme() {
  const t = S.settings.theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#07090f' : '#eef1f7');
  const z = textSize(), sys = sysTextScale(), eff = Math.max(FS[z], Math.min(sys, SYS_MAX));
  const level = eff >= 1.25 ? 'xl' : eff >= 1.1 ? 'l' : 'm';
  if (level === 'm') document.documentElement.removeAttribute('data-text');
  else document.documentElement.setAttribute('data-text', level);
  // --sys — во сколько раз телефон увеличил текст: размеры без множителя --fs делят на него, где нужно ровно столько пикселей
  if (sys > 1) { document.documentElement.style.setProperty('--fs', String(Math.round(eff / sys * 1000) / 1000)); document.documentElement.style.setProperty('--sys', String(sys)); }
  else { document.documentElement.style.removeProperty('--fs'); document.documentElement.style.removeProperty('--sys'); }
}

// ---------------------------------------------------------------- небо
// Сцены неба по положению солнца: рассвет, день, закат; ночь — исходная сцена темы.
const SCENES = {
  sunrise: { vars: { '--sky-1': '#22305a', '--sky-2': '#7a5b8f', '--sky-3': '#f2956b', '--sky-4': '#ffd99a', '--silhouette': '#0e1424', '--star': 'rgba(255,255,255,.28)', '--rail': '#ffd08a' }, glow: [300, 176], glowR: 190, clouds: 0.35, dip: [262, 338] },
  day: { vars: { '--sky-1': '#2a66cf', '--sky-2': '#4f8fe3', '--sky-3': '#8fc0f0', '--sky-4': '#d4eafc', '--silhouette': '#15304a', '--star': 'transparent', '--rail': '#ffffff' }, glow: [300, 96], glowR: 130, clouds: 0.8 },
  sunset: { vars: { '--sky-1': '#1a1436', '--sky-2': '#5c1f48', '--sky-3': '#d9482c', '--sky-4': '#ffab45', '--silhouette': '#08060e', '--star': 'rgba(255,255,255,.35)', '--rail': '#ffb070' }, glow: [300, 178], glowR: 170, clouds: 0.25 },
  night: { vars: null, glow: null, glowR: 150, clouds: 0 },
};
export const sceneVars = (phase) => (SCENES[phase]?.vars ? Object.entries(SCENES[phase].vars).map(([k, v]) => `${k}:${v}`).join(';') : '');
function skySVG(phase = 'night') {
  const S0 = SCENES[phase] || SCENES.night;
  // лес по горизонту (детерминированный)
  let seed = 7;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  let d = 'M0 250 L0 186';
  for (let x = 0; x <= 400; x += 6 + rnd() * 6) {
    const inDip = S0.dip && x > S0.dip[0] && x < S0.dip[1];
    const h = inDip ? 180 + rnd() * 4 : 166 + rnd() * 16 - (x > 260 && x < 340 ? 6 : 0);
    d += ` L${x.toFixed(1)} ${(186 - rnd() * 3).toFixed(1)} L${(x + 3).toFixed(1)} ${h.toFixed(1)} L${(x + 6).toFixed(1)} ${(186 - rnd() * 3).toFixed(1)}`;
  }
  d += ' L400 186 L400 250 Z';
  const stars = Array.from({ length: 26 }, () => `<circle cx="${(rnd() * 400).toFixed(0)}" cy="${(rnd() * 90).toFixed(0)}" r="${(0.4 + rnd() * 0.8).toFixed(2)}" style="fill:var(--star)" opacity="${(0.3 + rnd() * 0.7).toFixed(2)}"/>`).join('');
  const vp = [318, 183];
  return `<svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--sky-1)"/><stop offset=".42" style="stop-color:var(--sky-2)"/><stop offset=".68" style="stop-color:var(--sky-3)"/><stop offset=".76" style="stop-color:var(--sky-4)"/></linearGradient>
      <radialGradient id="sun" cx="${S0.glow ? S0.glow[0] : vp[0]}" cy="${S0.glow ? S0.glow[1] : vp[1] - 4}" r="${S0.glowR}" gradientUnits="userSpaceOnUse"><stop offset="0" style="stop-color:var(--sky-4)" stop-opacity=".95"/><stop offset=".35" style="stop-color:var(--sky-3)" stop-opacity=".45"/><stop offset="1" style="stop-color:var(--sky-3)" stop-opacity="0"/></radialGradient>
      <radialGradient id="lamp" r=".5"><stop offset="0" stop-color="#fff6d8"/><stop offset=".3" stop-color="#ffd27a" stop-opacity=".8"/><stop offset="1" stop-color="#ff7a2e" stop-opacity="0"/></radialGradient>
      <linearGradient id="railg" x1="0" y1="1" x2="0" y2="0"><stop offset="0" style="stop-color:var(--rail)" stop-opacity=".15"/><stop offset="1" style="stop-color:var(--rail)" stop-opacity=".9"/></linearGradient>
    </defs>
    <rect width="400" height="250" fill="url(#sk)"/>${stars}
    <rect width="400" height="250" fill="url(#sun)"/>
    ${S0.clouds ? [[60, 112, 1], [170, 128, 0.8], [300, 104, 0.9], [120, 150, 0.6]].map(([cx, cy, k]) => `<g fill="#fff" opacity="${(S0.clouds * k * 0.75).toFixed(2)}"><ellipse cx="${cx}" cy="${cy}" rx="${26 * k}" ry="${5 * k}"/><ellipse cx="${cx - 8 * k}" cy="${cy - 4 * k}" rx="${11 * k}" ry="${6 * k}"/><ellipse cx="${cx + 7 * k}" cy="${cy - 5 * k}" rx="${13 * k}" ry="${7.5 * k}"/></g>`).join('') : ''}
    <path d="${d}" style="fill:var(--silhouette)"/>
    <g stroke="url(#railg)" stroke-width="1.4" fill="none"><path d="M168 250 L${vp[0] - 4} ${vp[1] + 3}"/><path d="M276 250 L${vp[0] + 4} ${vp[1] + 3}"/></g>
    <g>
      <rect x="${vp[0] - 11}" y="${vp[1] - 18}" width="22" height="20" rx="6" style="fill:var(--silhouette)"/>
      <rect x="${vp[0] - 7.5}" y="${vp[1] - 15}" width="15" height="6" rx="2.6" fill="#ff8a4a" opacity=".35"/>
      <circle cx="${vp[0] - 5.5}" cy="${vp[1] - 3}" r="9" fill="url(#lamp)"/><circle cx="${vp[0] + 5.5}" cy="${vp[1] - 3}" r="9" fill="url(#lamp)"/>
      <circle cx="${vp[0] - 5.5}" cy="${vp[1] - 3}" r="1.6" fill="#fff"/><circle cx="${vp[0] + 5.5}" cy="${vp[1] - 3}" r="1.6" fill="#fff"/>
    </g>
  </svg>`;
}
const SKY_CACHE = {};
const skyFor = (phase) => SKY_CACHE[phase] || (SKY_CACHE[phase] = skySVG(phase));

// ---------------------------------------------------------------- главная
function ring(pct) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const frac = pct == null ? 1 : Math.min(1, Math.max(0, pct));
  const label = pct == null ? '—' : `${Math.round(pct * 100)}%`;
  const done = pct != null && pct >= 1;
  return `<div class="ring" role="img" aria-label="Выполнение нормы ${label}">
    <svg viewBox="0 0 100 100"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${done ? '#6be3b2' : '#ff7a3d'}"/><stop offset="1" stop-color="${done ? '#2fd08a' : '#ff3d3d'}"/></linearGradient></defs>
      <circle class="ring-track" cx="50" cy="50" r="${r}" fill="none" stroke-width="9"/>
      ${pct == null ? '' : `<circle class="ring-val" cx="50" cy="50" r="${r}" fill="none" stroke="url(#rg)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - frac)).toFixed(2)}" ${frac === 0 ? 'opacity="0"' : ''}/>`}
    </svg><div class="ring-label">${label}</div></div>`;
}

function bigDur(min) {
  const v = Math.round(min);
  return `<span>${Math.floor(v / 60)}<small>ч</small></span><span>${p2(v % 60)}<small>мин</small></span>`;
}

function tripRow(t, mk, payCtx) {
  const st = statsOf(t);
  const live = isLive(t);
  const pending = live && isPending(t);
  const s = new Date(st.start);
  // сменили локомотив — по значку на каждый (2.19.7)
  const locos = locoChips(t);
  const route = routeOf(t);
  const part = st.byMonth[mk];
  const partial = !live && part && Math.round(part.work) !== Math.round(st.work);
  // будущая поездка («Ждёт явки») ещё не заработала: «≈ 0 ₽» не показываем (2.47, просьба Никиты)
  const pay = payCtx && !pending ? tripPay(t, st, payCtx.cfg, { overRestMin: payCtx.or.get(t.id) || 0 }) : null;
  const chips = [
    pending ? `<span class="chip pending">${small(I.clock, 13)} Ждёт явки</span>` : live ? '<span class="chip live"><span class="live-dot"></span> В пути</span>' : '',
    ...locos.map((l) => `<span class="chip loco${l.kindLabel ? ' has-kind' : ''}">${small(I.train, 13)} <span>${esc(locoLabel(l.type, l.number))}</span>${l.kindLabel ? `<small class="chip-kind">${esc(l.kindLabel)}</small>` : ''}</span>`),
    st.night ? `<span class="chip" style="--c:var(--night)">${small(I.moon, 13)} ${fmtDur(st.night, { short: true })}</span>` : '',
    st.holiday ? `<span class="chip" style="--c:var(--holiday)">${small(I.calStar, 13)} ${fmtDur(st.holiday, { short: true })}</span>` : '',
    (t.passenger || []).length ? `<span class="chip" style="--c:var(--medical)">${small(I.passenger, 13)} пасс.</span>` : '',
  ].join('');
  const sel = V.sel ? (shareable(t) ? (V.sel.has(t.id) ? 'true' : 'false') : 'off') : null;
  return `<div class="swipe ${sel ? 'sel-mode' : ''}" data-swipe="${esc(t.id)}">
  <button class="swipe-del" data-act="trip-del" data-id="${esc(t.id)}" aria-label="Удалить поездку" tabindex="-1">${I.trash}<span>Удалить</span></button>
  <button class="trip swipe-row ${live ? 'is-live' : ''}" data-act="trip" data-id="${esc(t.id)}"${sel ? ` aria-pressed="${sel === 'true'}"${sel === 'off' ? ' data-off="1"' : ''}` : ''}>
    ${sel ? '<span class="sel-dot" aria-hidden="true"></span>' : ''}<div class="date-block"><div class="d">${s.getUTCDate()}</div><div class="mo">${MONTHS_SHORT[s.getUTCMonth()]}</div><div class="wd">${WD[s.getUTCDay()]}</div></div>
    <div class="trip-mid">
      <div class="trip-time">${pending ? `Явка в <span class="nw">${hm(st.start)}</span>` : `<span class="nw">${hm(st.start)} —</span> <span class="nw">${live ? 'сейчас' : hm(st.end)}</span>`}</div>
      <div class="trip-route${locos.length > 1 || (t.legs || []).length ? ' multi' : ''}">${small(I.route, 15)}<span>${route ? esc(route) : 'Участок не указан'}</span></div>
      ${chips ? `<div class="chips">${chips}</div>` : ''}
    </div>
    <div class="trip-right"><div class="dur">${pending ? '' : fmtDur(st.work, { short: true })}${partial ? `<small>в этом мес. ${fmtDur(part.work, { short: true })}</small>` : ''}${pay ? `<small class="earn money">≈ ${fmtRub(pay.net)}</small>` : ''}</div><span class="chev">${small(I.right, 18)}</span></div>
  </button></div>`;
}

// Выходной и полный отдых (2.21.2) на главной: нажатием правится окончание
const editableRest = (r) => r && ['dayOff', 'full', 'fullOff'].includes(r.kind);

// Нормативное время маршрута на главном: начало приёмки и отправление (только справка)
function normsLine(t) {
  const n = timeNorms(t);
  if (!n || !(n.accept || n.depart)) return '';
  const s = statsOf(t).start;
  return `<div class="t2">${[n.accept ? `Начало приёмки ${hm(s + n.accept * MIN)}` : '', n.depart ? `отправление ${hm(s + n.depart * MIN)}` : ''].filter(Boolean).join(' · ').replace(/^о/, 'О')}</div>`;
}
// в пути, но до отправления по нормативу: сколько осталось
function departBanner(t, now) {
  const n = t && timeNorms(t);
  if (!n?.depart) return '';
  const dep = statsOf(t).start + n.depart * MIN;
  if (dep <= now) return '';
  return `<button class="rest-banner pending depart" data-act="trip" data-id="${esc(t.id)}"><span class="pulse"></span><div class="grow" style="flex:1;min-width:0"><div class="t1">До отправления ${(dep - now) / MIN < 60 ? `${Math.round((dep - now) / MIN)} мин` : fmtDur((dep - now) / MIN)}</div>${normsLine(t)}</div><span class="chev">${small(I.right, 18)}</span></button>`;
}

// Напоминание о вознаграждении за преданность (за 90 дней до срока и до месяца выплаты)
function loyaltyBanner() { const r = loyaltyReminder(); return r ? reminderHtml(r) : ''; }
// Колокольчик «Напомнить в календаре» (2.21.7) рядом с отдыхом и явкой
// 2.54.5: «до 14:15» вместо «до сегодня, 14:15» — сегодня подразумевается; завтра и дальше — с днём, как раньше
const untilShort = (ms, now) => whenShort(ms, now).replace(/^сегодня, /, '');
const remindBtn = (what, at, label) => `<button class="icon-btn remind-btn" data-act="remind" data-what="${what}" data-at="${at}" aria-label="${label}">${I.bell}</button>`;
function medBanner() { const r = medReminder(); return r ? medBannerHtml(r) : ''; }

// 2.16.1: сайт переехал с GitHub на наш сервер в России. Записи привязаны к адресу сайта, поэтому переносятся копией.
const OLD_SITE = location.hostname === 'nikthecreator99.github.io';
function moveNag() {
  if (!OLD_SITE) return '';
  return `<div class="nag move-nag" role="status"><span class="ico" style="--c:var(--accent)">${I.download}</span><div class="grow"><div class="t1">CABINA переехала на <span class="nowrap">cabina-app.ru</span></div><div class="t2">Этот адрес скоро отключится. Сохраните копию, откройте новый адрес и там: Профиль → ⚙ Настройки → «Восстановить из копии».</div></div>
    <div class="nag-btns"><button class="btn btn-primary btn-sm" data-act="nag-save">Сохранить копию</button><a class="btn btn-ghost btn-sm" href="${esc(APP_URL)}" target="_blank" rel="noopener">Открыть новый адрес</a></div></div>`;
}

// Плашка о резервной копии (2.47: по умолчанию раз в неделю, частота — в «Данные и резервная копия»), если есть что терять
const BK_EVERY = [[7, 'Неделя'], [14, '2 недели'], [30, 'Месяц'], [0, 'Нет']];
const bkEvery = () => { const v = S.backup.every; return BK_EVERY.some(([d]) => d === v) ? v : 7; };
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
function backupNag(now) {
  if (!S.trips.length || OLD_SITE) return '';
  const b = S.backup;
  const every = bkEvery();
  const ref = b.lastAt || b.since;
  if (!every || !ref || Date.now() < (b.snoozeUntil || 0) || Date.now() - ref < every * DAY) return '';
  const days = Math.floor((Date.now() - (b.lastAt || 0)) / DAY);
  const text = b.lastAt ? `Последняя копия была ${days} ${plural(days, 'день', 'дня', 'дней')} назад — ${IS_MOBILE ? 'отправить себе' : 'сохранить'}?` : 'Вы ещё не сохраняли резервную копию — сохранить?';
  return `<div class="nag" role="status"><span class="ico" style="--c:var(--warn)">${I.download}</span><div class="grow"><div class="t1">${text}</div><div class="t2">Записи хранятся только в этом телефоне.</div></div>
    <div class="nag-btns"><button class="btn btn-primary btn-sm" data-act="nag-save">${IS_MOBILE && b.lastAt ? 'Отправить' : 'Сохранить'}</button><button class="icon-btn" data-act="nag-later" aria-label="Напомнить позже">${I.x}</button></div></div>`;
}
// Сколько прошло с последней копии — для карточки в «Данные и резервная копия»
function backupAge() {
  const at = S.backup.lastAt;
  if (!at) return { t1: 'Копии ещё нет', t2: 'Без неё записи не вернуть, если телефон потеряется или сломается', warn: true };
  const days = Math.floor((Date.now() - at) / DAY);
  const ago = days <= 0 ? 'сегодня' : days === 1 ? 'вчера' : `${days} ${plural(days, 'день', 'дня', 'дней')} назад`;
  const every = bkEvery() || 30;
  return { t1: `Последняя копия — ${ago}`, t2: new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }), warn: days >= every };
}

let homeLaunchTime;
function renderHome() {
  refreshLive();
  const now = nowLocal();
  const nd = new Date(now);
  const isCurrent = nd.getUTCFullYear() === V.y && nd.getUTCMonth() + 1 === V.m;
  const sum = monthSummary(V.y, V.m, S.trips, S.absences);
  const yi = yearInfo(V.y);
  const pct = sum.pct;
  const remain = sum.normMin - sum.work;
  const over = sum.normMin > 0 && remain < 0;
  const cfg = myPay();
  const payCtx = hasRate(cfg) ? { cfg, or: overRestByTrip() } : null;
  const pay = payCtx ? payMonth(V.y, V.m, S.trips, S.absences, cfg, statsOf, { overRest: overRestIntervals(S.trips, statsOf) }) : null;

  // На второй строке — норма на сегодняшнюю дату.
  const soFar = isCurrent ? normSoFar(V.y, V.m, dateKeyOf(now), S.absences, sum.norm) : null;
  const showSoFar = soFar != null && sum.normMin > 0 && Math.round(soFar * 60) !== sum.normMin;
  const normHead = `<div class="hero-norm" id="hero-norm">Норма: <b class="num">${fmtHours(sum.norm)}</b>${showSoFar ? `<span class="so-far">На ${dayMonth(now)} — <span class="num">${fmtHours(soFar)}</span></span>` : ''}</div>`;
  let normHtml = '';
  if (sum.normMin === 0 && sum.base > 0) normHtml = `<div class="norm-full">Норма на этот месяц полностью покрыта отвлечениями.</div>`;
  // 2.54.5: строки «179 ч по календарю − 7 ч отвлечений» нет — норма вверху уже за вычетом, отвлечения видны внизу карточки
  else if (!yi.official) normHtml = `<div class="norm-sub">Предварительно: календарь на ${V.y} год ещё не утверждён</div>`;
  let remainHtml;
  if (sum.normMin === 0) remainHtml = sum.work > 0 ? `<div class="remain over">Сверх нормы<b>+${fmtDur(sum.work)}</b></div>` : `<div class="remain">Норма<b>покрыта</b></div>`;
  else if (over) remainHtml = `<div class="remain over">Сверх нормы<b>+${fmtDur(-remain)}</b></div>`;
  else if (remain === 0) remainHtml = `<div class="remain over">Норма<b>выполнена</b></div>`;
  else remainHtml = `<div class="remain">Осталось<b>${fmtDur(remain)}</b></div>`;

  // компактная стопка: только ненулевые строки
  const lines = [
    sum.night > 0 ? ['night', 'Ночные', fmtDur(sum.night)] : null,
    sum.holiday > 0 ? ['holiday', 'Праздничные', fmtDur(sum.holiday)] : null,
    sum.overtime > 0 ? ['over', 'Переработка', fmtDur(sum.overtime)] : null,
    ...Object.entries(ABS_TYPES).filter(([k]) => sum.absByType[k] > 0).map(([k, v]) => [k, v.label, `−${fmtHours(sum.absByType[k])}`]),
  ].filter(Boolean);
  const linesHtml = lines.length ? `<div class="hero-lines">${lines.map(([k, l, v]) => `<div class="hl hl-${k}"><span>${l}:</span> <b>${v}</b></div>`).join('')}</div>` : '';
  let payHtml = '';
  if (pay && pay.net > 0) payHtml = `<div class="hero-pay"><span class="pay-sum">${small(I.wallet, 16)} Заработано:</span> <span class="pay-sum"><b class="money">${fmtRub(pay.net)}</b>${pay.shiftTest ? '<span class="test-tag" title="Тестовый режим: оплата по сменам">тест</span>' : ''}${eyeBtn()}</span></div>`;
  else if (!payCtx && (sum.monthTrips.length || isCurrent)) payHtml = `<button class="hero-pay set" data-act="set-rate">${small(I.wallet, 16)} ${cfg.mode === 'avg' ? 'Заполните средний за час' : 'Заполните тарифную ставку'} ›</button>`;

  const absCount = sum.monthAbs.length;
  const rest = isCurrent ? currentRest(now) : null;
  const turn = isCurrent ? turnaroundNow(now) : null; // отдых в пункте оборота: положенный → 100 % → переотдых (2.24.8)
  // поездка важнее отдыха (2.26.2): идёт или скоро явка — плашки отдыха после прошлой поездки нет (currentRest и turnaroundNow — null)
  const cur = isCurrent ? tripNow(now) : null;
  const lt = cur?.trip || null;
  const pend = cur?.soon ? lt : null;
  const trips = [...sum.monthTrips].sort((a, b) => (isLive(b) - isLive(a)) || statsOf(b).start - statsOf(a).start);
  const mk = sum.mk;

  const phase = skyPhase(Date.now(), S.settings.tz);
  const restText = rest ? (rest.kind === 'queue' ? `${rest.label} · вызов не раньше ${untilShort(rest.until, now)}` : `${rest.label} · до ${untilShort(rest.until, now)}`) : '';
  app.innerHTML = `<div class="sky" data-phase="${phase}" style="${sceneVars(phase)}">${skyFor(phase)}</div>
  <div class="screen home-screen">
    <div class="home-top ${phase !== 'night' ? 'on-sky' : ''}">
      <div class="home-head">
        <button class="round-btn" data-act="go" data-page="work" aria-label="Меню: настройки работы">${I.menu}</button>
        <div class="month-switch">
          <button data-act="prev" aria-label="Предыдущий месяц">${small(I.left, 18)}</button>
          ${isCurrent ? `<div class="month-title" aria-live="polite">${MONTHS[V.m - 1]}</div>`
            : `<button class="month-title back-today" data-act="today" aria-live="polite" aria-label="${MONTHS[V.m - 1]} ${V.y}. Вернуться к текущему месяцу">${MONTHS[V.m - 1]}${V.y !== nd.getUTCFullYear() ? ` ${V.y}` : ''}<small>к сегодня</small></button>`}
          <button data-act="next" aria-label="Следующий месяц">${small(I.right, 18)}</button>
        </div>
        <button class="round-btn" data-act="go" data-page="search" aria-label="Поиск по поездкам">${I.search}</button>

      </div>
      <section class="glass hero" data-act="stats" role="button" tabindex="0" aria-label="Итоги месяца — открыть статистику">
        ${normHead}
        <span class="hero-link"><span>Статистика<span class="hero-chevron" aria-hidden="true">›</span></span></span>
        <div class="hero-left">
          <div class="big num ${Math.floor(Math.round(sum.work) / 60) >= 100 ? 'long' : ''}" aria-label="Отработано в ${MONTHS_PREP[V.m - 1]}: ${fmtDur(sum.work)}">${bigDur(sum.work)}</div>
          ${normHtml}
        </div>
        ${ring(sum.normMin === 0 ? null : pct)}
        ${payHtml}
        ${remainHtml}
        <div class="hero-foot"><div class="hero-row">${linesHtml}<button class="btn hero-abs" data-act="absences">Отвлечения${absCount ? `<span class="count" aria-label="в этом месяце: ${absCount}">${absCount}</span>` : ''}</button></div></div>
      </section>
    </div>
    ${moveNag()}
    <button class="btn btn-primary" data-act="add-trip">${I.plus} Добавить поездку</button>
    ${isCurrent ? startCardHtml() : ''}
    ${pend ? `<div class="banner-row"><button class="rest-banner pending" data-act="trip" data-id="${esc(pend.id)}"><span class="pulse"></span><div class="grow" style="flex:1;min-width:0"><div class="t1">До явки осталось ${fmtDur((statsOf(pend).start - now) / MIN)}</div><div class="t2">Явка ${whenShort(statsOf(pend).start, now)}${routeOf(pend) ? ` · ${esc(routeOf(pend))}` : ''}</div>${normsLine(pend)}</div><span class="chev">${small(I.right, 18)}</span></button>${remindBtn('yavka', statsOf(pend).start, 'Напомнить о явке в календаре')}</div>` : ''}
    ${departBanner(lt && !pend ? lt : null, now)}
    ${turn ? turnBanner(turn, now) : rest ? `<div class="banner-row"><button class="rest-banner" data-act="${editableRest(rest) ? 'dayoff-edit' : 'trip'}" data-id="${esc(rest.trip.id)}"${editableRest(rest) ? ` aria-label="${rest.kind === 'dayOff' ? 'Выходной' : 'Полный отдых'} — изменить время окончания"` : ''}><span class="pulse"></span><div class="grow" style="flex:1;min-width:0"><div class="t1">${restText}</div><div class="t2">Осталось ${fmtDur(rest.left)}${rest.house ? ` · ${esc(rest.house)}` : ''}</div></div><span class="chev">${small(I.right, 18)}</span></button>${remindBtn(restRemindKind(rest.kind), rest.until, 'Напомнить о конце отдыха в календаре')}</div>` : ''}
    ${isCurrent ? streakNagHtml() + medBanner() + loyaltyBanner() + yearNagHtml(now) : ''}
    ${backupNag(now) || (isCurrent && !OLD_SITE ? signupNagHtml() : '')}
    <div class="sec-head"><h2>Поездки в ${MONTHS_PREP[V.m - 1]}</h2><span class="meta">${trips.length ? `${trips.length} ${plural(trips.length, 'поездка', 'поездки', 'поездок')}` : ''}</span></div>
    ${trips.length ? `<div class="list">${trips.map((t) => tripRow(t, mk, payCtx)).join('')}</div>`
      : `<div class="empty"><div class="em-ico">${I.train}</div><b>В ${MONTHS_PREP[V.m - 1]} поездок нет</b><p>Нажмите «Добавить поездку» — время, ночные и праздничные часы посчитаются автоматически.</p></div>`}
  </div>${V.sel ? selBar(trips) : ''}`;
  homeLaunchTime ??= performance.now();
  const elapsed = performance.now() - homeLaunchTime;
  const duration = 570, stagger = 85, maxSteps = 6;
  const entranceEnd = duration + maxSteps * stagger;
  // Keep the halo in phase when a calendar update rebuilds the home screen.
  app.querySelector('.home-screen').style.setProperty('--rest-pulse-delay', (entranceEnd - elapsed) + 'ms');
  if (elapsed < entranceEnd && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    Array.from(app.querySelectorAll('.home-screen > :not(.home-top)')).forEach((item, index) => {
      const delay = Math.min(index + 1, maxSteps) * stagger - elapsed;
      if (delay > -duration) item.animate?.([{ opacity: 0, translate: '0 -7px' }, { opacity: 1, translate: '0 0' }],
        { duration, delay, easing: 'ease-out', fill: 'backwards' });
    });
  }

}

// Отдых в пункте оборота на главном (2.24.8, просьба Никиты): пока не добавлена новая явка —
// сначала положенный отдых, когда он вышел — до 100 % рабочего времени поездки, потом — сколько уже переотдых.
function turnBanner(t, now) {
  const house = t.house ? ` · ${esc(t.house)}` : '';
  let t1, t2, cls = '';
  if (t.stage === 'rest') { t1 = `Отдых в пункте оборота · до ${untilShort(t.until, now)}`; t2 = `Осталось ${fmtDur(t.left)}${house}`; }
  else if (t.stage === 'full') { t1 = `Отдых 100 % · до ${untilShort(t.until, now)}`; t2 = `Осталось ${fmtDur(t.left)}${house}`; }
  else { cls = ' over'; t1 = `Переотдых ${fmtDur(t.over)}`; t2 = `Отдых 100 % вышел ${whenShort(t.since, now)}${house}`; }
  const remind = t.stage === 'over' ? '' : remindBtn('rest', t.until, t.stage === 'full' ? 'Напомнить о конце отдыха 100 % в календаре' : 'Напомнить о конце отдыха в календаре');
  return `<div class="banner-row"><button class="rest-banner turn-${t.stage}${cls}" data-act="trip" data-id="${esc(t.trip.id)}"><span class="pulse"></span><div class="grow" style="flex:1;min-width:0"><div class="t1">${t1}</div><div class="t2">${t2}</div></div><span class="chev">${small(I.right, 18)}</span></button>${remind}</div>`;
}

// Выбор поездок долгим нажатием (2.19): отправить напарнику QR-кодом или ссылкой
function selBar(trips) {
  const n = V.sel.size;
  const all = trips.filter(shareable);
  const allOn = all.length && all.every((t) => V.sel.has(t.id));
  return `<div class="sel-bar" role="toolbar" aria-label="Выбор поездок">
    <button class="icon-btn" data-act="sel-cancel" aria-label="Отменить выбор">${I.x}</button>
    <div class="grow"><b>${n ? `Выбрано: ${n}` : 'Выберите поездки'}</b>${all.length > 1 ? `<button class="link-btn" data-act="sel-all">${allOn ? 'Снять все' : 'Весь месяц'}</button>` : ''}</div>
    <button class="btn btn-primary btn-sm" data-act="sel-share" ${n ? '' : 'disabled'}>${small(I.share, 16)} Поделиться</button></div>`;
}
function startSel(id) {
  const t = S.trips.find((x) => x.id === id);
  if (!shareable(t)) { toast('Отправить можно только законченную поездку'); return; }
  swipe.closeAll();
  V.sel = new Set([id]);
  try { navigator.vibrate?.(15); } catch {}
  rerender();
}
function endSel() { if (!V.sel) return; V.sel = null; rerender(); }

// ---------------------------------------------------------------- дополнительно
function notesGroups() {
  const groups = new Map();
  for (const n of S.notes) {
    const k = locoKey(n.type, n.number);
    if (!groups.has(k)) groups.set(k, { type: n.type, number: n.number, notes: [] });
    groups.get(k).notes.push(n);
  }
  return [...groups.values()].map((g) => ({ ...g, notes: g.notes.sort((a, b) => b.createdAt - a.createdAt) }))
    .sort((a, b) => b.notes[0].createdAt - a.notes[0].createdAt);
}

// Список заметок с учётом поиска: слова ищутся в серии, номере и тексте, без учёта регистра и «ё»
function notesListHtml() {
  const words = searchWords(V.notesQ);
  let arr = notesGroups();
  if (words.length) {
    arr = arr.map((g) => {
      const label = `${locoLabel(g.type, g.number)} ${g.type} ${g.number}`;
      const notes = g.notes.filter((n) => { const hay = normSearch(`${label} ${n.text}`); return words.every((w) => hay.includes(w)); });
      return { ...g, notes };
    }).filter((g) => g.notes.length);
  }
  const col = colNotesListHtml((t) => { const hay = normSearch(t); return words.every((w) => hay.includes(w)); }, (t) => highlight(t, words));
  if (!S.notes.length) return `${col ? '' : `<div class="empty"><div class="em-ico">${I.note}</div><b>Заметок пока нет</b><p>Добавляйте заметки о локомотивах прямо в поездке или здесь.</p></div>`}${col}`;
  if (!arr.length) return col ||  `<div class="empty"><div class="em-ico">${I.search}</div><b>Ничего не найдено</b><p>Попробуйте другое слово или номер локомотива.</p></div>`;
  return arr.map((g) => {
    const trips = S.trips.filter((t) => locosOf(t).some((l) => locoKey(l.type, l.number) === locoKey(g.type, g.number))).length;
    return `<section class="loco-group">
      <div class="loco-head"><span class="ico" style="color:var(--accent)">${I.train}</span>
        <div class="name">${highlight(locoLabel(g.type, g.number), words)}<small>Тип ${highlight(g.type, words)} · номер ${highlight(g.number, words)}${trips ? ` · поездок: ${trips}` : ''}</small></div>
        <button class="icon-btn" data-act="note-add" data-type="${esc(g.type)}" data-number="${esc(g.number)}" aria-label="Добавить заметку">${I.plus}</button></div>
      ${g.notes.map((n) => `<div class="note"><div><div class="txt">${highlight(n.text, words)}</div><div class="when">${fmtDate(n.createdAt)}${n.updatedAt && n.updatedAt - n.createdAt > 60000 ? ' · изменена' : ''}${n.shared === true ? ` · <span class="ln-shared">видят коллеги</span>${notesUseful(n.id) ? ` · полезно: ${notesUseful(n.id)}` : ''}` : ''}</div></div>
        <div class="acts"><button class="icon-btn" data-act="note-edit" data-id="${esc(n.id)}" aria-label="Изменить заметку">${I.edit}</button><button class="icon-btn danger" data-act="note-del" data-id="${esc(n.id)}" aria-label="Удалить заметку">${I.trash}</button></div></div>`).join('')}
    </section>`;
  }).join('') + col;
}

function renderNotes() {
  return `<div class="page-head"><button class="icon-btn" data-act="extra-back" aria-label="Назад">${I.left}</button><h1>Заметки о локомотивах</h1></div>
    ${S.notes.length || colNotesAll().length ? `<div class="search"><span aria-hidden="true">${small(I.search, 18)}</span><input type="search" class="input" id="notes-q" placeholder="Поиск: серия, номер или слово" autocomplete="off" enterkeyhint="search" value="${esc(V.notesQ)}" aria-label="Поиск по заметкам">${V.notesQ ? `<button class="search-x" data-act="notes-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>` : ''}</div>` : ''}
    <button class="btn btn-primary" data-act="note-add">${I.plus} Новая заметка</button>
    <div id="notes-list" class="screen-list">${notesListHtml()}</div>`;
}

function renderExtra() {
  let html;
  if (V.extra === 'notes') html = renderNotes();
  else if (V.extra === 'docs') html = renderDocs();
  else if (V.extra === 'vu45') html = renderVu45();
  else if (V.extra === 'fix') html = renderFix();
  else if (V.extra === 'phones') html = renderPhones(V.phonesQ, V.phonesGroup);
  else {
    const locos = new Set(S.notes.map((n) => locoKey(n.type, n.number))).size;
    const docs = docsCount();
    const rows = {
      notes: `<button class="row" data-act="extra-notes" data-key="notes"><span class="ico" style="--c:var(--accent)">${I.note}</span>
          <div class="grow"><div class="t1">Заметки о локомотивах</div><div class="t2">${S.notes.length ? `${S.notes.length} ${plural(S.notes.length, 'заметка', 'заметки', 'заметок')} · ${locos} ${plural(locos, 'локомотив', 'локомотива', 'локомотивов')}` : 'Пока пусто'}</div></div>${small(I.right, 18)}</button>`,
      docs: `<button class="row" data-act="extra-docs" data-key="docs"><span class="ico" style="--c:var(--warn)">${I.folder}</span>
          <div class="grow"><div class="t1">Рабочие документы</div><div class="t2">${docs ? `${docs} ${plural(docs, 'файл', 'файла', 'файлов')} · доступны без интернета` : 'Схемы, перемычки, фото, PDF'}</div></div>${small(I.right, 18)}</button>`,
      phones: `<button class="row" data-act="extra-phones" data-key="phones"><span class="ico" style="--c:var(--ok)">${I.book}</span>
          <div class="grow"><div class="t1">Телефоны</div><div class="t2">${S.contacts.length ? `${S.contacts.length} ${plural(S.contacts.length, 'контакт', 'контакта', 'контактов')} · только в этом телефоне` : 'Нарядчик, дежурный, коллеги'}</div></div>${small(I.right, 18)}</button>`,
      vu45: `<button class="row" data-act="extra-vu45" data-key="vu45"><span class="ico" style="--c:var(--accent)">${I.brake}</span>
          <div class="grow"><div class="t1">ВУ-45</div><div class="t2">Тормозное нажатие и справка поезда</div></div>${small(I.right, 18)}</button>`,
      fix: `<button class="row" data-act="extra-fix" data-key="fix"><span class="ico" style="--c:var(--night)">${I.shoe}</span>
          <div class="grow"><div class="t1">Закрепление состава</div><div class="t2">Сколько башмаков и ручных тормозных осей нужно на уклоне</div></div>${small(I.right, 18)}</button>`,
      help: `<button class="row" data-act="go" data-page="help" id="extra-help" data-key="help"><span class="ico" style="--c:var(--accent)">${I.help}</span>
          <div class="grow"><div class="t1">Помощь и поддержка</div><div class="t2">Спросите своими словами: отдых, заработок, данные</div></div>${small(I.right, 18)}</button>`,
      shop: `<button class="row" data-act="extra-shop" data-key="shop"><span class="ico" style="--c:var(--accent)">${I.medal}</span>
          <div class="grow"><div class="t1">CABINA Плюс</div><div class="t2">Листок, статистика, обучение и премиум-персонажи</div></div>${small(I.right, 18)}</button>`,
      news: newsRowHtml(),
      ideas: legalReady() ? ideasRowHtml('extra-ideas').replace('<button class="row"', '<button class="row" data-key="ideas"') : '',
    };
    // один общий список; порядок меняется удержанием пальца (2.21) и хранится в настройках
    // CABINA AI (2.34, решение Никиты 14.11.2026) — в самом верху, крупной плашкой, в перестановке не участвует
    html = `<div class="page-head"><h1>Ещё</h1></div>
      ${aiCardHtml()}
      <div class="panel ps-menu">
        ${payslipCard()}
        <div class="extra-list" id="extra-list">${extraOrder().map((k) => rows[k]).join('')}</div>
      </div>
      <p class="hint extra-tip">Порядок можно поменять: удержите строку пальцем и двигайте вверх или вниз.</p>`;
  }
  return html;
}

// ---------------------------------------------------------------- настройки (из профиля, шестерёнка)
const TZ = [
  ['Europe/Kaliningrad', 'Калининград (МСК−1)'], ['Europe/Moscow', 'Москва (МСК)'], ['Europe/Samara', 'Самара (МСК+1)'],
  ['Asia/Yekaterinburg', 'Екатеринбург (МСК+2)'], ['Asia/Omsk', 'Омск (МСК+3)'], ['Asia/Krasnoyarsk', 'Красноярск (МСК+4)'],
  ['Asia/Novosibirsk', 'Новосибирск (МСК+4)'], ['Asia/Irkutsk', 'Иркутск (МСК+5)'], ['Asia/Yakutsk', 'Якутск (МСК+6)'],
  ['Asia/Chita', 'Чита (МСК+6)'], ['Asia/Vladivostok', 'Владивосток (МСК+7)'], ['Asia/Magadan', 'Магадан (МСК+8)'],
  ['Asia/Kamchatka', 'Камчатка (МСК+9)'], ['auto', 'Как на устройстве'],
];
let deferredInstall = null;
let installedThisVisit = false;
window.addEventListener('appinstalled', () => {
  installedThisVisit = true; deferredInstall = null;
  if (page() === 'set-install') rerender();
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; if (['settings', 'set-install'].includes(page())) render(); });
const isStandalone = () => installedThisVisit || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let storageInfo = null;
async function refreshStorage() {
  try {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    storageInfo = { usage: est?.usage || 0, quota: est?.quota || 0, persisted: !!persisted };
  } catch { storageInfo = null; }
}

const tzLabel = (v) => (TZ.find(([k]) => k === v) || TZ[1])[1];

// Норма и отвлечения — по шестидневке (как на листке в депо) или по пятидневке (2.24.9)
const WEEK_NAME = { 6: 'Шестидневка', 5: 'Пятидневка' };
const WEEK_HINT = {
  6: 'Норма и отвлечения — по шестидневке, как на листке нормы часов в депо: понедельник–пятница по 7 ч, суббота 5 ч, воскресенье и праздники 0, накануне праздника на 1 ч меньше.',
  5: 'Норма и отвлечения — по пятидневке, 40 часов: рабочий день 8 ч, предпраздничный 7 ч, суббота и воскресенье 0.',
};

// Производственный календарь: пояснения в отдельном окне, в Настройках — одна строка
function openCalendarInfo() {
  const y = new Date(nowLocal()).getUTCFullYear();
  const yi = yearInfo(y);
  const nextYi = yearInfo(y + 1);
  openLayer(sheet({
    title: 'Производственный календарь',
    body: `<div class="panel">
        <div class="row"><span class="ico" style="--c:var(--holiday)">${I.calendar}</span><div class="grow"><div class="t1">${y} год: ${yi.hours} ч</div><div class="t2">${yi.official ? esc(yi.source) : 'Предварительный расчёт по ТК РФ'}</div></div></div>
        <div class="row"><span class="ico">${I.calendar}</span><div class="grow"><div class="t1">${y + 1} год: ${nextYi.hours} ч</div><div class="t2">${nextYi.official ? 'Утверждён' : 'Предварительный расчёт по ТК РФ'}</div></div></div>
      </div>
      <p class="hint">${WEEK_HINT[normWeek()]} Праздничные часы — только в официальные нерабочие праздничные дни. Официальные данные: ${officialYears().join(', ')}. Календарь обновляется вместе с приложением и не затрагивает ваши записи.</p>`,
  }));
}

// Где хранятся данные: в Настройках — одна короткая плашка, подробности — в окне (2.19.3)
function openStorageInfo() {
  const row = (ic, c, t1, t2) => `<div class="row"><span class="ico" style="--c:${c}">${ic}</span><div class="grow"><div class="t1">${t1}</div><div class="t2">${t2}</div></div></div>`;
  openLayer(sheet({
    title: 'Где хранятся данные',
    body: `<div class="panel" id="storage-info">
        ${row(I.phone, 'var(--ok)', 'В этом телефоне', 'Поездки, заработок, отвлечения, профиль, заметки и документы. По сети не передаются.')}
        ${legalReady() ? row(I.user, 'var(--night)', 'На сервере в России — только с аккаунтом', 'Почта, даты входа и число дней в CABINA. Ваши приглашения и идеи — если отправляли. Если вы включили «Коллеги» — имя, коллеги и текущий статус.') : ''}
        ${storageInfo ? row(I.shield, storageInfo.persisted ? 'var(--ok)' : 'var(--warn)', `Занято ${fmtSize(storageInfo.usage)}`, storageInfo.persisted ? 'Защищено от автоочистки браузера' : 'Если в телефоне мало места, браузер может очистить данные — сохраняйте копию') : ''}
        ${row(I.alert, 'var(--warn)', 'Без копии записи не вернуть', 'Если удалить приложение, очистить данные браузера или потерять телефон.')}
        ${row(I.download, 'var(--accent)', 'Резервная копия', 'Файл .json со всеми записями. Сохраните его в «Файлы», облако или отправьте себе — с ним данные можно вернуть на новый телефон. Чужим не пересылайте.')}
      </div>`,
    foot: '<button class="btn btn-primary" data-close>Понятно</button>',
  }));
}

function openTzPicker() {
  const el = openLayer(sheet({
    title: 'Часовой пояс',
    body: `<p class="hint">Для отметки «сейчас», поездки «в пути» и статуса отдыха.</p>
      <div class="choice-list" id="tz-list">${TZ.map(([v, l]) => `<button type="button" class="choice" data-tz="${v}" aria-pressed="${S.settings.tz === v}">${l}</button>`).join('')}</div>`,
  }));
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-tz]');
    if (!b) return;
    closeLayer(el);
    if (b.dataset.tz !== S.settings.tz) { await saveSettings({ tz: b.dataset.tz }); toast('Часовой пояс сохранён'); }
  });
}

// Настройки (2.21, просьба Никиты): разделы спрятаны по строкам — нажал и попал внутрь. Аккаунт — сверху, как был.
// Каждый раздел — свой экран (V.pages: 'set-look' и т.д.), кнопки внутри те же, что и раньше.
const SET_SECTIONS = [
  ['set-look', 'Оформление', I.sun, 'var(--warn)'],
  ['set-privacy', 'Защита', I.lock, 'var(--accent)'],
  ['set-data', 'Данные и резервная копия', I.download, 'var(--ok)'],
  ['set-time', 'Календарь и часовой пояс', I.calendar, 'var(--holiday)'],
  ['set-install', 'Установка на экран', I.phone, 'var(--night)'],
  ['set-about', 'О приложении', I.info, 'var(--muted)'],
];
const inFrame = () => { try { return window.top !== window; } catch { return true; } };
const lastBackupText = () => (S.backup.lastAt ? `Последняя копия: ${new Date(S.backup.lastAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Копия ещё не сохранялась');
function setSub(id) {
  const s = S.settings;
  if (id === 'set-look') return `${s.theme === 'light' ? 'Светлая' : 'Тёмная'} тема${textSize() !== 'm' ? ` · ${TEXT_SIZES.find((x) => x.id === textSize()).name.toLowerCase()} текст` : ''} · ${PULL_STYLES.find((x) => x.id === pullStyle(s.pullAnim)).name.toLowerCase()}`;
  if (id === 'set-privacy') return `Код для входа ${lockOn() ? 'включён' : 'выключен'}${flipOn() ? ' · суммы скрываются переворотом' : ''}`;
  if (id === 'set-data') return isMemoryMode() ? 'Записи не сохраняются — откройте в обычном окне' : lastBackupText();
  if (id === 'set-time') return `${tzLabel(s.tz)} · ${WEEK_NAME[normWeek()].toLowerCase()}`;
  if (id === 'set-install') return inFrame() ? 'Доступно по прямому адресу' : isStandalone() ? 'CABINA установлена' : 'Иконка на главном экране, работа без интернета';
  return `Помощь, что нового, подсказки, политика · ${VERSION}`;
}
function renderSettings() {
  const warnData = !isMemoryMode() && !S.backup.lastAt && S.trips.length > 0;
  return `${pageHead('Настройки', { back: true })}
    ${accountRowHtml()}
    <div class="panel" id="set-work"><button class="row" data-act="go" data-page="work" id="set-work-row"><span class="ico" style="--c:var(--accent)">${I.menu}</span><div class="grow"><div class="t1">Настройки работы</div><div class="t2">Участки, ставки, дома отдыха, выходной</div></div>${small(I.right, 18)}</button></div>
    <div class="panel set-list" id="set-list">${SET_SECTIONS.map(([id, t, ic, c]) => `<button class="row" data-act="go" data-page="${id}" id="${id}-row"><span class="ico" style="--c:${id === 'set-data' && (warnData || isMemoryMode()) ? 'var(--warn)' : c}">${ic}</span><div class="grow"><div class="t1">${t}</div><div class="t2">${esc(setSub(id))}</div></div>${small(I.right, 18)}</button>`).join('')}</div>`;
}
function renderSetLook() {
  const s = S.settings;
  const themeBtn = (v, label, ic) => `<button data-act="theme" data-v="${v}" aria-pressed="${s.theme === v}">${small(ic, 16)} ${label}</button>`;
  return `${pageHead('Оформление', { back: true })}
    <div class="group"><div class="group-title">Тема</div>
      <div class="seg" id="theme-seg">${themeBtn('dark', 'Тёмная', I.moon)}${themeBtn('light', 'Светлая', I.sun)}</div></div>
    <div class="group"><div class="group-title">Размер текста</div>
      <div class="seg" id="text-seg">${TEXT_SIZES.map((x) => `<button data-act="text-size" data-v="${x.id}" aria-pressed="${textSize() === x.id}">${x.name}</button>`).join('')}</div>
      <div class="hint">Крупнее — легче читать. Цифры на главном и так крупные — они не меняются.</div></div>
    <div class="group"><div class="group-title">Обновление</div>
      <div class="panel"><button class="row" data-act="pull-style" id="pull-row"><span class="ico" style="--c:var(--night)">${I.refresh}</span><div class="grow"><div class="t1">Анимация обновления</div><div class="t2">${esc(PULL_STYLES.find((x) => x.id === pullStyle(s.pullAnim)).name)} · потяните экран вниз, чтобы обновить</div></div>${small(I.right, 18)}</button></div></div>`;
}
function renderSetPrivacy() {
  return `${pageHead('Защита', { back: true })}
    <div class="panel">
      <div class="row"><span class="ico" style="--c:var(--ok)">${I.eyeOff}</span><div class="grow"><div class="t1">Скрывать суммы переворотом</div><div class="t2">Экраном вниз — суммы скрыты, ещё раз — видны</div></div>
        <button class="switch" role="switch" id="flip-sw" aria-checked="${flipOn()}" aria-label="Скрывать суммы переворотом телефона" data-act="flip-toggle"></button></div>
      <button class="row" data-act="lock-settings" id="lock-row"><span class="ico" style="--c:var(--accent)">${I.lock}</span><div class="grow"><div class="t1">Код для входа</div><div class="t2">${lockOn() ? 'Включён' : 'Выключен'}</div></div>${small(I.right, 18)}</button>
    </div>
    <div class="hint">Суммы можно скрыть и значком-глазом на главном экране.</div>`;
}
function renderSetData() {
  const age = backupAge();
  const every = bkEvery();
  const noCopy = !isMemoryMode() && !S.backup.lastAt;
  return `${pageHead('Данные и копия', { back: true })}
    ${isMemoryMode() ? `<div class="notice">${I.alert}<div><b>Записи не сохраняются.</b> Хранилище браузера недоступно — данные пропадут после закрытия. Откройте CABINA в обычном (не приватном) окне.</div></div>`
      : noCopy ? '' : `<button class="notice notice-btn" data-act="storage-info" id="storage-note">${I.alert}<div class="grow"><b>Записи — только в этом телефоне.</b> Без копии их не вернуть.</div>${small(I.right, 18)}</button>`}
    <div class="panel bk-card${age.warn ? ' warn' : ''}" id="bk-card">
      <div class="bk-head"><span class="ico" style="--c:${age.warn ? 'var(--warn)' : 'var(--ok)'}">${age.warn ? I.alert : I.check}</span><div class="grow"><div class="t1">${age.t1}</div>${noCopy
        // 2.53.6: копии нет — одно предупреждение в карточке, а не две плашки подряд; подробности — по нажатию
        ? `<button class="bk-why" data-act="storage-info" id="storage-note">Записи — только в этом телефоне. Без копии их не вернуть ›</button>`
        : `<div class="t2">${age.t2}</div>`}</div></div>
      <button class="btn btn-primary" data-act="export" id="bk-send">${IS_MOBILE ? `${small(I.share, 20)} Отправить копию себе` : `${small(I.download, 20)} Сохранить копию`}</button>
      <div class="hint">${IS_MOBILE ? 'Выберите свою почту, облако или «Файлы».' : 'Файл скачается — сохраните его в надёжном месте.'} Чужим не пересылайте.</div>
    </div>
    <div class="group-title">Напоминать о копии</div>
    <div class="seg" id="bk-every">${BK_EVERY.map(([d, n]) => `<button data-act="bk-every" data-v="${d}" aria-pressed="${every === d}">${n}</button>`).join('')}</div>
    <p class="hint">${every ? `Плашка на главной, если копии не было ${every === 7 ? 'неделю' : every === 14 ? 'две недели' : 'месяц'}.` : 'Без напоминаний — не забывайте сохранять копию сами.'}</p>
    <div class="panel">
      <div class="row"><span class="ico" style="--c:var(--warn)">${I.folder}</span><div class="grow"><div class="t1">Документы в копии</div><div class="t2">Файл копии будет больше</div></div>
        <button class="switch" role="switch" id="bk-docs" aria-checked="${V.bkDocs !== false}" aria-label="Сохранять рабочие документы в копию" data-act="bk-docs"></button></div>
      <label class="row" style="cursor:pointer"><span class="ico" style="--c:var(--night)">${I.upload}</span><div class="grow"><div class="t1">Восстановить из копии</div><div class="t2">Текущие данные заменятся</div></div>${small(I.right, 18)}<input type="file" id="bk-import" accept=".json,application/json" hidden></label>
    </div>
    <div class="group-title">Таблица</div>
    <div class="panel" id="table-panel">
      <button class="row" data-act="table-export" id="table-export"><span class="ico" style="--c:var(--ok)">${I.download}</span><div class="grow"><div class="t1">Выгрузить в Excel</div><div class="t2">Поездки и часы таблицей</div></div>${small(I.right, 18)}</button>
      <label class="row" style="cursor:pointer" id="table-import-row"><span class="ico" style="--c:var(--warn)">${I.upload}</span><div class="grow"><div class="t1">Загрузить из таблицы</div><div class="t2">Файл CSV — например, из Excel</div></div>${small(I.right, 18)}<input type="file" id="tbl-import" accept=".csv,text/csv,.txt,text/plain" hidden></label>
    </div>
    <div class="group-title">Перенос поездок</div>
    <div class="panel" id="move-panel">
      <label class="row" style="cursor:pointer" id="bn-import-row"><span class="ico" style="--c:var(--accent)">${I.upload}</span><div class="grow"><div class="t1">Перенести поездки из «Блокнота машиниста»</div><div class="t2">Сохраните в Блокноте выгрузку (файл .sqlite) и выберите её здесь. Файл читается только в телефоне</div></div>${small(I.right, 18)}<input type="file" id="bn-import" hidden></label>
    </div>`;
}
function renderSetTime() {
  const s = S.settings;
  const y = new Date(nowLocal()).getUTCFullYear();
  const yi = yearInfo(y);
  return `${pageHead('Календарь и часовой пояс', { back: true })}
    <div class="group"><div class="group-title">Производственный календарь</div>
      <div class="panel"><button class="row" data-act="cal-info"><span class="ico" style="--c:var(--holiday)">${I.calendar}</span><div class="grow"><div class="t1">РФ, 40-часовая неделя · ${WEEK_NAME[normWeek()].toLowerCase()}</div><div class="t2">${y} год — ${yi.hours} ч</div></div>${small(I.right, 18)}</button></div>
      <div class="group-title">Норма часов и отвлечения</div>
      <div class="seg" id="week-seg">${[6, 5].map((w) => `<button data-act="norm-week" data-v="${w}" aria-pressed="${normWeek() === w}">${WEEK_NAME[w]}</button>`).join('')}</div>
      <p class="hint" id="week-hint">${WEEK_HINT[normWeek()]}${normWeek() === 6 ? '' : ' Выберите «Шестидневка», если в вашем депо так на листке нормы часов.'}</p></div>
    <div class="group"><div class="group-title">Часовой пояс</div>
      <div class="panel"><button class="row" data-act="tz-pick" id="tz-row"><span class="ico" style="--c:var(--night)">${I.globe}</span><div class="grow"><div class="t1">${esc(tzLabel(s.tz))}</div><div class="t2">Для отметки «сейчас», поездки «в пути» и статуса отдыха</div></div>${small(I.right, 18)}</button></div></div>`;
}
function renderSetInstall() {
  return `${pageHead('Установка на экран', { back: true })}
    <div class="panel">
      ${inFrame() ? `<div class="row"><span class="ico" style="--c:var(--accent)">${I.phone}</span><div class="grow"><div class="t1">Установка на экран</div><div class="t2">Иконка CABINA на главном экране и работа без интернета доступны, когда приложение открыто по своему прямому адресу.</div></div></div>`
        : isStandalone() ? `<div class="row"><span class="ico" style="--c:var(--ok)">${I.check}</span><div class="grow"><div class="t1">CABINA установлена</div><div class="t2">Работает как отдельное приложение, в том числе без интернета</div></div></div>`
        : deferredInstall ? `<button class="row" data-act="install"><span class="ico" style="--c:var(--accent)">${I.phone}</span><div class="grow"><div class="t1">Установить CABINA</div><div class="t2">Добавить иконку на главный экран</div></div>${small(I.right, 18)}</button>`
        : mobileInstall() ? `<button class="row" data-act="install-guide"><span class="ico">${I.phone}</span><div class="grow">Как добавить CABINA на главный экран</div>${small(I.right,18)}</button>`
        : `<div class="row"><span class="ico" style="--c:var(--accent)">${I.phone}</span><div class="grow"><div class="t1">Откройте меню браузера и выберите установку приложения, если она доступна.</div><div class="t2">После установки приложение запускается с иконки и работает без интернета</div></div></div>`}
    </div>`;
}
function renderSetAbout() {
  return `${pageHead('О приложении', { back: true })}
    <div class="panel">
      <button class="row" data-act="go" data-page="help" id="settings-help"><span class="ico" style="--c:var(--accent)">${I.help}</span><div class="grow"><div class="t1">Помощь и поддержка</div><div class="t2">Спросите своими словами</div></div>${small(I.right, 18)}</button>
      ${legalReady() ? ideasRowHtml('settings-ideas') : ''}
      <button class="row" data-act="whats-new"><span class="ico" style="--c:var(--ok)">${I.check}</span><div class="grow"><div class="t1">Что нового</div><div class="t2">Изменения по версиям</div></div>${small(I.right, 18)}</button>
      <div class="row"><span class="ico" style="--c:var(--accent)">${I.info}</span><div class="grow"><div class="t1">Подсказки</div><div class="t2">Короткие объяснения при первом открытии</div></div>
        <button class="switch" role="switch" id="tours-sw" aria-checked="${!toursOff()}" aria-label="Показывать подсказки" data-act="tours-toggle"></button></div>
      ${toursOff() ? '' : `<button class="row" data-act="tours-reset"><span class="ico" style="--c:var(--accent)">${I.refresh}</span><div class="grow"><div class="t1">Показать подсказки заново</div></div>${small(I.right, 18)}</button>`}
      ${legalReady() ? `<button class="row" data-act="policy"><span class="ico" style="--c:var(--night)">${I.book}</span><div class="grow"><div class="t1">Политика обработки персональных данных</div><div class="t2">Что хранится, где и сколько</div></div>${small(I.right, 18)}</button>` : ''}
      <button class="row" data-act="about"><span class="ico">${I.info}</span><div class="grow"><div class="t1">CABINA ${VERSION}</div><div class="t2">Личный учёт поездок. Не является официальной системой ОАО «РЖД».</div></div>${small(I.right, 18)}</button>
    </div>`;
}

// ---------------------------------------------------------------- рендер и навигация
// Гость (2.26): награды, рекорды и персонаж — с аккаунтом; вместо экрана — что там будет и «Зарегистрироваться»
const locked = (kind, fn) => () => (isGuest() ? guestLockHtml(kind) : fn());
const PAGES = { search: () => renderSearch(V.tripQ), work: renderWork, routes: renderRoutes, tariffs: renderTariffs, houses: renderHouses, stats: renderStats, settings: renderSettings, 'set-look': renderSetLook, 'set-privacy': renderSetPrivacy, 'set-data': renderSetData, 'set-time': renderSetTime, 'set-install': renderSetInstall, 'set-about': renderSetAbout, 'profile-edit': renderProfileEdit, avatar: locked('avatar', renderAvatarEdit), career: renderCareer, awards: locked('awards', renderAwards), records: locked('records', renderRecords), team: renderTeam, account: () => renderAccount(colleaguesAccountHtml() + familyRowHtml()), family: renderFamily, privacy: renderPrivacy, colleagues: renderColleagues, help: () => renderHelp(V.helpQ, V.helpOpen, helpCtx(), V.helpAsk === V.helpQ), support: renderSupport, news: renderNews, invites: renderInvites, ideas: renderIdeas, notices: renderNotices, groups: renderGroups, group: renderGroup, 'learn-road': renderLearnRoad, 'learn-modules': renderLearnModules, 'learn-me': renderLearnMe, growth: renderGrowth, ai: renderAi, payslip: renderPayslip };
// «Помощь»: вопросы об аккаунте — только когда раздел аккаунта есть; кнопки на экраны аккаунта — после входа
const helpCtx = () => ({ account: legalReady(), signed: !!session(), top: supportRowHtml() });
// Уведомления (2.28): ответы на мои идеи и (у администратора) новые идеи подгружаем не чаще раза в 2 минуты, на «Профиле» — раз в 30 секунд;
// просьбы коллег приходят вместе с «Коллегами» (раз в минуту). Красная точка — на колокольчике и на кнопке «Профиль».
let lastPoke = 0;
function pokeNotices(now) {
  loadNews(); // новости (2.55) — и без аккаунта; сама не спрашивает сервер чаще раза в 2 минуты
  if (!session() || !legalReady() || isGuest()) return;
  if (!now && Date.now() - lastPoke < 120e3) return;
  lastPoke = Date.now();
  loadIdeas();
  loadSupport();
  if (adminOk()) { checkAdminIdeas(); checkAdminSupport(); }
}
// На вкладке «Профиль» — лицо персонажа вместо значка (рисуется заново, только если персонаж изменился)
let tabFace = { key: null, icon: null };
function renderTabbar() {
  document.querySelectorAll('.tab').forEach((t) => t.setAttribute('aria-current', t.dataset.tab === V.tab ? 'page' : 'false'));
  // в конструкторе персонажа нижнее меню прячется: больше места и ничего не теряется случайным нажатием
  document.body.classList.toggle('av-editing', page() === 'avatar' && !isGuest());
  const tab = document.querySelector('.tab[data-tab=profile]');
  // точка на «Обучении»: вечером серия ещё не продлена (2.29.0)
  document.querySelector('.tab[data-tab=learn]')?.classList.toggle('has-dot', !!streakNudgeNow());
  if (!tab) return;
  tab.classList.toggle('has-dot', noticeCount() > 0 || newsUnseen().length > 0); // красная точка: непрочитанные уведомления (2.28) или новости (2.55)
  const old = tab.querySelector('svg');
  if (tabFace.icon == null) tabFace.icon = old?.outerHTML || '';
  const rights = avatarRights();
  const key = hasAvatar() && !isGuest() ? JSON.stringify([S.profile.avatar, rights]) : '';
  if (key === tabFace.key) return;
  tabFace.key = key;
  const html = key ? avatarSvg(normalizeAvatar(S.profile.avatar, rights), { size: 26, crop: 'face', bg: false, cls: 'tab-face' }) : tabFace.icon;
  if (old) old.outerHTML = html; else tab.insertAdjacentHTML('afterbegin', html);
}
// still — перерисовка того же экрана (сохранение, обновление раз в минуту): без анимации появления,
// иначе экран «дёргается»
function render({ still = false } = {}) {
  const p = page();
  if (p !== 'payslip') clearPayslip();
  if (V.sel && (p || V.tab !== 'home')) V.sel = null;
  document.body.classList.toggle('selecting', !!V.sel);
  app.classList.toggle('still', still);
  if (p) app.innerHTML = `<div class="screen" data-page="${p}">${PAGES[p]()}</div>`;
  else if (V.tab === 'home') renderHome();
  else if (V.tab === 'extra') { app.innerHTML = `<div class="screen">${renderExtra()}</div>`; if (V.extra === 'docs') hydrateThumbs(app); if (V.extra === 'vu45') bindVu45(); }
  else if (V.tab === 'learn') app.innerHTML = `<div class="screen lr-hub">${renderLearn()}</div>`; // «Обучение» — своя вкладка (2.23.0)
  else app.innerHTML = `<div class="screen">${renderProfile({ tiles: [colTileHtml(), newsTileHtml(), groupsTileHtml(), awardsTileHtml()], rest: familyProfileRowHtml() }, bellHtml())}</div>`;
  pokeNotices(!p && V.tab === 'profile');
  learnAfter(p, V.tab, still);
  renderTabbar();
  scheduleTours();
  checkAccountAward();
  // первый запуск (2.49): вернулись на главную после «Создать аккаунт» / «Войти» — один раз «Быстрый старт»
  if (!p && V.tab === 'home' && S.onboarded && quickStartDue()) setTimeout(() => { if (!layerCount() && !page() && V.tab === 'home' && quickStartDue()) openQuickStart(wctx); }, 500);
}
// «Свой человек»: как только в телефоне появился вход в аккаунт — награда (один раз; поздравление — когда нет окон)
let accountAwardBusy = false;
function checkAccountAward() {
  if (accountAwardBusy || S.profile?.accountAward || !session() || layerCount()) return;
  accountAwardBusy = true;
  const before = awardSnapshot();
  grantAccountAward(dateKeyOf(nowLocal()))
    .then((ok) => { const news = ok && awardNews(before); if (news) setTimeout(() => celebrate(news), 700); })
    .catch(() => {}).finally(() => { accountAwardBusy = false; });
}
// перерисовать без «прыжка» экрана (после изменения на том же экране)
// Перерисовка после сохранения: поле, в котором человек сейчас печатает, остаётся в фокусе и с его текстом
function rerender() {
  const y = window.scrollY;
  const a = document.activeElement;
  const keep = a && a.id && app.contains(a) && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(file|checkbox|radio)$/.test(a.type)));
  const val = keep ? a.value : null;
  let sel = null;
  if (keep) try { sel = [a.selectionStart, a.selectionEnd]; } catch {}
  render({ still: true });
  if (keep) {
    const n = document.getElementById(a.id);
    if (n && n !== a) {
      if (n.value !== val) n.value = val;
      n.focus({ preventScroll: true });
      if (sel && sel[0] != null) try { n.setSelectionRange(sel[0], sel[1]); } catch {}
    }
  }
  window.scrollTo(0, y);
}

function go(name) {
  if (name === 'stats') statsAt(V.y, V.m);
  if (name === 'search') { V.tripQ = ''; setTimeout(() => app.querySelector('#trip-q')?.focus(), 50); }
  if (name === 'settings') refreshStorage().then(() => page() === 'settings' && rerender());
  if (name === 'account') accountEnter().then(() => page() === 'account' && rerender());
  if (name === 'colleagues') setTimeout(() => app.querySelector('#col-name:placeholder-shown')?.focus(), 50);
  if (name === 'team') teamReset();
  if (name === 'groups') groupsReset();
  if (name === 'groups' || name === 'group') loadColleagues({ force: true });
  if (name === 'help') { V.helpQ = ''; V.helpAsk = null; V.helpOpen = new Set(); loadSupport(); }
  if (name === 'support') supportEnter();
  if (name === 'news') { newsReset(); newsEnter(); }
  if (name === 'invites') loadInvites({ force: true });
  if (name === 'ideas') loadIdeas({ force: true });
  if (name === 'ai') aiEnter();
  if (name === 'notices') { loadColleagues({ force: true }); if (adminOk()) { checkAdminIdeas({ force: true }); checkAdminSupport({ force: true }); } noticesEnter(); }
  V.pages.push(name);
  // наверх — до отрисовки (2.24.5): новый экран может сам прокрутиться к нужному месту (дорога курса — к своему уроку),
  // и тогда первый кадр сразу правильный, без мелькания верха экрана
  window.scrollTo(0, 0);
  render();
}
function back() { V.pages.pop(); window.scrollTo(0, 0); render(); }
// «Открыть» из «Помощи»: прокрутить к нужной строке и ненадолго подсветить её
function showSpot(sel) {
  setTimeout(() => {
    const t = app.querySelector(sel);
    const el = t?.closest('.row, .panel') || t;
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('spot-flash');
    setTimeout(() => el.classList.remove('spot-flash'), 2200);
  }, 350);
}
// какие ответы человек открыл — чтобы после перерисовки они остались открытыми (toggle не всплывает — ловим при погружении)
app.addEventListener('toggle', (e) => {
  const d = e.target;
  // 2.53.6: тема «Помощи» — тоже помним; свернул тему — её ответы тоже свёрнуты
  if (d.matches?.('details.faq-topic')) {
    if (d.open) V.helpOpen.add(`g:${d.dataset.topic}`);
    else { V.helpOpen.delete(`g:${d.dataset.topic}`); d.querySelectorAll('details.faq').forEach((x) => V.helpOpen.delete(x.dataset.id)); }
    return;
  }
  if (!d.matches?.('details.faq')) return;
  if (d.dataset.auto) { delete d.dataset.auto; return; } // открыт поиском при отрисовке, а не человеком
  if (d.open) V.helpOpen.add(d.dataset.id); else V.helpOpen.delete(d.dataset.id);
}, true);

// Подсказки первого запуска для экранов (не поверх открытых окон)
let tourTimer = null;
setTourScreen(() => `${page() || `${V.tab}:${V.extra || ''}`}|${layerCount()}`);
function scheduleTours() {
  noteTourScreen();
  clearTimeout(tourTimer);
  tourTimer = setTimeout(() => {
    if (layerCount() || tourActive() || !S.onboarded) return;
    const p = page();
    if (p === 'work') workTour({ routes: S.routes.length > 0, rate: hasRate(myPay()) });
    else if (p === 'tariffs') { tariffsTour(); payModeTour(); }
    else if (p === 'houses') housesTour();
    else if (p === 'stats') { if (app.querySelector('.cal-grid')) calDayTour(); }
    else if (p === 'settings') settingsTour();
    else if (p === 'career') careerTour();
    else if (p) return;
    else if (V.tab === 'home') {
      homeTour();
      // отправить напарнику (2.49.1, Никита: «обязательно, и напоминать раз в месяц») — как только есть законченная поездка
      if (app.querySelector('.swipe > .trip:not(.is-live)')) shareTour();
      if (app.querySelector('.swipe')) swipeTour();
      if (app.querySelector('.hero-pay .eye-btn') && flipOn()) moneyTour();
    } else if (V.tab === 'extra') { if (V.extra === 'fix') fixTour(); }
    else if (V.tab === 'profile') { if (app.querySelector('#col-entry')) colleaguesTour(); }
  }, 500);
}
export { scheduleTours };
// Изменения данных: поле поиска не перерисовываем, чтобы не сбивать набор текста
onChange(() => rerender());
initInvites({ rerender });
initIdeas({ rerender });
initAi({ rerender });
initNotices({ rerender, isAdmin: adminOk });
// вопрос ушёл в поддержку — поле «Помощи» очищаем: вернувшись, человек видит «Мои обращения», а не тот же вопрос
initSupport({ rerender, go, version: VERSION, sent: () => { V.helpQ = ''; V.helpAsk = null; } });
initLearn({ rerender, go });
initNews({ rerender, go, leave });
initColleagues({ rerender, go, back, active: () => (V.tab === 'profile' && !V.pages.length) || ['team', 'colleagues', 'privacy', 'account', 'groups', 'group'].includes(page()) });

function openTariffsPage() { go('work'); V.pages.push('tariffs'); render(); }
setTariffsOpener((id = 'pay-sick') => { openTariffSection(id); openTariffsPage(); setTimeout(() => (document.getElementById(id) || document.getElementById('pay-avg'))?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300); });
function navTo(startStr) {
  const ms = parseLocal(startStr);
  if (!Number.isFinite(ms)) return;
  const d = new Date(ms);
  V.y = d.getUTCFullYear(); V.m = d.getUTCMonth() + 1;
  if (V.tab !== 'home' || V.pages.length) { V.tab = 'home'; V.pages = []; }
  render();
}
setNavigator(navTo);
// поездки от напарника добавлены — показать их месяц; из окна награды — экран «Награды»
document.addEventListener('cabina:imported', (e) => navTo(e.detail));
// Только что создали аккаунт (2.26): один вопрос — показывать ли себя коллегам (colleagues.js)
document.addEventListener('cabina:signed-up', () => setTimeout(async () => { await loadColleagues({ force: true }); openShowMe(); }, 600));
document.addEventListener('cabina:go', (e) => {
  if (e.detail === 'awards') go('awards');
  // «Зарегистрироваться» из окна награды (2.26): сразу форма создания аккаунта
  if (e.detail === 'signup' && !session()) { startAccount('signup'); go('account'); }
});

function shiftMonth(delta) {
  let m = V.m + delta;
  let y = V.y;
  if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
  V.m = m; V.y = y;
  render();
}
function goToday() { const d = new Date(nowLocal()); V.y = d.getUTCFullYear(); V.m = d.getUTCMonth() + 1; }

document.querySelector('.tabbar').addEventListener('click', (e) => {
  const b = e.target.closest('.tab');
  if (!b) return;
  if (V.tab === b.dataset.tab && !V.pages.length) {
    if (b.dataset.tab === 'extra') { V.extra = null; docState.folder = null; }
    if (b.dataset.tab === 'home') goToday();
  }
  // «Обучение» помнит, где человек был: ушёл с дороги курса на другую вкладку — вернётся на дорогу, к своему уроку (2.24.0)
  const resume = V.tab !== 'learn' && b.dataset.tab === 'learn';
  V.tab = b.dataset.tab;
  V.pages = resume ? learnResume() : [];
  window.scrollTo(0, 0); // до отрисовки — см. go()
  render();
});

// ---------------------------------------------------------------- действия
const swipe = attachSwipe(app);
attachReorder(app, '#extra-list', '.row', async (keys) => { await saveSettings({ extraOrder: [...keys, ...extraOrder().filter((k) => !keys.includes(k))].filter((k) => EXTRA_KEYS.includes(k) && (k !== 'news' || keys.includes(k))), extraPlusTop: true }); toast('Порядок сохранён'); });
attachLongPress(app, '.swipe > .trip.swipe-row', (row) => { if (!V.sel && V.tab === 'home' && !V.pages.length) startSel(row.dataset.id); });
// Уход на страницу магазина (2.42.4, 2.43.1): «Назад» оттуда перезагружает приложение, поэтому запоминаем, где были —
// вкладку, экраны и (из редактора персонажа) примерку. sessionStorage — только эта вкладка, 30 минут, никуда не уходит.
const BACK_KEY = 'cabina-back';
const BACK_MIN = 30;
function leave(href, extra = {}) {
  // Страница CABINA Плюс работает только с интернетом: без сети не уходим со страницы (иначе в приложении на телефоне — белый экран без «Назад»)
  if (navigator.onLine === false) { toast('CABINA Плюс открывается только с интернетом. Проверьте подключение к интернету.', { error: true }); return; }
  const to = new URL(href, location.href);
  const pages = V.pages.filter((p) => p !== 'avatar' && PAGES[p]);
  try { sessionStorage.setItem(BACK_KEY, JSON.stringify({ t: Date.now(), url: to.pathname + to.search, tab: V.tab, pages, ...extra })); } catch {}
  location.assign(to.href);
}
function takeBack() {
  let back = null;
  try {
    const raw = sessionStorage.getItem(BACK_KEY);
    sessionStorage.removeItem(BACK_KEY);
    back = raw && JSON.parse(raw);
  } catch {}
  if (!back || typeof back !== 'object' || !(Date.now() - back.t < BACK_MIN * 60000)) return;
  if (['home', 'extra', 'learn', 'profile'].includes(back.tab)) V.tab = back.tab;
  V.pages = Array.isArray(back.pages) ? back.pages.filter((p) => typeof p === 'string' && p !== 'avatar' && PAGES[p]).slice(0, 6) : [];
  if (back.look && !isGuest()) { resumeAvatarEditor(back.look, back.group); V.pages.push('avatar'); }
}
// вернулись «Назад» из магазина без перезагрузки (страница взята из памяти браузера) — отметка больше не нужна
window.addEventListener('pageshow', (e) => { if (e.persisted) try { sessionStorage.removeItem(BACK_KEY); } catch {} });
const ctx = { rerender, go, back, leave, closeSwipes: () => swipe.closeAll(), openAbsenceForm, myDataHtml };
// первый запуск и «Быстрый старт» (welcome.js, 2.49)
const wctx = {
  tz: TZ, oldSite: OLD_SITE, rerender: () => render({ still: true }),
  account: (mode) => { startAccount(mode); V.tab = 'profile'; V.pages = []; go('account'); setTimeout(() => document.getElementById('acc-email')?.focus({ preventScroll: true }), 80); },
  tariffs: () => openTariffsPage(),
  afterRestore: () => { applyTheme(); applyMoney(); },
  done: () => setTimeout(scheduleTours, 250),
};

// 2.47: копия в одно нажатие. Предупреждение о личных данных — окном только перед первой копией, дальше оно на карточке.
async function doExport() {
  const ok = S.backup.lastAt ? true : await confirmDialog({
    title: 'Сохранить резервную копию?',
    text: 'В файле ваши личные данные: поездки, отвлечения, заработок, профиль. Не пересылайте его другим людям — храните у себя (в «Файлах», облаке или отправьте себе).',
    ok: 'Сохранить копию', cancel: 'Отмена', danger: false,
  });
  if (!ok) return;
  try {
    const r = await exportBackup({ withDocs: V.bkDocs !== false, version: VERSION });
    if (r) {
      await saveBackupInfo({ lastAt: Date.now(), snoozeUntil: 0 });
      toast(r.shared ? 'Резервная копия готова' : `Копия сохранена: ${r.name} (${fmtSize(r.size)})`, { ms: 4000 });
      rerender();
    }
  } catch { toast('Не удалось создать копию', { error: true }); }
}

app.addEventListener('click', async (e) => {
  if (statsTap(e)) return;
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, id } = b.dataset;
  if (act === 'plus-go') { leave('data/plus.html'); return; } // «Подключить ПЛЮС» и «доступно с ПЛЮС» (plus-tag.js, только администратор)
  if (await learnClick(act, b)) return;
  if (await workClick(act, b, ctx)) return;
  // «Меня можно найти» и «Статус» — с согласием и сервером, поэтому раньше обычных переключателей профиля
  if (await colleaguesClick(act, b)) return;
  if (await profileClick(act, b, ctx)) return;
  if (await avatarClick(act, b, ctx)) return;
  if (await careerClick(act, b, ctx)) return;
  if (await medClick(act, b, ctx)) return;
  if (await accountClick(act, b, ctx)) return;
  if (await groupsClick(act, b)) return;
  if (await familyClick(act, b)) return;
  if (await invitesClick(act, b)) return;
  if (await noticesClick(act, b)) return;
  if (await ideasClick(act, b)) return;
  if (await newsClick(act, b)) return;
  if (await supportClick(act, b, { q: page() === 'help' ? V.helpQ : '' })) return;
  if (nagClick(act, ctx)) return;
  if (welcomeClick(act, b, wctx)) return;
  if (statsClick(act, b, ctx)) return;
  if (growthClick(act, b, ctx)) return;
  if (await payslipAction(act, rerender, b)) return;
  if (aiClick(act, b)) return;
  if (yearClick(act, b, ctx)) return;
  const sk = streakClick(act);
  if (sk === 'tab') { V.tab = 'learn'; V.pages = learnResume(); window.scrollTo(0, 0); render(); return; }
  if (sk) return;
  switch (act) {
    case 'go': if (b.dataset.focus) openTariffSection(b.dataset.focus); go(b.dataset.page); if (b.dataset.focus) showSpot(b.dataset.focus);
      // 2.53.6: «Проверить» листок, пока сохранённых листков нет, — сразу выбор файла (экран листка остаётся под ним)
      if (b.dataset.pick && !(S.payslips || []).length) app.querySelector('.ps-upload.btn-primary #ps-files')?.click();
      break;
    case 'pr-add-name': go('profile-edit'); setTimeout(() => document.getElementById('pr-name')?.focus({ preventScroll: true }), 50); break; // «Добавьте имя» (11.12.2026, П2)
    case 'help-clear': V.helpQ = ''; rerender(); app.querySelector('#help-q')?.focus(); break;
    case 'back': back(); break;
    case 'stats': go('stats'); break;
    case 'set-rate': openTariffsPage(); break;
    case 'cal-info': openCalendarInfo(); break;
    case 'tz-pick': openTzPicker(); break;
    case 'prev': shiftMonth(-1); break;
    case 'next': shiftMonth(1); break;
    case 'today': goToday(); render(); break;
    case 'add-trip': openTripForm(); break;
    case 'remind': openRemind({ what: b.dataset.what, at: b.dataset.at ? +b.dataset.at : undefined, date: b.dataset.date || undefined }); break;
    case 'dayoff-edit': if (!openDayOffEdit(id)) openTripForm(id); break;
    case 'trip':
      if (V.sel && b.classList.contains('swipe-row')) {
        if (b.dataset.off) { toast('Отправить можно только законченную поездку'); break; }
        if (V.sel.has(id)) V.sel.delete(id); else V.sel.add(id);
        rerender();
      } else openTripForm(id);
      break;
    case 'sel-cancel': endSel(); break;
    case 'sel-all': {
      const sum = monthSummary(V.y, V.m, S.trips, S.absences);
      const all = sum.monthTrips.filter(shareable);
      const allOn = all.every((t) => V.sel.has(t.id));
      all.forEach((t) => (allOn ? V.sel.delete(t.id) : V.sel.add(t.id)));
      rerender();
      break;
    }
    case 'sel-share': {
      const list = S.trips.filter((t) => V.sel?.has(t.id));
      tourUsed('shareTrips'); // уже умеет — напоминание «А вы знали?» отложится на месяц
      openShareSheet(list, { onDone: endSel });
      break;
    }
    case 'aw-open': openAward(b.dataset.id); break;
    case 'trip-del': {
      const t = S.trips.find((x) => x.id === id);
      if (!t) break;
      const st = statsOf(t);
      const ok = await confirmDialog({ title: 'Вы действительно хотите удалить поездку?', text: `${dayMonth(st.start)}, ${hm(st.start)} — ${isLive(t) ? 'в пути' : hm(st.end)}${routeOf(t) ? ` · ${routeOf(t)}` : ''}`, ok: 'Да', cancel: 'Нет' });
      if (ok) { await deleteTrip(id); toast('Поездка удалена'); } else swipe.closeAll();
      break;
    }
    case 'absences': {
      const sum = monthSummary(V.y, V.m, S.trips, S.absences);
      const now = new Date(nowLocal());
      const cur = now.getUTCFullYear() === V.y && now.getUTCMonth() + 1 === V.m;
      if (sum.monthAbs.length) openAbsenceList(V.y, V.m);
      else openAbsenceForm(null, { defaultDate: cur ? undefined : `${V.y}-${p2(V.m)}-01` });
      break;
    }
    case 'nag-save': await doExport(); break;
    case 'nag-later': await saveBackupInfo({ snoozeUntil: Date.now() + (bkEvery() || 7) * DAY }); rerender(); break;
    case 'bk-every': await saveBackupInfo({ every: +b.dataset.v }); toast(+b.dataset.v ? 'Напоминание сохранено' : 'Напоминаний о копии не будет'); rerender(); break;
    case 'extra-notes': V.extra = 'notes'; V.notesQ = ''; render(); window.scrollTo(0, 0); break;
    case 'extra-docs': V.extra = 'docs'; render(); window.scrollTo(0, 0); break;
    case 'extra-vu45': V.extra = 'vu45'; render(); window.scrollTo(0, 0); break;
    case 'extra-fix': V.extra = 'fix'; render(); window.scrollTo(0, 0); break;
    // «Назад» со страницы магазина перезагружает приложение — вернуть человека в «Ещё» (только эта вкладка браузера, 30 мин)
    case 'extra-shop': leave('data/plus.html'); break;
    case 'extra-phones': V.extra = 'phones'; V.phonesQ = ''; V.phonesGroup = null; render(); window.scrollTo(0, 0); break;
    case 'phones-group': V.phonesGroup = b.dataset.g; V.phonesQ = ''; render(); window.scrollTo(0, 0); break;
    case 'phones-up': V.phonesGroup = null; render(); window.scrollTo(0, 0); break;
    case 'phones-forget': if (await forgetGroup(b.dataset.g)) { V.phonesGroup = null; render(); } break;
    case 'phone-add': openPhoneForm(null, { group: b.dataset.g || '' }); break;
    case 'phone-edit': openPhoneForm(id); break;
    case 'phones-clear': V.phonesQ = ''; render({ still: true }); app.querySelector('#phones-q')?.focus(); break;
    case 'fix-slope': fixSlope(b); break;
    case 'extra-back': V.extra = null; render(); break;
    case 'col-notes-open': openLocoNotesSheet(b.dataset.type || '', b.dataset.number || '', null); break;
    case 'notes-clear': V.notesQ = ''; render(); app.querySelector('#notes-q')?.focus(); break;
    case 'trip-q-clear': V.tripQ = ''; render({ still: true }); app.querySelector('#trip-q')?.focus(); break;
    case 'note-add': openNoteForm(null, { type: b.dataset.type, number: b.dataset.number }); break;
    case 'note-edit': openNoteForm(id); break;
    case 'note-del': {
      if (await confirmDialog({ title: 'Удалить заметку?', text: 'Это действие нельзя отменить.' })) { await deleteNote(id); toast('Заметка удалена'); }
      break;
    }
    case 'doc-back': {
      if (docState.folder) { const f = S.files.find((x) => x.id === docState.folder); docState.folder = f?.parentId || null; }
      else V.extra = null;
      render(); break;
    }
    case 'doc-go': docState.folder = id || null; render(); break;
    case 'doc-open': openDoc(id); break;
    case 'doc-menu': docMenu(id); break;
    case 'doc-mkdir': mkdir(); break;
    case 'theme': await saveSettings({ theme: b.dataset.v }); applyTheme(); break;
    case 'text-size': await saveSettings({ textSize: textSize(b.dataset.v) }); applyTheme(); break;
    case 'norm-week': await saveSettings({ normWeek: Number(b.dataset.v) }); break;
    case 'money-eye': await toggleMoney(); break;
    case 'lock-settings': openLockSettings(rerender); break;
    case 'flip-toggle': if (await setFlip(!flipOn())) rerender(); break;
    case 'pull-style': openPullStyles(); break;
    case 'bk-docs': V.bkDocs = V.bkDocs === false; rerender(); break;
    case 'export': await doExport(); break;
    case 'table-export': openTableExport(); break;
    case 'install': {
      if (deferredInstall) { deferredInstall.prompt(); await deferredInstall.userChoice.catch(() => {}); deferredInstall = null; rerender(); }
      break;
    }
    case 'install-guide': showFirstVisit(true); break;
    case 'about': showAbout(); break;
    case 'policy': openLayer(sheet({ title: 'Политика обработки персональных данных', body: policyHtml(), tall: true, foot: '<button class="btn btn-primary" data-close>Понятно</button>' })); break;
    case 'whats-new': showWhatsNew(); break;
    case 'tours-toggle': setToursOff(!toursOff()); toast(toursOff() ? 'Подсказки выключены' : 'Подсказки включены'); rerender(); break;
    case 'storage-info': openStorageInfo(); break;
    case 'tours-reset': await resetTours(); V.tab = 'home'; V.pages = []; goToday(); render(); window.scrollTo(0, 0); break;
    default: break;
  }
});
app.addEventListener('submit', (e) => { if (e.target.id === 'col-form') colleaguesSubmit(e); else accountSubmit(e, ctx); });

// карточка итогов — тоже кнопка (клавиатура)
app.addEventListener('keydown', (e) => {
  if (aiKey(e)) return;
  // «Помощь»: Enter («Найти» на клавиатуре телефона) — открыть лучший ответ и спрятать клавиатуру
  if (e.key === 'Enter' && e.target.id === 'help-q') {
    e.preventDefault();
    V.helpQ = e.target.value; V.helpAsk = V.helpQ;
    app.querySelector('#help-list').innerHTML = helpListHtml(V.helpQ, V.helpOpen, helpCtx(), true);
    e.target.blur();
    app.querySelector('#help-found')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    return;
  }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.hero[data-act=stats]')) { e.preventDefault(); go('stats'); }
});

app.addEventListener('input', (e) => {
  if (avatarInput(e.target)) return;
  if (colleaguesInput(e.target)) return;
  if (groupsInput(e.target)) return;
  if (newsInput(e.target)) return;
  if (fixInput(e.target)) return;
  if (ideasInput(e.target)) return;
  if (aiInput(e.target)) return;
  if (e.target.id === 'help-q') {
    V.helpQ = e.target.value; V.helpAsk = null;
    app.querySelector('#help-list').innerHTML = helpListHtml(V.helpQ, V.helpOpen, helpCtx());
    const head = e.target.parentElement;
    const x = head.querySelector('.search-x');
    if (V.helpQ && !x) head.insertAdjacentHTML('beforeend', `<button class="search-x" data-act="help-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>`);
    else if (!V.helpQ && x) x.remove();
    return;
  }
  if (e.target.id === 'trip-q') {
    V.tripQ = e.target.value;
    app.querySelector('#search-list').innerHTML = searchResultsHtml(V.tripQ);
    const head = e.target.parentElement;
    const x = head.querySelector('.search-x');
    if (V.tripQ && !x) head.insertAdjacentHTML('beforeend', `<button class="search-x" data-act="trip-q-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>`);
    else if (!V.tripQ && x) x.remove();
    return;
  }
  if (e.target.id === 'phones-q') {
    V.phonesQ = e.target.value;
    app.querySelector('#phones-list').innerHTML = phonesListHtml(V.phonesQ, null);
    const head = e.target.parentElement;
    const x = head.querySelector('.search-x');
    if (V.phonesQ && !x) head.insertAdjacentHTML('beforeend', `<button class="search-x" data-act="phones-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>`);
    else if (!V.phonesQ && x) x.remove();
    return;
  }
  if (e.target.id === 'notes-q') {
    V.notesQ = e.target.value;
    app.querySelector('#notes-list').innerHTML = notesListHtml();
    const head = e.target.parentElement;
    const x = head.querySelector('.search-x');
    if (V.notesQ && !x) head.insertAdjacentHTML('beforeend', `<button class="search-x" data-act="notes-clear" aria-label="Очистить поиск">${small(I.x, 16)}</button>`);
    else if (!V.notesQ && x) x.remove();
  }
});

app.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'ps-month') {choosePayslipMonth(t.value, rerender);return;}
  if (t.id === 'ps-files') { await loadPayslip([...t.files], rerender); return; }
  if (await workChange(e)) return;
  if (await profileChange(e)) return;
  if (avatarChange(e)) return;
  if (await careerChange(e)) return;
  if (t.id === 'doc-upload' && t.files?.length) { await uploadFiles(t.files); t.value = ''; }
  else if (t.id === 'tbl-import' && t.files?.[0]) { const f = t.files[0]; t.value = ''; await importTableFile(f); }
  else if (t.id === 'bn-import' && t.files?.[0]) { const f = t.files[0]; t.value = ''; await importBlocknotFile(f); }
  else if (t.id === 'bk-import' && t.files?.[0]) { const f = t.files[0]; t.value = ''; if (await importBackup(f)) { applyTheme(); applyMoney(); } }
});

// ---------------------------------------------------------------- приветствие
function mobileInstall() {
  return !inFrame() && !isStandalone() && (isIOS() || /Android/i.test(navigator.userAgent));
}

// Keep all steps in one sheet, including when Android returns from its install dialog.
function showFirstVisit(settingsOnly = false) {
  if (!settingsOnly && !mobileInstall()) { openWelcome(wctx); return; }
  // 2.50.1: сначала — мини-анимация «иконка CABINA появляется на телефоне» (introHtml), потом шаги со стрелками
  let step = 'install';
  let toWelcome = false;
  // «На экран „Домой“» — живая подсказка со стрелками к кнопкам браузера (2.49.1, install-guide.js)
  const modes = guideModes(navigator.userAgent, navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  let mode = 0;
  // страница не знает, что человек нажал «⋯» в Safari; если она хотя бы потеряла фокус — показываем все шаги сразу
  const reveal = () => el.querySelector('.ig')?.classList.add('all');
  const el = openLayer('', { onClose: () => {
    window.removeEventListener('appinstalled', installed);
    window.removeEventListener('blur', reveal);
    if (settingsOnly) return;
    if (toWelcome) setTimeout(() => openWelcome(wctx), 250); // дальше — «Свой машинист» (2.49)
    else { setOnboarded().catch(() => {}); scheduleTours(); }
  } });
  window.addEventListener('blur', reveal);
  function draw() {
    el.querySelector('.sheet, .ig, .igi')?.remove();
    el.classList.toggle('ig-layer', step === 'guide');
    el.classList.toggle('igi-layer', step === 'install');
    el.insertAdjacentHTML('beforeend', step === 'guide' ? guideHtml(modes[mode], modes, savedInvite()) : introHtml(settingsOnly));
  }
  function installed() {
    if (!settingsOnly) toWelcome = true;
    closeLayer(el);
  }
  window.addEventListener('appinstalled', installed);
  el.onclick = async e => {
    const button=e.target.closest('[data-first]');
    if (!button) return;
    switch(button.dataset.first) {
      case 'install': {
        const event=deferredInstall;
        if(event){
          deferredInstall=null;
          button.disabled=true;
          try {
            await event.prompt();
            const choice=await event.userChoice;
            if (!el.isConnected || step!=='install') return;
            if(choice.outcome==='accepted'){installed();return;}
          }catch{}
          if(!el.isConnected || step!=='install')return;
        }
        step='guide';break;
      }
      case 'pointer': mode = (mode + 1) % modes.length; break;
      case 'next': case 'close': toWelcome = true; closeLayer(el); return;
    }
    draw();
  };
  draw();
}

function showAbout() {
  const el = openLayer(sheet({
    title: 'О приложении',
    body: `<div class="onb">
      <div class="onb-hero"><img src="icons/icon-192.png" alt="" width="84" height="84"><h2>CABINA</h2><div class="hint">Личный учёт поездок, часов, отдыха и заработка</div></div>
      <div class="onb-item"><span class="ico" style="--c:var(--ok)">${I.shield}</span><div>${legalReady() ? '<b>Записи — только в телефоне</b><span>Поездки, заработок, отвлечения и документы хранятся только на этом устройстве. Аккаунт — по желанию.</span>' : '<b>Без регистрации</b><span>Все данные хранятся только на этом устройстве и никуда не передаются.</span>'}</div></div>
      <div class="onb-item"><span class="ico" style="--c:var(--night)">${I.globe}</span><div><b>Работает без интернета</b><span>После первого открытия CABINA доступна в дороге и вне зоны связи.</span></div></div>
      <div class="onb-item"><span class="ico" style="--c:var(--warn)">${I.download}</span><div><b>Делайте резервные копии</b><span>Удаление приложения или очистка данных браузера сотрёт записи. Копия — в «Профиль → Настройки».</span></div></div>
      <div class="onb-item"><span class="ico" style="--c:var(--accent)">${I.phone}</span><div><b>Установите на экран</b><span>${isIOS() ? 'Safari → «Поделиться» → «На экран „Домой“».' : 'Chrome → меню ⋮ → «Добавить на главный экран».'}</span></div></div>
      <div class="hint">CABINA ${VERSION}. Не является официальной системой ОАО «РЖД» и не использует корпоративные учётные записи. Расчёт заработка ориентировочный.</div>
    </div>`,
    foot: `<button class="btn btn-primary" data-act="onb-ok">Закрыть</button>`,
  }));
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.act === 'onb-ok' || b.hasAttribute('data-close')) { closeLayer(el); setTimeout(scheduleTours, 250); }
  });
  el.querySelector('.scrim').addEventListener('click', () => setTimeout(scheduleTours, 250));
}

// ---------------------------------------------------------------- обновление свайпом вниз
// Тянуть можно, когда нет окон, подсказок, экрана кода и редактора персонажа
const canPull = () => !layerCount() && !tourActive() && !document.querySelector('.lock') && !document.body.classList.contains('av-editing') && !swipe.busy();
// Свежие статусы коллег (если есть аккаунт) и проверка новой версии. false — не получилось.
// Без интернета или при очень плохой связи обновление не висит вечно (2.45.3, просьба Никиты: «вечно висит жёлтый светофор»):
// нет сети — сразу, долго нет ответа — через PULL_WAIT, светофор гаснет красным и внизу «Проверьте подключение к интернету».
const PULL_WAIT = 12000;
const NO_NET = 'Нет связи. Проверьте подключение к интернету.';
async function pullRefresh() {
  if (navigator.onLine === false) { toast(NO_NET, { error: true }); return false; }
  const jobs = [swReg ? swReg.update().catch(() => {}) : null];
  const withCol = session() && legalReady();
  if (withCol) jobs.push(loadColleagues({ force: true }));
  let timer = null;
  const late = await Promise.race([
    Promise.all(jobs).then(() => false),
    new Promise((r) => { timer = setTimeout(() => r(true), PULL_WAIT); }),
  ]);
  clearTimeout(timer);
  if (late) { toast(NO_NET, { error: true }); return false; }
  if (!layerCount()) rerender();
  const err = withCol ? colleaguesError() : '';
  if (err) toast(err === 'offline' ? 'Нет связи с сервером. Показаны последние сохранённые статусы.' : 'Не удалось обновить коллег. Попробуйте ещё раз позже.', { error: true });
  return !err;
}
// Настройки → «Анимация обновления»: пока для проверки — какая понравится, ту и оставим
function openPullStyles() {
  const cur = () => pullStyle(S.settings.pullAnim);
  const list = () => PULL_STYLES.map((x) => `<button class="row" data-act="pull-pick" data-v="${x.id}" aria-pressed="${cur() === x.id}"><div class="grow"><div class="t1">${esc(x.name)}</div><div class="t2">${esc(x.text)}</div></div></button>`).join('');
  const el = openLayer(sheet({
    title: 'Анимация обновления',
    body: `<div class="hint">Потяните любой экран вниз, когда он в самом верху: обновятся статусы коллег, а если вышла новая версия — появится окно обновления. Нажмите на вариант, чтобы посмотреть.</div>
      <div class="panel pull-pick">${list()}</div>`,
  }));
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=pull-pick]');
    if (!b) return;
    await saveSettings({ pullAnim: pullStyle(b.dataset.v) });
    el.querySelector('.pull-pick').innerHTML = list();
    pullDemo(b.dataset.v);
  });
}

// Открыли ссылку-приглашение: код убираем из адреса, запоминаем до регистрации и открываем «Создать аккаунт»
function checkInviteHash() {
  const code = inviteFromHash(location.hash);
  if (!code) return false;
  history.replaceState(history.state, '', location.pathname + location.search);
  if (!legalReady()) return true;
  if (session()) { toast('Вы уже вошли в аккаунт — приглашение нужно только для нового аккаунта', { ms: 5000 }); return true; }
  rememberInvite(code);
  if (!S.onboarded) return true; // первый запуск сам дойдёт до «Создать аккаунт» с этим кодом
  startSignup(code);
  V.tab = 'profile'; V.pages = [];
  go('account');
  return true;
}

// Открыли ссылку группы (2.22): код убираем из адреса; с аккаунтом — показываем, что за группа, и спрашиваем, вступать ли
function checkGroupHash() {
  const code = groupFromHash(location.hash);
  if (!code) return false;
  history.replaceState(history.state, '', location.pathname + location.search);
  if (!GROUPS_LIVE) return true; // группы пока выключены (ждут сервера)
  if (!legalReady()) return true;
  V.tab = 'profile'; V.pages = [];
  if (!session()) { toast('Чтобы вступить в группу, войдите в аккаунт и откройте ссылку ещё раз', { ms: 6000 }); go('account'); return true; }
  go('groups');
  joinByCode(code);
  return true;
}

// ---------------------------------------------------------------- старт
async function start() {
  goToday();
  setAccountVersion(VERSION);
  // ссылка из письма (подтверждение почты, новый пароль): данные входа сразу убираются из адресной строки
  const redirect = consumeAuthRedirect();
  try { await loadAll(); } catch (e) { console.error(e); }
  // отсчёт для напоминания о резервной копии — с первого запуска этой версии
  if (!S.backup.since) saveBackupInfo({ since: Date.now() }).catch(() => {});
  await loadTours();
  applyTheme();
  initMoney();
  initLock();
  if (lockOn()) await lockScreen();
  takeBack();
  render();
  // первый запуск — и по ссылке-приглашению коллеги: код запомнится, а аккаунт предложим на шаге «Сохраните персонажа» (2.49)
  if (!S.onboarded && !redirect && (!location.hash || inviteFromHash(location.hash))) showFirstVisit();
  if (accountRedirect(redirect)) { V.tab = 'profile'; V.pages = []; go('account'); }
  // ссылка с поездками от напарника (данные после «#» — сервер их не видел)
  checkShareHash();
  checkDepotHash();
  // ссылка-приглашение от коллеги: форма «Создать аккаунт» с кодом (код тоже после «#», сервер сайта его не видит)
  checkInviteHash();
  // ссылка группы (код после «#»)
  checkGroupHash();
  window.addEventListener('hashchange', () => { checkShareHash(); checkDepotHash(); checkInviteHash(); checkGroupHash(); });
  // аккаунт: отметка «заходил сегодня» для статистики (раз в день; без аккаунта ничего не отправляется)
  touch(VERSION).catch(() => {});
  // премиум-персонаж: права с сервера (своя отметка у каждого адреса сайта); изменились — перерисовать персонажа
  if (session()) { const was = premiumOk(), wasPlus = plusOn(); refreshPremium().then(() => { if ((premiumOk() !== was || plusOn() !== wasPlus) && !layerCount()) rerender(); }); }
  // коллеги: свежий список и статус для них (только с аккаунтом и только то, что человек включил)
  colleaguesWake();
  // приглашения: сколько засчитано — для вещей персонажа и награды «Наставник» (только с аккаунтом)
  if (session()) loadInvites();
  // обновление календаря отдельно от приложения
  fetch('data/calendar.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { mergeCalendarData(j); rerender(); } }).catch(() => {});
  // обновлять «сейчас» (поездка «в пути», статус отдыха) раз в минуту
  // раз в минуту: время «в пути», остаток отдыха и статус в профиле
  setInterval(() => { if ((V.tab === 'home' || V.tab === 'profile') && !V.pages.length && !layerCount() && !swipe.busy()) rerender(); colleaguesTick(); }, 60000);
  initPull({ can: canPull, refresh: pullRefresh, style: () => pullStyle(S.settings.pullAnim), screen: app });
  // Андроид уводит приложение в фон, пока открыт выбор файла, и возвращает раньше, чем приходит выбранный файл:
  // перерисовка в этот момент заменила бы поле выбора, и файл бы потерялся (2.45.2, Блокнот на Андроиде у товарища Никиты).
  // Поэтому после выбора файла один раз не перерисовываем.
  let picking = false;
  app.addEventListener('click', (e) => { if (e.target instanceof HTMLInputElement && e.target.type === 'file') picking = true; }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    applyTheme(); // могли поменять размер шрифта в настройках телефона
    colleaguesWake();
    if (picking) { picking = false; return; }
    if (!layerCount() && page() !== 'payslip') rerender();
  });
  registerSW();
}

// ---------------------------------------------------------------- обновление с описанием изменений
const verNum = (v) => String(v).split('.').map((x) => parseInt(x, 10) || 0);
const verGt = (a, b) => { const x = verNum(a); const y = verNum(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
async function loadChangelog() {
  try { const r = await fetch(`data/changelog.json?t=${Date.now()}`, { cache: 'no-store' }); if (r.ok) return (await r.json()).versions || []; } catch {}
  return null;
}
function changelogHtml(versions) {
  return versions.map((v) => `<section class="news-ver"><div class="news-head"><span class="news-badge">${esc(v.version)}</span></div>
    <ul class="news-list">${(v.items || []).map((it) => `<li>${esc(it)}</li>`).join('')}</ul></section>`).join('');
}
let updateWorker = null;
let swReg = null;
let updateRequested = false;
let updateShown = false;
async function showUpdate(worker, { force = false } = {}) {
  updateWorker = worker;
  const prompt = () => toast('Доступна новая версия CABINA', { action: 'Что нового', onAction: () => showUpdate(updateWorker, { force: true }) });
  // не перебивать открытую форму или подсказку — сначала тихое уведомление
  if (!force && (layerCount() || tourActive() || updateShown)) { prompt(); return; }
  updateShown = true;
  const all = await loadChangelog();
  const fresh = all ? all.filter((v) => verGt(v.version, VERSION)) : [];
  const newest = fresh[0]?.version;
  const el = openLayer(sheet({
    title: 'Новая версия CABINA',
    body: `<div class="news-intro">${newest ? `Вышла версия <b>${esc(newest)}</b>. Вот что изменилось:` : 'Вышло обновление с исправлениями и улучшениями.'}</div>
      ${fresh.length ? changelogHtml(fresh) : ''}
      <div class="hint">Ваши поездки, отвлечения, профиль и документы при обновлении сохранятся.</div>`,
    foot: `<button class="btn btn-primary" data-act="do-update">${I.download} Обновить</button>`,
  }), { onClose: () => { if (!updating) prompt(); } });
  let updating = false;
  el.querySelector('[data-act=do-update]').onclick = () => {
    updating = true;
    el.querySelector('[data-act=do-update]').innerHTML = 'Обновляем…';
    updateRequested = true;
    if (updateWorker) updateWorker.postMessage('skip');
    setTimeout(() => location.reload(), 3000); // на случай, если смена версии не пришла
  };
}
async function showWhatsNew() {
  const all = await loadChangelog();
  openLayer(sheet({
    title: 'Что нового',
    body: all && all.length ? `<div class="news-intro">У вас версия <b>${esc(VERSION)}</b>.</div>${changelogHtml(all.filter((v) => !verGt(v.version, VERSION)))}` : '<div class="hint">Список изменений будет доступен при подключении к интернету.</div>',
  }));
}

function registerSW() {
  let inFrame = false;
  try { inFrame = window.top !== window; } catch { inFrame = true; }
  if (!('serviceWorker' in navigator) || inFrame) return;
  if (!(location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    swReg = reg;
    // проверять обновление, когда приложение снова открыто
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    if (reg.waiting && navigator.serviceWorker.controller) showUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdate(w);
      });
    });
  }).catch(() => {});
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if ((hadController || updateRequested) && !reloaded) { reloaded = true; location.reload(); } });
}

window.__cabina = { S, V, render, emit };
start();
