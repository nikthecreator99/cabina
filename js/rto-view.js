// «Режим труда и отдыха» в Статистике (2.47): блок под календарём, окно «Подробнее» и справка PDF.
// Расчёт — в rto.js. Всё в телефоне: справка собирается здесь же и отдаётся только по нажатию человека.
import { I, esc, small, openLayer, sheet, toast, MONTHS_GEN, plural, hm } from './ui.js';
import { fmtDur } from './calc.js';
import { RTO_RULES } from './rto.js';
import { pdfFromJpeg, deliverPdf } from './slip.js';

const dm = (ms) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS_GEN[d.getUTCMonth()]}`; };
const range = (a, b) => {
  const x = new Date(a); const y = new Date(b);
  return x.getUTCMonth() === y.getUTCMonth() ? `${x.getUTCDate()}–${y.getUTCDate()} ${MONTHS_GEN[y.getUTCMonth()]}` : `${dm(a)} – ${dm(b)}`;
};
const d = (m) => fmtDur(Math.max(0, m), { short: true });

// одна строка случая — и на экране, и в PDF
export function caseText(k, c) {
  if (k === 'cont') return `${dm(c.at)}, явка в ${hm(c.at)}: ${d(c.min)} — на ${d(c.over)} больше`;
  if (k === 'turn') return `${dm(c.at)}: отдых ${d(c.min)}, положено ${d(c.need)}`;
  if (k === 'home') return `${dm(c.at)}: отдых ${d(c.min)} до следующей явки`;
  if (k === 'night') return `${range(parseDay(c.from), parseDay(c.to))}: ${c.days} ${plural(c.days, 'день', 'дня', 'дней')} подряд`;
  if (k === 'week') return `неделя ${range(c.at, c.to)}: самый долгий отдых ${d(c.min)}`;
  return '';
}
const parseDay = (k) => Date.parse(`${k}T00:00Z`);

const countOf = (R) => RTO_RULES.reduce((n, r) => n + R[r.k].length, 0);

export function rtoBlockHtml(R, periodText) {
  if (!R || !R.trips) return '';
  const n = countOf(R);
  // 2.53.6 (разбор экранов): строки только с найденными случаями, соблюдённые правила — одной зелёной строкой
  const bad = RTO_RULES.filter((r) => R[r.k].length);
  const ok = RTO_RULES.filter((r) => !R[r.k].length);
  const rows = bad.map((r) => {
    const list = R[r.k];
    const first = ` · ${esc(caseText(r.k, list[0]))}${list.length > 1 ? ` и ещё ${list.length - 1}` : ''}`;
    return `<div class="rto-row" data-k="${r.k}"><div class="grow"><div class="t1">${esc(r.title)}</div><div class="t2">${r.p}${first}</div></div>
      <span class="rto-n bad" aria-label="Случаев: ${list.length}">${list.length}</span></div>`;
  }).join('') + (ok.length ? `<div class="rto-row rto-ok" id="rto-ok"><div class="grow"><div class="t1">${small(I.check, 16)} ${bad.length ? `Остальные ${ok.length} ${plural(ok.length, 'правило соблюдено', 'правила соблюдены', 'правил соблюдены')}` : `Все ${ok.length} ${plural(ok.length, 'правило соблюдено', 'правила соблюдены', 'правил соблюдены')}`}</div>
      <div class="t2">${ok.map((r) => r.short).join(', ')}</div></div></div>` : '');
  return `<section class="st-block rto" id="st-rto"><h3>Режим труда и отдыха</h3>
    <div class="rto-lead">${n ? `<b>${n} ${plural(n, 'случай', 'случая', 'случаев')}</b> ${esc(periodText)} — ${n === 1 ? 'проверьте его' : 'проверьте их'}` : `<b>Нарушений не нашлось</b> ${esc(periodText)}`} · по приказу Минтранса № 339</div>
    <div class="rto-list">${rows}</div>
    <div class="rto-btns"><button class="btn btn-ghost" data-act="rto-more" id="rto-more">Подробнее</button><button class="btn btn-ghost" data-act="rto-pdf" id="rto-pdf">${small(I.pdf, 18)} Справка</button></div>
    <div class="hint">Справка по вашим записям, не юридическое заключение. В депо минимумы бывают выше. Никуда не отправляется.</div></section>`;
}

export function openRtoDetails(R, periodText) {
  const body = RTO_RULES.map((r) => {
    const list = R[r.k];
    return `<section class="rto-sec" data-k="${r.k}"><div class="rto-sec-h"><b>${esc(r.title)}</b><span class="rto-n ${list.length ? 'bad' : 'ok'}">${list.length}</span></div>
      <div class="hint">${esc(r.p)}. ${esc(r.text)}</div>
      ${list.length ? `<ul class="rto-cases">${list.map((c) => `<li>${esc(caseText(r.k, c))}</li>`).join('')}</ul>` : '<div class="rto-none">Нарушений нет</div>'}</section>`;
  }).join('');
  openLayer(sheet({
    title: 'Режим труда и отдыха', tall: true,
    body: `<p class="hint">Поездки ${esc(periodText)} по приказу Минтранса № 339 от 11.10.2021. Считаем только законченные поездки.</p>${body}
      <div class="notice">${I.info}<div>Это справка по вашим записям, а не юридическое заключение. Если что-то не так — проверьте время в поездке. Работодатель может увеличивать минимумы отдыха по согласованию с профсоюзом. Спорный случай обсудите с профсоюзом или юристом.</div></div>`,
  }));
}

// ---------------------------------------------------------------- справка PDF (одна страница A4, рисуется в телефоне)
const PAGE_W = 595.28; const PAGE_H = 841.89; const K = 2;
function wrap(ctx, text, maxW) {
  const words = String(text).split(' '); const out = []; let line = '';
  for (const w of words) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line);
  return out;
}
export function drawRto(ctx, R, periodText, { made = new Date() } = {}) {
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  const L = 48; const W = PAGE_W - 2 * L; let y = 64;
  const txt = (s, { size = 10, weight = 400, color = '#1a2030', x = L, w = W, gap = 1.35 } = {}) => {
    ctx.font = `${weight} ${size}px Onest, sans-serif`; ctx.fillStyle = color;
    for (const line of wrap(ctx, s, w)) { ctx.fillText(line, x, y); y += size * gap; }
  };
  txt('CABINA · справка по режиму труда и отдыха', { size: 9, weight: 700, color: '#c62828' }); y += 4;
  txt(`Поездки ${periodText}`, { size: 18, weight: 800 }); y += 2;
  txt(`Сверка записанных поездок (${R.trips}) с приказом Минтранса России № 339 от 11.10.2021.`, { size: 10, color: '#4a5468' }); y += 10;
  for (const r of RTO_RULES) {
    if (y > PAGE_H - 120) break;
    const list = R[r.k];
    ctx.strokeStyle = '#d9deea'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(L, y - 6); ctx.lineTo(L + W, y - 6); ctx.stroke(); y += 8;
    txt(`${r.title} (${r.p}) — ${list.length ? `${list.length} ${plural(list.length, 'случай', 'случая', 'случаев')}` : 'нарушений нет'}`, { size: 11, weight: 700, color: list.length ? '#a35a00' : '#1a2030' });
    txt(r.text, { size: 9, color: '#4a5468' });
    const max = 8;
    for (const c of list.slice(0, max)) { if (y > PAGE_H - 110) break; txt(`• ${caseText(r.k, c)}`, { size: 10, x: L + 8, w: W - 8 }); }
    if (list.length > max) txt(`… и ещё ${list.length - max}`, { size: 10, x: L + 8, color: '#4a5468' });
    y += 8;
  }
  y = PAGE_H - 78;
  txt('Справка составлена по данным, которые человек сам вписал в CABINA, и не является юридическим заключением или официальным документом ОАО «РЖД». Работодатель может увеличивать минимумы отдыха по согласованию с профсоюзом.', { size: 8.5, color: '#687289' });
  txt(`Составлено ${made.toLocaleDateString('ru-RU')} в приложении CABINA (cabina-app.ru).`, { size: 8.5, color: '#687289' });
}
export async function exportRtoPdf(R, periodText, fileTail) {
  try {
    try { await Promise.all(['400 10px Onest', '700 10px Onest', '800 10px Onest'].map((f) => document.fonts.load(f))); } catch {}
    const cv = document.createElement('canvas');
    cv.width = Math.round(PAGE_W * K); cv.height = Math.round(PAGE_H * K);
    const ctx = cv.getContext('2d');
    ctx.scale(K, K);
    drawRto(ctx, R, periodText);
    const jpegBlob = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.9));
    if (!jpegBlob) throw new Error('jpeg');
    const pdf = pdfFromJpeg(new Uint8Array(await jpegBlob.arrayBuffer()), cv.width, cv.height, { title: `CABINA — режим труда и отдыха, ${periodText}` });
    await deliverPdf(new Blob([pdf], { type: 'application/pdf' }), `CABINA-rezhim-${fileTail}.pdf`, {
      shareTitle: 'Справка CABINA: режим труда и отдыха', savedText: 'Справка сохранена в PDF',
      readyTitle: 'Справка готова', readyText: `Режим труда и отдыха — поездки ${periodText}.`,
    });
  } catch { toast('Не удалось собрать PDF. Попробуйте ещё раз.', { error: true }); }
}
