// Отметки в колокольчике «Анна недавно начала новую поездку» и «Анна недавно завершила поездку»
// (2.48.0, просьба Никиты 29.11.2026; с 2.49.1 — проще, по его словам: «как-то сложно все»).
// Всё считается только в телефоне из статуса, который коллега сам мне показывает: новых данных на сервер не уходит.
// Правила (согласованы с Никитой 29.11.2026):
// - отметки — обо всех коллегах, которые показывают мне свой статус; переключателей и взаимности нет;
//   в «Настройках уведомлений» можно убрать отдельных коллег (mute);
// - без станции, времени и статуса отдыха в пункте оборота; строку нельзя нажать;
// - «начала / начал» — только если по персонажу коллеги видно, женщина это или мужчина, иначе — без рода («Анна: новая поездка»);
// - отметка живёт сутки, одна на коллегу, истории нет; при выходе из аккаунта всё стирается (forget в auth.js).
export const TN_KEY = 'cabina-trip-notices';
export const TN_TTL = 24 * 3600e3;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const AWAY = ['trip', 'rest', 'wait'];
const HOME = ['soon', 'between', 'dayoff', 'abs'];

// Где коллега по статусу: 'away' — в поездке или в пункте оборота, 'home' — дома (между поездками, выходной, отвлечение, скоро явка)
export const phaseOf = (kind) => (AWAY.includes(kind) ? 'away' : HOME.includes(kind) ? 'home' : '');

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
// Всё из localStorage — непроверенное (у 2.48.0 были ещё watch, inv и dest — их просто не берём)
export function normTn(x, sub = '') {
  const o = obj(x);
  if (!sub || o.sub !== sub) return { sub, mute: {}, ph: {}, items: [] };
  const ids = (m, ok) => Object.fromEntries(Object.entries(obj(m)).filter(([k, v]) => UUID.test(k) && ok(v)));
  return {
    sub,
    mute: ids(o.mute, (v) => v === true),
    ph: ids(o.ph, (v) => v === 'away' || v === 'home'),
    items: (Array.isArray(o.items) ? o.items : []).filter((i) => i && UUID.test(String(i.id)) && (i.k === 'go' || i.k === 'back') && Number.isFinite(i.at))
      .slice(0, 50).map((i) => ({ id: i.id, k: i.k, at: i.at, seen: i.seen === true })),
  };
}
export function readTn(sub) {
  try { return normTn(JSON.parse(localStorage.getItem(TN_KEY) || 'null'), sub); } catch { return normTn(null, sub); }
}
export function writeTn(st) {
  try { localStorage.setItem(TN_KEY, JSON.stringify(st)); } catch {}
}

// Новый снимок «Коллег» → новое состояние. colleagues: [{id, kind}] — kind из colleagueLine (с учётом вышедшего отдыха).
// Первый снимок только запоминает, где коллега: отметка — когда видно, что он поменял «дома» на «в поездке» или обратно.
export function tnStep(st, colleagues, { now = Date.now() } = {}) {
  const out = { ...st, mute: {}, ph: {}, items: st.items.filter((i) => now - i.at < TN_TTL && i.at <= now + 60e3) };
  for (const c of colleagues) {
    if (st.mute[c.id]) out.mute[c.id] = true;
    const ph = phaseOf(c.kind);
    const prev = st.ph[c.id];
    if (!ph) { if (prev) out.ph[c.id] = prev; continue; }   // статус пропал (давно не открывал CABINA) — ничего не знаем
    out.ph[c.id] = ph;
    if (!prev || prev === ph || out.mute[c.id]) continue;
    out.items = out.items.filter((i) => i.id !== c.id);    // одна отметка на коллегу — последняя
    out.items.unshift({ id: c.id, k: ph === 'away' ? 'go' : 'back', at: now, seen: false });
  }
  const here = new Set(colleagues.map((c) => c.id));
  out.items = out.items.filter((i) => here.has(i.id) && !out.mute[i.id]);
  return out;
}

// Убрать коллегу из отметок (или вернуть). Убрали — его отметка сразу пропадает.
export function tnMute(st, id, muted) {
  const mute = { ...st.mute };
  if (muted) mute[id] = true; else delete mute[id];
  return { ...st, mute, items: muted ? st.items.filter((i) => i.id !== id) : st.items };
}

// Текст отметки. sex — из персонажа коллеги ('f' / 'm'), если он его показывает; иначе без рода.
export function tnText(k, name, sex) {
  if (sex === 'f') return k === 'go' ? `${name} недавно начала новую поездку` : `${name} недавно завершила поездку`;
  if (sex === 'm') return k === 'go' ? `${name} недавно начал новую поездку` : `${name} недавно завершил поездку`;
  return k === 'go' ? `${name}: новая поездка` : `${name}: поездка завершена`;
}
