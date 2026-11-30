// Строка статуса, как её видят другие: коллеги (colleagues.js) и близкие в «CABINA Семья» (family-app.js).
// Без зависимостей от данных приложения: всё, что нужно, приходит в аргументах. off — сдвиг часового пояса
// того, кто смотрит (настенное время = настоящее + off).
import { whenShort, MONTHS_GEN } from './ui.js';

export const KINDS = ['soon', 'trip', 'rest', 'wait', 'dayoff', 'between', 'abs'];
// часть суток вместо точного времени: «Скоро явка · завтра утром», «В пути · … · с утра»
export const PARTS = { night: ['ночью', 'с ночи'], morning: ['утром', 'с утра'], day: ['днём', 'с обеда'], evening: ['вечером', 'с вечера'] };
// какой отдых дома выбран после поездки (только «Между поездками»)
export const NOTES = { queue: 'на очередь с', full: 'полный отдых до', fullOff: 'полный отдых с выходным до', dayOff: 'выходной до' };
const DAY = 86400000;
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

// Текст так же, как его чистит сервер (private.clean): без служебных символов и лишних пробелов
export const cleanText = (v, max = 60) => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\s]+/g, ' ').trim().slice(0, max).trim();
const txt = (v, max = 60) => (typeof v === 'string' ? cleanText(v, max) : '');
const time = (v) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : null; };

// Статус с сервера — только известные значения
export function cleanStatus(x) {
  if (!x || typeof x !== 'object' || !KINDS.includes(x.kind)) return null;
  return {
    kind: x.kind, place: txt(x.place), dest: txt(x.dest),
    part: own(PARTS, x.part) ? x.part : '', note: own(NOTES, x.note) ? x.note : '',
    until: time(x.until_at), after: x.after_kind === 'wait' || x.after_kind === 'between' ? x.after_kind : '', at: time(x.updated_at),
  };
}

// Время с сервера — настоящее, показываем в часовом поясе смотрящего (off).
// Отдых или выходной закончился, а человек ещё не открывал CABINA — показываем то, что идёт следом («Ждёт явку»).
export function statusLine(st, nowAbs, off) {
  if (!st) return null;
  const now = nowAbs + off;
  const when = (ms) => whenShort(ms + off, now).replace(/^сегодня, /, '');
  const kind = st.until != null && st.until <= nowAbs && st.after ? st.after : st.kind;
  const line = (label, ...sub) => ({ kind, label, sub: sub.filter(Boolean).join(' · ') });
  switch (kind) {
    case 'soon': return line('Скоро явка', st.part ? soonWhen(st, now, off) : '');
    case 'trip': return line('В пути', st.place && st.dest ? `${st.place} → ${st.dest}` : st.place || st.dest, st.part ? PARTS[st.part][1] : '');
    case 'rest': return line('На отдыхе', st.place, st.until != null ? `до ${when(st.until)}` : '');
    case 'wait': return line('Ждёт явку', st.place);
    case 'dayoff': return line('На выходном', st.until != null ? `до ${when(st.until)}` : '');
    case 'abs': return line('На отвлечении');
    default: return line('Между поездками', kind === st.kind && st.note && st.until != null && st.until > nowAbs ? `${NOTES[st.note]} ${when(st.until)}` : '');
  }
}
// «сегодня утром», «завтра днём», «этой ночью», «1 ноября утром»
function soonWhen(st, now, off) {
  const word = PARTS[st.part][0];
  if (st.until == null) return word;
  const at = st.until + off;
  const d = Math.floor(at / DAY); const n = Math.floor(now / DAY); const h = new Date(now).getUTCHours();
  if (st.part === 'night' && ((d === n + 1 && h >= 18) || (d === n && h < 6))) return 'этой ночью';
  if (d === n) return `сегодня ${word}`;
  if (d === n + 1) return `завтра ${word}`;
  if (d === n - 1) return `вчера ${word}`;
  const x = new Date(at);
  return `${x.getUTCDate()} ${MONTHS_GEN[x.getUTCMonth()]} ${word}`;
}
// «обновлено в 09:10», «обновлено вчера, 21:40»
export function updatedLine(at, nowAbs, off) {
  if (at == null) return '';
  const w = whenShort(at + off, nowAbs + off);
  return /^сегодня, /.test(w) ? `обновлено в ${w.slice(9)}` : `обновлено ${w}`;
}
