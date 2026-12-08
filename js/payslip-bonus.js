// Оценка обычной премии по времени (011). Одна запись на месяц выдачи,
// исправленный листок заменяет её целиком. Суммы хранятся в копейках.
import { months } from './payslip-parse.js';

const PREFIX = 'payslip-bonus-';
export const isBonusRecord = (id) => typeof id === 'string' && id.startsWith(PREFIX);
// 2.53.4 (просьба Никиты 08.12.2026): разобранный листок целиком — только в этом телефоне, без файла и ФИО
// (разбор их и не читает). Как и итоги премии, в резервную копию не входит.
const SHEET = 'payslip-sheet-';
export const isSheetRecord = (id) => typeof id === 'string' && id.startsWith(SHEET);
export const sheetRecordId = (period) => { const id = bonusRecordId(period); return id ? SHEET + id.slice(PREFIX.length) : null; };
const fin = (v) => (Number.isFinite(v) ? v : null);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
export function cleanSheet(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.rows)) return null;
  const out = { rows: s.rows.slice(0, 300).filter((r) => r && typeof r === 'object').map((r) => ({
    code: str(r.code, 8), month: str(r.month, 12), name: str(r.name, 80), amount: fin(r.amount), hours: fin(r.hours), days: fin(r.days), pct: fin(r.pct),
    kind: ['earnings', 'deductions', 'natural'].includes(r.kind) ? r.kind : 'earnings' })).filter((r) => r.code && r.amount != null),
    taxes: (Array.isArray(s.taxes) ? s.taxes.slice(0, 6) : []).filter((t) => t && typeof t === 'object').map((t) => {
      const x = { kind: t.kind === 'regional' ? 'regional' : 'main', pct: fin(t.pct) };
      for (const k of ['base', 'calculated', 'withheld']) { x[k] = fin(t[k]); x[k + 'Year'] = fin(t[k + 'Year']); }
      return x; }),
    deductions: (Array.isArray(s.deductions) ? s.deductions.slice(0, 6) : []).map(fin).filter((v) => v != null),
    unread: Number.isInteger(s.unread) && s.unread >= 0 ? s.unread : 0, period: str(s.period, 20) };
  for (const k of ['rate', 'norm', 'worked', 'gross', 'deducted', 'cash', 'bank', 'inKind', 'income', 'taxable', 'pensionBase', 'insurance']) out[k] = fin(s[k]);
  return sheetRecordId(out.period) ? out : null;
}
const workCode = /^(004|013|018|023|035|052|057|072|073|076|151|152|172|C073|E073)/;
const otherCode = /^(010|011|026|027|032|033|049|082|174|248|256|260|269|274|305|349|374|461|504|556)/;
const corePay = /^(004|018|052|072)/;
const monthKey = (year, month) => year + '-' + String(month + 1).padStart(2, '0');
const kopecks = (rows) => rows.reduce((sum, r) => sum + Math.round(r.amount * 100), 0);

export function bonusRecordId(period) {
  const [name, year] = String(period || '').split(' ');
  const month = months.indexOf(name);
  return month >= 0 && /^20\d\d$/.test(year) ? PREFIX + monthKey(year, month) : null;
}

export function summarizeBonus(sheet) {
  const id = bonusRecordId(sheet.period);
  if (!id || sheet.unread) return null;
  const earnings = sheet.rows.filter(r => r.kind === 'earnings');
  if (!earnings.every(r => Number.isFinite(r.amount))) return null;
  if (Number.isFinite(sheet.gross) && kopecks(earnings) !== Math.round(sheet.gross * 100)) return null;
  const [month, year] = sheet.period.split(' ');
  const current = earnings.filter(r => r.month === month);
  // Неизвестные виды начислений могут входить в базу. Валовой доход включает
  // отпускные, премии и районные надбавки и для подстановки не подходит.
  const hasBase = current.some(r => corePay.test(r.code)) && current.every(r => workCode.test(r.code) || otherCode.test(r.code));
  const base = hasBase ? kopecks(current.filter(r => workCode.test(r.code))) : 0;
  const corrections = {}, premiums = {};
  for (const name of new Set(earnings.map(r => r.month))) {
    const m = months.indexOf(name);
    if (m < 0) continue;
    const period = monthKey(Number(year) - (m > months.indexOf(month) ? 1 : 0), m);
    const entries = earnings.filter(r => r.month === name);
    if (name !== month) {
      const change = kopecks(entries.filter(r => workCode.test(r.code)));
      if (change) corrections[period] = change;
    }
    const rows = entries.filter(r => /^011/.test(r.code));
    if (!rows.length) continue;
    const first = rows[0];
    // Несколько разных процентов или неполный набор процентов не дают общей ставки.
    const printed = Number.isFinite(first.pct) && first.pct >= 0 && first.pct <= 300 &&
      rows.every(r => r.pct === first.pct && r.code === first.code && (first.pct ? r.amount > 0 : r.amount === 0));
    premiums[period] = { amount: kopecks(rows), ...(printed ? { pct: first.pct } : {}) };
  }
  return { id, base, premiums, corrections };
}

// Среднее по месяцам работы, а не по строкам. Базу и премию можно загружать в любом порядке.
export function meanBonus(records) {
  const bases = new Map(), corrections = new Map(), premiums = new Map();
  for (const record of records) {
    if (record.base > 0) bases.set(record.id.slice(PREFIX.length), record.base);
    for (const [month, amount] of Object.entries(record.corrections)) {
      corrections.set(month, (corrections.get(month) || 0) + amount);
    }
    for (const [month, row] of Object.entries(record.premiums)) {
      const total = premiums.get(month);
      if (total) { total.amount += row.amount; total.pct = null; }
      else premiums.set(month, { ...row });
    }
  }
  const rates = [];
  for (const [month, row] of premiums) {
    const base = bases.get(month) + (corrections.get(month) || 0);
    const pct = base > 0 ? row.amount * 100 / base : row.pct;
    if (Number.isFinite(pct) && pct >= 0 && pct <= 300) rates.push(pct);
  }
  return rates.length ? Math.round(100 * rates.reduce((a, b) => a + b, 0) / rates.length) / 100 : null;
}
