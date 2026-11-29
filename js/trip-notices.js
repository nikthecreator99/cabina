// Отметки «коллега в поездке» и «поездка закончилась» в колокольчике (2.47.x, просьба Никиты 29.11.2026).
// Всё считается только в телефоне из статуса, который коллега сам мне показывает: новых данных на сервер не уходит.
// Правила (согласованы с Никитой 29.11.2026):
// - включаю сам, для каждого коллеги отдельно («Сообщать, когда поедет» в окне коллеги), по умолчанию выключено;
// - взаимно: отметки о коллеге — только пока я сам показываю ему свой статус;
// - без времени и маршрута; станция назначения — только если коллега показывает мне «где я» (она уже есть в его статусе);
// - отметка живёт сутки, истории нет; при выходе из аккаунта всё стирается (forget в auth.js);
// - коллеге, который показывает мне статус, а я ему нет, — приглашение «Покажите свой», не связанное с поездками:
//   оно появляется по одному факту, что статус виден, а не в момент выезда (иначе само приглашение выдавало бы поездку).
//   «Не сейчас» — 30 дней, «Больше не предлагать» — навсегда. Включает человек сам в окне коллеги.
export const TN_KEY = 'cabina-trip-notices';
export const TN_TTL = 24 * 3600e3;
export const TN_LATER = 30 * 24 * 3600e3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const AWAY = ['trip', 'rest', 'wait'];
const HOME = ['soon', 'between', 'dayoff', 'abs'];

// Где коллега по статусу: 'away' — в поездке или в пункте оборота, 'home' — дома (между поездками, выходной, отвлечение, скоро явка)
export const phaseOf = (kind) => (AWAY.includes(kind) ? 'away' : HOME.includes(kind) ? 'home' : '');

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const txt = (s) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60) : '');
// Всё из localStorage — непроверенное
export function normTn(x, sub = '') {
  const o = obj(x);
  if (!sub || o.sub !== sub) return { sub, watch: {}, ph: {}, items: [], inv: {} };
  const ids = (m, ok) => Object.fromEntries(Object.entries(obj(m)).filter(([k, v]) => UUID.test(k) && ok(v)));
  return {
    sub,
    watch: ids(o.watch, (v) => v === true),
    ph: ids(o.ph, (v) => v === 'away' || v === 'home'),
    inv: ids(o.inv, (v) => v === -1 || (Number.isFinite(v) && v > 0)),
    items: (Array.isArray(o.items) ? o.items : []).filter((i) => i && UUID.test(String(i.id)) && (i.k === 'go' || i.k === 'back') && Number.isFinite(i.at))
      .slice(0, 50).map((i) => ({ id: i.id, k: i.k, at: i.at, dest: txt(i.dest), seen: i.seen === true })),
  };
}
export function readTn(sub) {
  try { return normTn(JSON.parse(localStorage.getItem(TN_KEY) || 'null'), sub); } catch { return normTn(null, sub); }
}
export function writeTn(st) {
  try { localStorage.setItem(TN_KEY, JSON.stringify(st)); } catch {}
}

// Новый снимок «Коллег» → новое состояние. colleagues: [{id, kind, dest}] — kind из colleagueLine (с учётом вышедшего отдыха),
// dest — станция назначения, только если коллега показывает мне «где я». mutual(id) — показываю ли я ему свой статус.
export function tnStep(st, colleagues, { now = Date.now(), mutual = () => false } = {}) {
  const out = { ...st, watch: {}, ph: {}, inv: { ...st.inv }, items: st.items.filter((i) => now - i.at < TN_TTL && i.at <= now + 60e3) };
  for (const c of colleagues) {
    if (st.watch[c.id]) out.watch[c.id] = true;
    const ph = phaseOf(c.kind);
    const prev = st.ph[c.id];
    if (!ph) { if (prev) out.ph[c.id] = prev; continue; }   // статус пропал (давно не открывал CABINA) — ничего не знаем
    out.ph[c.id] = ph;
    if (!prev || prev === ph || !out.watch[c.id] || !mutual(c.id)) continue;
    out.items = out.items.filter((i) => i.id !== c.id);    // одна отметка на коллегу — последняя
    out.items.unshift({ id: c.id, k: ph === 'away' ? 'go' : 'back', at: now, dest: ph === 'away' && c.kind === 'trip' ? txt(c.dest) : '', seen: false });
  }
  const here = new Set(colleagues.map((c) => c.id));
  out.items = out.items.filter((i) => here.has(i.id));
  for (const id of Object.keys(out.inv)) if (!here.has(id)) delete out.inv[id];
  return out;
}

// Кого пригласить показать свой статус: он мне показывает (статус есть), я ему — нет, и приглашение не отложено
export function tnInvites(st, colleagues, { now = Date.now(), mutual = () => false } = {}) {
  return colleagues.filter((c) => c.kind && !mutual(c.id) && !(st.inv[c.id] === -1 || st.inv[c.id] > now)).slice(0, 5);
}

// «сегодня», «вчера» по настенному времени (off — смещение часового пояса из настроек)
export function tnWhen(at, now, off) {
  const d = Math.floor((at + off) / 864e5); const n = Math.floor((now + off) / 864e5);
  return d === n ? 'сегодня' : d === n - 1 ? 'вчера' : '';
}
