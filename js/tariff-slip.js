// «Заполнить по расчётному листку» на экране «Тарифные ставки» (2.47, решение Никиты 29.11.2026 по разбору экранов).
// Листок читается в телефоне тем же читателем, что и «Расчётный листок» (payslip-reader.js, payslip-parse.js),
// сам файл не сохраняется. Из листка берём только ставку и проценты доплат за этот месяц; человек видит их
// и сам решает, что подставить. Как и на экране листка, остаются только месячные итоги для прогноза премии.
import { esc, openLayer, closeLayer, toast, MONTHS_GEN } from './ui.js';
import { S, saveSettings, rememberPayslipBonus, nowLocal } from './store.js';
import { fmtLocal } from './calc.js';
import { PAY_FIELDS, paySet, payCfg, currentRate, fmtRub } from './pay.js';
import { months } from './payslip-parse.js';

// Какие строки листка дают проценты: код строки → поле ставок. Только строки за сам месяц листка (не перерасчёты).
export const SLIP_PCT = [
  ['night', /^023/],    // доплата за работу в ночное время
  ['harm', /^057L$/],   // вредные условия
  ['heavy', /^152L$/],  // тяжёлый и длинносоставный поезд
  ['rk', /^026A$/],     // районный коэффициент на заработок
  ['sn', /^027A$/],     // северная надбавка на заработок
];
// Удержания (2.48.1, просьба Никиты): строки удержаний листка (коды 8xx и 9xx) по названию, процент — от «Всего начислено»,
// как CABINA их и считает (алименты — от начисленного за вычетом НДФЛ). Удержаний «за прошлые месяцы» листок не различает,
// поэтому человек видит сумму и процент и сам отмечает, что подставить (по умолчанию не отмечено, если процент странный)
export const SLIP_DED = [
  ['union', (r) => r.code === '902A' || /профсо/i.test(r.name), 10],
  ['pension', (r) => /пенс/i.test(r.name), 30],
  ['alimony', (r) => /алим/i.test(r.name), 70],
];
const r2 = (v) => Math.round(v * 100) / 100;

// Что нашлось в разобранном листке: { period, from: 'YYYY-MM-01' | null, items: [{k, value}] }
export function slipValues(sheet) {
  const [mon = '', year = ''] = String(sheet?.period || '').split(' ');
  const mi = months.indexOf(mon);
  const from = mi >= 0 && /^20\d\d$/.test(year) ? `${year}-${String(mi + 1).padStart(2, '0')}-01` : null;
  const rows = (sheet?.rows || []).filter((r) => r.kind === 'earnings' && (!mon || r.month === mon));
  const items = [];
  if (Number.isFinite(sheet?.rate) && sheet.rate > 0 && sheet.rate < 100000) items.push({ k: 'rate', value: r2(sheet.rate) });
  for (const [k, re] of SLIP_PCT) {
    const r = rows.find((x) => re.test(x.code) && Number.isFinite(x.pct) && x.pct > 0 && x.pct <= 300);
    if (r) items.push({ k, value: r2(r.pct) });
  }
  const gross = Number(sheet?.gross);
  const ndfl = (sheet?.taxes || []).filter((t) => t.kind === 'main').reduce((a, t) => a + (Number(t.withheld) || Number(t.calculated) || 0), 0);
  const ded = (sheet?.rows || []).filter((r) => r.kind === 'deductions' && (!mon || r.month === mon));
  for (const [k, test, max] of SLIP_DED) {
    const list = ded.filter(test);
    if (!list.length) continue;
    const sum = list.reduce((a, r) => a + (Number(r.amount) || 0), 0);
    const own = list.find((r) => Number.isFinite(r.pct) && r.pct > 0 && r.pct <= max)?.pct;
    const base = k === 'alimony' ? gross - ndfl : gross;
    const pct = own ?? (Number.isFinite(base) && base > 0 && sum > 0 ? sum / base * 100 : null);
    if (pct > 0 && pct <= max) items.push({ k, value: r2(pct), sum: r2(sum), ded: true });
  }
  return { period: sheet?.period || '', from, items };
}

// Новая ставка с даты from: история ставок не теряется, тот же месяц — заменяется
export function ratesWith(rates, rate, from) {
  const list = (rates || []).filter((r) => Number(r.rate) > 0);
  if (!list.length) return [{ from: null, rate }];
  const next = list.filter((r) => r.from !== from);
  next.push({ from, rate });
  return next;
}

const today = () => fmtLocal(nowLocal()).slice(0, 10);
const num = (v, k) => (k === 'rate' ? Number(v).toFixed(2) : String(v)).replace('.', ',');
const role = () => S.profile.role || 'assistant';
const fieldOf = (k) => PAY_FIELDS.find((f) => f.k === k);
const fromText = (k) => `${+k.slice(8, 10)} ${MONTHS_GEN[+k.slice(5, 7) - 1]} ${k.slice(0, 4)}`;

