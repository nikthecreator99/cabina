// 2.53.4 (Никита 08.12.2026): «на руки» — аванс + зарплата 881A + остаток; подробный разбор с пунктами закона;
// сохранённые листки только в телефоне. Все числа выдуманы.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parsePayslip} from '../../js/payslip-parse.js';
import {auditPayslip,takeHome,payoutSource,lawFor} from '../../js/payslip-report.js';
import {cleanSheet,sheetRecordId,isSheetRecord} from '../../js/payslip-bonus.js';
import {payoutHtml,verdict} from '../../js/payslip-view.js';

const text=[
  'Расчетный листок за ноябрь месяц 2026 года','Оклад/Тариф 100,00','Плановое время в часах 10,00 Норма часов(по закону) 10,00',
  'ноябрь Оплата 004L 10,00/ 1.000,00 ноябрь ПлановыйАванс 880A 1.000,00',
  'ноябрь Сверх 072L 4,00/ 400,00 ноябрь РазовВыплатБанк 8816 9,00',
  'ноябрь Доплата 073L 2,00/ 100,00 ноябрь РазовВыплатБанк 881A 709,02',
  'ноябрь Доплата 073M 2,00/ 200,00 ноябрь Удержанный 883A 390,00',
  'ноябрь Ночные 023L 4,00/ 40,00 160,00 ноябрь Профсоюз 902A 19,98',
  'ноябрь ДоплСверхНоч 023Q 80,00','ноябрь Вредность 057L 14,00/ 68,00','ноябрь Наём 349P 1.000,00','ноябрь Проценты 401A 10,00',
  'октябрь ДоплСверхНоч 023O 20,00','октябрь ДоплСверхНоч 023Q -40,00',
  'Всего начислено 2.998,00','Всего отработано часов за месяц 14,00','Всего удержано и перечислено 2.128,00',
  'К выплате через кассу 0,00','К перечислению через банк 870,00',
].join('\n');

test('на руки — аванс, зарплата 881A, отдельные выплаты и остаток через банк',()=>{
  const s=parsePayslip(text), t=takeHome(s);
  assert.equal(s.unread,0);
  assert.equal(t.advance,1000);assert.equal(t.withheld,409.98);assert.equal(t.total,2588.02);
  assert.deepEqual(t.paid.map(p=>p.code).sort(),['8816','881A']);
  assert.equal(payoutSource(9,s).row.code,'401A','8816 = проценты 401A минус 13 % НДФЛ');
  assert.equal(payoutSource(870,s).row.code,'349P','остаток через банк = возмещение жилья минус НДФЛ');
  const html=payoutHtml(t,s,a=>payoutSource(a,s),r=>r.code);
  assert.match(html,/Аванс[\s\S]*Зарплата[\s\S]*709,02/);assert.match(html,/Ещё должны перечислить через банк[\s\S]*проверьте, пришли ли/);assert.match(html,/Уже перечислено[\s\S]*1\s?718,02/);
  const {checks}=auditPayslip(s);
  assert.equal(checks.find(c=>c.title==='На руки').status,'ok');
});

test('сверхурочные, ночные в сверхурочное, вредность, перерасчёт и пункт закона',()=>{
  const s=parsePayslip(text), {checks,items}=auditPayslip(s);
  assert.equal(checks.find(c=>c.title==='Часы сверх нормы').status,'ok');
  const split=checks.find(c=>c.title.startsWith('Сверхурочные:'));
  assert.equal(split.status,'ok');assert.match(split.law,/ст\. 152/);assert.match(split.detail,/2 ч/);
  const q=items.find(x=>x.code==='023Q'&&x.month==='ноябрь');
  assert.equal(q.status,'approx');assert.match(q.detail,/2 ч/);
  const harm=items.find(x=>x.code==='057L');
  assert.equal(harm.status,'ok');assert.match(harm.detail,/выходит 4 %/);assert.match(harm.law,/ст\. 147/);
  const re=checks.find(c=>c.title==='Перерасчёт за октябрь');
  assert.equal(re.status,'ask');assert.match(re.detail,/Сняли 20,00/);assert.match(re.detail,/из двойной оплаты в полуторную/);
  assert.match(items.find(x=>x.code==='881A').title,/Зарплата/);
  assert.match(items.find(x=>x.code==='880A').detail,/не удержание/);
  assert.match(items.find(x=>x.code==='902A').detail,/1 %/);
  assert.equal(verdict(checks,items).title,'Есть вопрос расчётчику');
  assert.match(lawFor('883A'),/НК РФ/);assert.equal(lawFor('XYZ'),'');
});

test('сохранённый листок: только строки и суммы, мусор отбрасывается',()=>{
  const s=parsePayslip(text);
  assert.equal(sheetRecordId(s.period),'payslip-sheet-2026-11');assert.ok(isSheetRecord('payslip-sheet-2026-11'));
  const c=cleanSheet({...s,fio:'Иванов',rows:[...s.rows,{code:'<b>',amount:'x'},null]});
  assert.equal(c.fio,undefined);assert.equal(c.rows.length,s.rows.length);
  assert.equal(takeHome(c).total,2588.02);
  assert.equal(cleanSheet({rows:[],period:'мусор'}),null);assert.equal(cleanSheet(null),null);
});