function nowValue(k) {
  const cfg = payCfg(S.settings.pay, role());
  if (k === 'rate') return currentRate(cfg, today()) || null;
  const raw = paySet(S.settings.pay, role())[k];
  return raw === undefined || raw === null || raw === '' ? (fieldOf(k)?.def ?? null) : Number(raw);
}

function previewHtml(found) {
  const row = (it) => {
    const f = fieldOf(it.k);
    const label = it.k === 'rate' ? 'Тарифная ставка' : f.label;
    const unit = it.k === 'rate' ? ' ₽/ч' : ' %';
    const was = nowValue(it.k);
    const same = was != null && Math.abs(Number(was) - it.value) < 0.005;
    const sub = it.k === 'rate' && found.from ? `с ${fromText(found.from)} · ` : it.ded ? `${esc(fmtRub(it.sum, true))} за месяц · ` : '';
    return `<label class="slip-row"><input type="checkbox" data-k="${it.k}" ${same ? '' : 'checked'}>
      <span class="grow"><span class="t1">${esc(label)}</span><span class="t2">${sub}${same ? 'так и есть' : was != null ? `сейчас ${esc(num(was, it.k))}${unit}` : 'сейчас не указано'}</span></span>
      <b>${esc(num(it.value, it.k))}${unit}</b></label>`;
  };
  const pay = found.items.filter((it) => !it.ded);
  const ded = found.items.filter((it) => it.ded);
  const rows = `${pay.map(row).join('')}${ded.length ? `<div class="slip-sub">Удержания</div>${ded.map(row).join('')}` : ''}`;
  return `<div class="dialog slip-dlg" role="dialog" aria-modal="true" aria-labelledby="slip-title">
    <h3 id="slip-title">Нашлось в листке${found.period ? ` за ${esc(found.period)}` : ''}</h3>
    <div class="slip-list">${rows}</div>
    <p class="hint">Отметьте, что подставить. Остальное в настройках не изменится.</p>
    <div class="btns"><button class="btn btn-plain btn-sm" data-act="no">Отмена</button>
    <button class="btn btn-primary btn-sm" data-act="yes" id="slip-apply">Подставить</button></div></div>`;
}

async function apply(found, keys) {
  const pay = { ...(S.settings.pay || {}) };
  const set = { ...paySet(pay, role()) };
  for (const it of found.items) {
    if (!keys.has(it.k)) continue;
    if (it.k === 'rate') set.rates = ratesWith(Array.isArray(set.rates) ? set.rates : [], it.value, found.from || `${today().slice(0, 7)}-01`);
    else set[it.k] = it.value;
  }
  pay.main = set;
  await saveSettings({ pay });
}

// Выбрали файл(ы) листка: прочитать, показать найденное, по «Подставить» — записать
export async function fillFromPayslip(files) {
  const controller = new AbortController();
  const el = openLayer(`<div class="dialog" role="dialog" aria-modal="true" aria-label="Читаем листок">
    <h3>Читаем листок</h3><p id="slip-status" aria-live="polite">Открываем файл…</p>
    <div class="btns"><button class="btn btn-plain btn-sm" data-act="no">Отмена</button></div></div>`,
  { kind: 'dialog', onClose: () => controller.abort() });
  el.querySelector('[data-act=no]').onclick = () => closeLayer(el);
  const status = (s) => { const p = el.querySelector('#slip-status'); if (p) p.textContent = s; };
  let sheet = null;
  try {
    const [{ readPayslip }, { parsePayslip }] = await Promise.all([import('./payslip-reader.js'), import('./payslip-parse.js')]);
    const { text } = await readPayslip(files, status, controller.signal);
    sheet = parsePayslip(text);
  } catch (e) {
    if (controller.signal.aborted) return;
    closeLayer(el);
    toast(/^(Выберите|Не удалось)/.test(e?.message || '') ? e.message : 'Не удалось прочитать листок. Попробуйте исходный PDF или более чёткое фото.', { error: true });
    return;
  }
  if (controller.signal.aborted) return;
  closeLayer(el);
  const found = slipValues(sheet);
  if (!found.items.length) {
    toast('В листке не нашлось ставки, доплат и удержаний. Попробуйте исходный PDF или впишите их сами.', { error: true });
    return;
  }
  try { await rememberPayslipBonus(sheet); } catch {}
  const dlg = openLayer(previewHtml(found), { kind: 'dialog' });
  dlg.querySelector('[data-act=no]').onclick = () => closeLayer(dlg);
  dlg.querySelector('[data-act=yes]').onclick = async () => {
    const keys = new Set([...dlg.querySelectorAll('input[type=checkbox]:checked')].map((x) => x.dataset.k));
    closeLayer(dlg);
    if (!keys.size) return;
    await apply(found, keys);
    const what = [keys.has('rate') ? `ставка ${fmtRub(found.items.find((x) => x.k === 'rate').value, true)}` : '',
      found.items.some((x) => !x.ded && x.k !== 'rate' && keys.has(x.k)) ? 'доплаты' : '',
      found.items.some((x) => x.ded && keys.has(x.k)) ? 'удержания' : ''].filter(Boolean).join(', ');
    toast(`Подставлено: ${what}`);
  };
}
