export const rub=n=> n==null?'—':n.toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' ₽';
const num=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2});
const sum=rows=>rows.reduce((a,r)=>a+Math.round(r.amount*100),0)/100;
const known=(...xs)=>xs.every(Number.isFinite);
const note=(status,title,detail)=>({status,title,detail});
const missing=title=>note('unknown',title,'В распознанных строках недостаточно данных для этой проверки.');
function check(title,expected,actual,formula,tolerance=0) {
  if(!known(expected,actual)) return missing(title);
  const diff=Math.round(actual*100)-Math.round(expected*100);
  const status=diff===0?'ok':Math.abs(diff)<=tolerance?'approx':'diff';
  return note(status,title,formula+' = '+rub(expected)+'. В листке '+rub(actual)+'.'+(diff?' Разница '+rub(diff/100)+'.':''));
}
// Деньги человеку. В колонке «Удержано и перечислено» ФТУ-69 вперемешку лежат настоящие удержания (НДФЛ 883*,
// профсоюз, пенсия и др. — 9xx) и то, что уже перечислено самому человеку: аванс 880*, разовые выплаты 881*/882*
// (2.53.4, листок Никиты за ноябрь 2026: 881A — это и была зарплата, а не «стороннее перечисление»).
// На руки = аванс + разовые выплаты + остаток через банк и кассу = начислено − настоящие удержания.
export const isPayout=code=>/^88[0-2]/.test(code);
export function takeHome(s) {
  const holds=s.rows.filter(r=>r.kind==='deductions');
  const payouts=holds.filter(r=>isPayout(r.code)), kept=holds.filter(r=>!isPayout(r.code));
  const advance=sum(payouts.filter(r=>/^880/.test(r.code)));
  const paid=payouts.filter(r=>!/^880/.test(r.code)).map(r=>({code:r.code,amount:r.amount,month:r.month}));
  let {bank,cash}=s;
  if(known(s.gross,s.deducted)) {
    const balance=Math.round((s.gross-s.deducted)*100);
    if(!known(cash)&&known(bank)&&Math.round(bank*100)===balance) cash=0;
    if(!known(bank)&&known(cash)&&Math.round(cash*100)===balance) bank=0;
  }
  const withheld=sum(kept);
  const partial=s.unread>0 || (known(s.deducted)&&sum(holds)!==s.deducted);
  const total=!partial&&known(bank,cash)?Math.round((advance+sum(payouts.filter(r=>!/^880/.test(r.code)))+bank+cash)*100)/100:null;
  return {advance,paid,bank,cash,withheld,total};
}
// Откуда взялась выплата: та же сумма в начислениях (компенсации без налога) или сумма минус 13 % НДФЛ.
// Только подсказка «похоже» — листок состав перечисления не раскрывает.
export function payoutSource(amount,s) {
  if(!(amount>0)) return null;
  const cents=Math.round(amount*100);
  // только разовые и компенсационные строки: оплату часов отдельным перечислением не выплачивают
  for(const r of s.rows.filter(x=>x.kind==='earnings' && x.amount>0 && !/^(004|013|018|023|026|027|035|049|052|057|072|073|076|151|152|172|C073|E073)/.test(x.code))) {
    const a=Math.round(r.amount*100);
    if(a===cents) return {row:r,taxed:false};
    if(a-Math.round(a*0.13/100)*100===cents) return {row:r,taxed:true};
  }
  return null;
}
const names={
  '004':'Повременная оплата по тарифной ставке','010':'Премия за работу','011':'Премия рабочим по времени','018':'Оплата по тарифу','023':'Доплата за работу в ночное время','026':'Районный коэффициент','027':'Северная надбавка','035':'Оплата выходных дней сверх нормы времени','049':'Техническая учёба в нерабочее время','052':'Оплата по тарифу','057':'Доплата за вредные условия труда','072':'Оплата работы сверх нормы часов','073':'Доплата за сверхурочные','076':'Доплата за выходные и праздники сверх нормы','152':'Доплата за тяжеловесные и длинносоставные поезда','172':'Выплата за время отдыха сверх нормы','174':'Оплата медосвидетельствования','248':'Премия за экономию ресурсов','349':'Возмещение расходов на наём жилья','461':'Компенсация дополнительных расходов, суточные','880':'Плановый аванс','881':'Разовая выплата через банк','883':'Удержанный НДФЛ','902':'Профсоюзные взносы','932':'Удержание взноса',
};
const exactNames={
  '013L':'Доплата за выходные и праздники в пределах нормы', '018L':'Следование пассажиром', '018M':'Ожидание следования пассажиром',
  '032E':'Основной отпуск', '256E':'Дополнительный отпуск за вредные условия', '260E':'Дополнительный северный отпуск',
  '033B':'Учебный отпуск', '305A':'Больничный за счёт работодателя', '556W':'Дни больничного по листку нетрудоспособности',
  '881B':'Отпускные, перечисленные отдельно', '269Z':'Годовое вознаграждение за безаварийную работу', '274C':'Материальная помощь',
  '052L':'Работа на одиночно следующем локомотиве', '082A':'Вознаграждение за нерабочий праздничный день',
  '151L':'Доплата за работу на удлинённых участках', 'C073':'Доплата за сверхурочные', 'E073':'Доплата за сверхурочные',
  '0352':'Оплата праздничных дней сверх нормы', '035H':'Оплата праздничных дней сверх нормы',
  '023O':'Ночные часы в сверхурочное время · ×0,5', '023Q':'Ночные часы в сверхурочное время · ×1,0',
  '072L':'Сверх нормы · на локомотиве', '072N':'Сверх нормы · ожидание следования', '072X':'Сверх нормы · следование пассажиром',
  '073L':'Сверхурочные · ещё 0,5 ставки', '073M':'Сверхурочные · ещё 1,0 ставки', '401A':'Проценты за задержку выплаты',
  '880A':'Аванс', '932A':'Взнос в корпоративный пенсионный фонд', '026B':'Районный коэффициент на премию', '027B':'Северная надбавка на премию',
  '026K':'Районный коэффициент на отдых сверх нормы', '027K':'Северная надбавка на отдых сверх нормы'
};
// Что говорит закон (2.53.4, просьба Никиты: «какой именно пункт расходится»). Коротко и только то, что проверено:
// размеры доплат РЖД (40 % ночных, 15 % за тяжёлые поезда, премии) — не закон, а колдоговор и положения компании.
const LAW=[
  [/^(004|018|052)/,'ТК РФ, ст. 129 и 135: оплата по тарифной ставке за отработанные часы. Следование пассажиром и ожидание — рабочее время локомотивной бригады (приказ Минтранса № 339).'],
  [/^023[OQ]/,'ТК РФ, ст. 152 (с 01.09.2026): сверхурочные оплачиваются с учётом компенсационных выплат, в том числе ночных; ст. 154 — ночь с 22:00 до 06:00.'],
  [/^023/,'ТК РФ, ст. 96 и 154; постановление Правительства № 554: ночь — с 22:00 до 06:00, доплата не меньше 20 % ставки. Больший процент — по колдоговору.'],
  [/^02[67]/,'ТК РФ, ст. 315–317: районный коэффициент и северная надбавка начисляются на заработок, кроме компенсаций (жильё, суточные, разъезды).'],
  [/^057/,'ТК РФ, ст. 147: за вредные условия — не меньше 4 % тарифной ставки.'],
  [/^(072|073|C073|E073)/,'ТК РФ, ст. 152 (в редакции с 01.09.2026): первые 2 часа сверхурочной работы в смену — не меньше чем в полуторном размере, дальше — не меньше чем в двойном; с 121-го часа за год — всё в двойном. В оплату входят компенсационные и стимулирующие выплаты.'],
  [/^082/,'ТК РФ, ст. 112: тем, кто на тарифе, за нерабочие праздничные дни платят дополнительное вознаграждение. Размер — по колдоговору.'],
  [/^(010|011|248)/,'ТК РФ, ст. 135 и 191: премия — по положению о премировании работодателя. Закон размер не задаёт.'],
  [/^152/,'Размер доплаты — по положению ОАО «РЖД» об оплате труда и колдоговору, не по ТК.'],
  [/^172/,'Отдых в пункте оборота сверх нормы (приказ Минтранса № 339, п. 45) оплачивается по колдоговору; CABINA считает 2/3 ставки, как время простоя (ТК РФ, ст. 157).'],
  [/^401/,'ТК РФ, ст. 236: за задержку зарплаты — не меньше 1/150 ключевой ставки ЦБ от невыплаченной суммы за каждый день.'],
  [/^349/,'Работодатель возмещает наём жилья по колдоговору. В этом листке возмещение вошло в облагаемый НДФЛ доход.'],
  [/^461/,'ТК РФ, ст. 168.1: компенсация расходов при разъездном характере работы. НДФЛ не облагается (НК РФ, ст. 217, п. 3).'],
  [/^883/,'НК РФ, ст. 224: НДФЛ 13 % (с дохода выше 2,4 млн ₽ за год — 15 %); районный коэффициент и северная надбавка — отдельной базой, 13 % до 5 млн ₽ за год.'],
  [/^902/,'ТК РФ, ст. 377: профсоюзные взносы удерживают только по вашему письменному заявлению.'],
  [/^93/,'Добровольный взнос: удерживается только по вашему заявлению.'],
];
export const rowName=r=>exactNames[r.code]||names[r.code.slice(0,3)]||r.name||r.code;
export const lawFor=code=>LAW.find(([re])=>re.test(code))?.[1]||'';
const regularLeave=new Set(['032E','256E','260E']);
const hourlyCodes=/^(004L|013L|018[LM]?|049A|052L|072[LNWX])$/;
const overtimeFactors={'073L':0.5,'073M':1,'C073':1,'E073':1};
const travel=new Set(['374D','374P']);
const regionalBase=/^(004|013|018|023|035|052|057|072|073|076|151|152|C073|E073)/;
function taxChecks(s,checks,holds) {
  if(s.taxes.length && s.taxes.every(t=>known(t.base))) {
    const base=s.taxes.reduce((a,t)=>a+t.base,0), deduction=s.deductions.reduce((a,v)=>a+v,0);
    checks.push(check('Налоговые базы и вычеты',base+deduction,s.taxable,rub(base)+' + вычеты '+rub(deduction)));
  }
  for(const t of s.taxes) {
    const title='НДФЛ '+(t.kind==='regional'?'с РК и СН':'с основной базы')+' · '+t.pct+' %';
    if(known(t.base,t.calculated)) {
      let expected=Math.round(t.base*t.pct/100), formula=rub(t.base)+' × '+t.pct+' % с округлением';
      if(known(t.baseYear,t.calculatedYear) && t.calculatedYear===Math.round(t.baseYear*t.pct/100)) {
        const previous=Math.round((t.baseYear-t.base)*t.pct/100);
        expected=t.calculatedYear-previous;
        formula='Налог с начала года '+rub(t.calculatedYear)+' − налог по базе до начала месяца '+rub(previous);
      }
      checks.push(check(title,expected,t.calculated,formula,100));
    } else checks.push(missing(title));
    checks.push(check(title+' · удержано и исчислено',t.calculated,t.withheld,'Исчислено по справке'));
  }
  const taxRows=holds.filter(r=>/^883/.test(r.code));
  if(taxRows.length && s.taxes.length && s.taxes.every(t=>known(t.withheld))) checks.push(check('Удержанный НДФЛ в таблице и в справке',s.taxes.reduce((a,t)=>a+t.withheld,0),sum(taxRows),'Удержано по налоговым базам'));
}
function rowCheck(r,title,ctx) {
  const {s,profile,current,premiums,month}=ctx, prefix=r.code.slice(0,3);
  if(!(month===r.month) && /^023[OQ]$/.test(r.code) && known(s.rate) && ctx.nightPct) {
    const k=r.code==='023O'?0.5:1, h=r.amount/(s.rate*ctx.nightPct/100*k);
    return note('unknown',title,'Перерасчёт за '+r.month+'. По сумме это '+(h<0?'минус ':'')+num(Math.abs(Math.round(h*100)/100))+' ночных сверхурочных часа × '+num(k)+', если тариф тогда был тот же. Итог перерасчёта — в проверках за месяц.');
  }
  const same=month===r.month;
  if(r.kind==='natural') return note('info',title,travel.has(r.code)?'Работодатель оплатил проезд. Стоимость билетов отражена как натуральный доход и не прибавляется к деньгам на карту.':'Доход предоставлен в натуральной форме и показан отдельно от денег к выплате.');
  const days=Number.isFinite(r.days) ? num(r.days)+' дн.' : 'Дни не распознаны.';
  if(regularLeave.has(r.code) || r.code==='033B' || r.code==='305A') {
    const daily=r.days>0 && r.amount>=0 ? ' По листку за день выходит '+rub(r.amount/r.days)+'.' : '';
    return note('info',title,days+' за '+r.month+'. Начислено '+rub(r.amount)+'.'+daily+' Для проверки среднего заработка нужны данные расчётного периода.');
  }
  if(r.code==='556W') return note('info',title,days+' по листку нетрудоспособности. '+(r.amount===0?'В этой строке начислено 0 ₽. Отдельная выплата СФР здесь не указана.':'В строке указано '+rub(r.amount)+'.'));
  if(r.code==='881B') return note('info',title,'Эта сумма уже перечислена отдельно и учтена при расчёте остатка к выплате.');
  if(!same && month && (hourlyCodes.test(r.code) || Object.hasOwn(overtimeFactors,r.code)) && known(r.hours)) {
    return note('unknown',title,'Перерасчёт за '+r.month+' по '+num(r.hours)+' ч. Для сверки нужен тариф за тот период.');
  }
  if(same && known(r.hours,s.rate)) {
    const hourly=(factor,label)=>check(title,r.hours*s.rate*factor,r.amount,num(r.hours)+' ч × '+rub(s.rate)+label,1);
    if(hourlyCodes.test(r.code)) return hourly(1,'');
    if(/^(023|151|152)/.test(r.code) && known(r.pct)) {
      const row=hourly(r.pct/100,' × '+num(r.pct)+' %');
      if(prefix==='152' && row.status==='diff') {
        row.status='approx';
        const h=r.amount/(s.rate*r.pct/100), more=Math.round((h-r.hours)*100)/100;
        row.detail+=more>0 && (!known(ctx.over2)||more<=ctx.over2+ctx.over15/2+0.01)
          ? ' По сумме выходит '+num(Math.round(h*100)/100)+' ч, на '+num(more)+' ч больше. Похоже, часть тяжёлых поездов пришлась на сверхурочные и доплата за них увеличена (ст. 152 ТК РФ с 01.09.2026: в оплату сверхурочных входят доплаты). Это в вашу пользу; уточнить можно у расчётчика.'
          : ' По сумме выходит '+num(Math.round(h*100)/100)+' ч. Для сверки доплаты нужны ставки и вес по отдельным поездкам.';
      }
      return row;
    }
    if(Object.hasOwn(overtimeFactors,r.code)) return hourly(overtimeFactors[r.code],' × '+num(overtimeFactors[r.code]));
    if(prefix==='073' && /0[,.]5|1[,.]0/.test(r.name)) {const k=/0[,.]5/.test(r.name)?0.5:1;return hourly(k,' × '+num(k));}
    if(r.code==='172L') return hourly(2/3,' × ⅔');
    if(r.code==='057L') {
      // База — все часы по тарифу и доплаты за сверхурочные (073L, 073M и C073 «на следование»), как в листках Никиты.
      const extra=sum(current.filter(x=>/^(073|C073|E073)/.test(x.code))), base=r.hours*s.rate+extra;
      const implied=base>0?r.amount*100/base:NaN, clean=Number.isFinite(implied)&&Math.abs(implied-Math.round(implied))<0.02;
      const pct=r.pct??(clean?Math.round(implied):profile.harm??4);
      const row=check(title,base*pct/100,r.amount,'('+num(r.hours)+' ч × '+rub(s.rate)+' + доплаты за сверхурочные '+rub(extra)+') × '+num(pct)+' %',1);
      if(r.pct==null && clean) row.detail+=' Процента в листке нет — по сумме выходит '+num(pct)+' %.';
      else if(r.pct==null) {row.status='approx';row.detail+=' Процент взят '+(profile.harm!=null?'из настроек профиля':'из примера формы')+'. Уточните его в карте СОУТ.';}
      if(pct<4 && row.status!=='unknown') {row.status='diff';row.detail+=' Это меньше 4 % — минимума по ст. 147 ТК РФ.';}
      return row;
    }
  }
  if(same && /^023[OQ]$/.test(r.code) && ctx.nightPct && known(s.rate)) {
      const k=r.code==='023O'?0.5:1, h=r.amount/(s.rate*ctx.nightPct/100*k), cap=k===0.5?ctx.over15:ctx.over2;
      const fits=h>0 && (!known(ctx.nightHours)||h<=ctx.nightHours+0.01) && (!known(cap)||h<=cap+0.01);
      return note(fits?'approx':'diff',title,'Часов в строке нет. По сумме выходит '+num(Math.round(h*100)/100)+' ч: '+num(Math.round(h*100)/100)+' ч × '+rub(s.rate)+' × '+num(ctx.nightPct)+' % ночных × '+num(k)+
        '. Так ночная доплата увеличена за ночные часы, которые пришлись на сверхурочные. '+(fits?'Это не больше ночных часов ('+num(ctx.nightHours)+' ч) и сверхурочных часов с этим множителем'+(known(cap)?' ('+num(cap)+' ч)':'')+' — похоже на правду. Точно сверить можно по поездкам.':'Это больше, чем ночных или сверхурочных часов в листке, — спросите расчётчика.'));
    }
  if(same && /^02[67][ABK]$/.test(r.code) && known(r.pct)) {
    const suffix=r.code[3];
    const rows=suffix==='A'?current.filter(x=>regionalBase.test(x.code)):suffix==='B'?premiums:current.filter(x=>x.code==='172L');
    if(rows.length) {
      const what=suffix==='A'?'Тариф и доплаты':suffix==='B'?'Премии за предыдущие периоды':'Выплата 172L';
      const row=check(title,sum(rows)*r.pct/100,r.amount,what+' '+rub(sum(rows))+' × '+r.pct+' %',1);
      if(row.status==='diff') {row.status='approx';row.detail+=' Уточните состав базы у расчётчика.';}
      return row;
    }
  }
  if(/^(010|011|248)/.test(r.code)) {
    const all=s.rows.filter(x=>x.kind==='earnings' && x.month===r.month && /^(010|011)/.test(x.code)), base=ctx.bases?.[r.month];
    if(base>0 && /^(010|011)/.test(r.code)) return note('info',title,'Все премии за '+r.month+' — '+rub(sum(all))+'. Это '+num(Math.round(sum(all)*1000/base)/10)+' % от заработка за работу в '+r.month+' ('+rub(base)+' по сохранённому листку). Размер премии задаёт положение о премировании, а не закон.');
    return note('unknown',title,'Для проверки размера премии нужны показатели премирования. Загрузите листок за '+r.month+' — CABINA покажет, сколько процентов от заработка составила премия.');
  }
  if(/^401/.test(r.code)) {
    const out=s.rows.find(x=>isPayout(x.code) && payoutSource(x.amount,s)?.row===r);
    return note('info',title,'Работодатель заплатил проценты за то, что какую-то выплату перечислил с опозданием.'+(out?' Они пришли отдельной строкой '+out.code+' — '+rub(out.amount)+' после НДФЛ.':''));
  }
  if(/^349/.test(r.code)) {
    const bank=known(s.bank)&&payoutSource(s.bank,s)?.row===r;
    return note('info',title,rub(r.amount)+' вошли в облагаемый доход.'+(bank?' Похоже, именно они за вычетом 13 % НДФЛ ('+rub(s.bank)+') — остаток «К перечислению через банк». Если их нет на карте, спросите в бухгалтерии, когда перечислят.':''));
  }
  if(/^082/.test(r.code)) return note('info',title,rub(r.amount)+' за нерабочие праздничные дни месяца. Платят тем, кто на тарифе, за праздник, в который не работали.');
  if(r.code==='174M') return note('unknown',title,'Оплата по среднему заработку. Одного листка недостаточно для проверки среднего.');
  if(/^880/.test(r.code)) return note('info',title,'Уже выплачен вам. В листке стоит в колонке «Удержано и перечислено», но это ваши деньги, а не удержание.');
  if(isPayout(r.code) && r.code!=='881B' && r.code!=='461L') {
    const src=payoutSource(r.amount,s), main=ctx.salary===r;
    if(main && !src) return note('info','Зарплата',rub(r.amount)+' перечислено вам на карту. Это остаток за месяц после аванса и налога, а не удержание.');
    if(src) return note('info',title,'Перечислено вам. Похоже, это '+(exactNames[src.row.code]||names[src.row.code.slice(0,3)]||src.row.code).toLowerCase()+' ('+src.row.code+', '+rub(src.row.amount)+')'+(src.taxed?' за вычетом 13 % НДФЛ':'')+'.');
  }
  if(/^461/.test(r.code)) {
    const out=s.rows.find(x=>isPayout(x.code) && payoutSource(x.amount,s)?.row===r);
    return note('info',title,rub(r.amount)+' — компенсация, НДФЛ и северные на неё не начисляются.'+(out?' Пришла отдельным перечислением '+out.code+'.':''));
  }
  if(/^9(02|32)/.test(r.code) && r.amount>0 && same) {
    const comp=sum(s.rows.filter(x=>x.kind==='earnings' && /^(349|461|504)/.test(x.code))), base=known(s.gross)?Math.round((s.gross-comp)*100)/100:null;
    const pct=base>0?r.amount*100/base:NaN;
    if(Number.isFinite(pct)) return note('info',title,rub(r.amount)+' — это '+num(Math.round(pct*100)/100)+' % от начисленного без компенсаций за жильё и разъезды ('+rub(base)+').'+(r.code.startsWith('902')&&Math.abs(pct-1)<0.05?' Обычный профсоюзный взнос — 1 %.':''));
  }
  if(/^9(02|32)/.test(r.code) && r.amount<0) return note('info',title,'Возврат '+rub(-r.amount)+' за '+r.month+' — перерасчёт прошлого месяца.');
  if(/^883[AH]$/.test(r.code)) {
    const taxes=s.taxes.filter(t=>t.kind===(r.code==='883H'?'regional':'main'));
    if(taxes.length && taxes.every(t=>known(t.withheld)) && s.rows.filter(x=>x.code===r.code).length===1) return check(title,taxes.reduce((v,t)=>v+t.withheld,0),r.amount,'Удержано по этой части налоговой справки');
  }
  if(r.kind==='earnings' && month && !same) return note('unknown',title,'Перерасчёт за '+r.month+'. Итог перерасчёта — в проверках за месяц.');
  return note('unknown',title,'Для независимой проверки этой суммы нужны дополнительные данные.');
}
// Сверхурочные (2.53.4): часы сверх нормы = отработано − норма; доплата ×0,5 и ×1,0 — на те же часы.
function overtimeChecks(s,current,checks) {
  const hrs=rows=>Math.round(rows.reduce((a,r)=>a+(known(r.hours)?r.hours:0),0)*100)/100;
  const over=current.filter(r=>/^072/.test(r.code)), inNorm=current.filter(r=>/^(004L|013L|018L|018M|049A|052L)$/.test(r.code));
  if(!over.length) return;
  const law=lawFor('072L');
  if(known(s.worked,s.norm)) {
    const want=Math.round((s.worked-s.norm)*100)/100, got=hrs(over);
    checks.push({...note(Math.abs(want-got)<0.011?'ok':'diff','Часы сверх нормы',
      'Отработано '+num(s.worked)+' ч − норма '+num(s.norm)+' ч = '+num(want)+' ч. В строках 072 — '+num(got)+' ч'+(inNorm.length?', в пределах нормы (004, 018, 052) — '+num(hrs(inNorm))+' ч':'')+'.'+(Math.abs(want-got)<0.011?'':' Разница '+num(Math.round((got-want)*100)/100)+' ч — спросите расчётчика.')),law});
  }
  const half=hrs(current.filter(r=>/^073[LE]$/.test(r.code))), dbl=hrs(current.filter(r=>/^(073M|C073|E073)$/.test(r.code))), all=hrs(over);
  if(half+dbl>0) {
    const okSum=Math.abs(half+dbl-all)<0.011;
    checks.push({...note(okSum?'ok':'diff','Сверхурочные: полуторная и двойная оплата',
      'В полуторном размере (ещё 0,5 ставки) — '+num(half)+' ч, в двойном (ещё 1,0) — '+num(dbl)+' ч, всего '+num(Math.round((half+dbl)*100)/100)+' ч из '+num(all)+' ч сверх нормы.'+
      (okSum?'':' Часть часов сверх нормы осталась без доплаты — спросите расчётчика.')+
      ' По ст. 152 ТК РФ с 01.09.2026 полуторный размер — только на первые 2 часа каждой смены. '+num(half)+' ч в полуторном размере — это не больше чем по 2 ч в '+Math.ceil(half/2-0.001)+' '+(Math.ceil(half/2-0.001)===1?'смене':'сменах')+'. Если сверхурочные были в большем числе смен — оплата по закону не ниже. Сверьте со сменами в «Сверить с поездками».'),law});
  }
}
// Перерасчёты прошлых месяцев одной строкой: сколько добавили или сняли и чем (премии за прошлый месяц — не перерасчёт).
function recalcChecks(s,month,checks) {
  if(!month) return;
  const by=new Map();
  for(const r of s.rows.filter(x=>x.kind==='earnings' && x.month!==month && !/^(010|011|248|269)/.test(x.code))) {
    if(!by.has(r.month)) by.set(r.month,[]);
    by.get(r.month).push(r);
  }
  for(const [m,rows] of by) {
    const total=sum(rows), list=rows.map(r=>r.code+' '+(r.amount>0?'+':'')+num(r.amount)).join(', ');
    const night=rows.filter(r=>/^023[OQ]$/.test(r.code));
    let why='';
    if(night.length===2 && night[0].amount*night[1].amount<0 && known(s.rate)) {
      const h=r=>Math.round(Math.abs(r.amount)/(s.rate*0.4*(r.code==='023O'?0.5:1))*100)/100;
      const [a,b]=night, from=a.amount<0?a:b;
      if(h(a)===h(b)) why=' Похоже, '+num(h(a))+' ночных сверхурочных часа перевели из '+(from.code==='023Q'?'двойной оплаты в полуторную':'полуторной в двойную')+' (при ночных 40 %).';
    }
    const status=total<0||why?'ask':'info';
    checks.push({...note(status,'Перерасчёт за '+m,(total<0?'Сняли ':total>0?'Добавили ':'Итог перерасчёта ')+rub(Math.abs(total))+'. Строки: '+list+'.'+why+(status==='ask'?' Спросите расчётчика, почему за '+m+(total<0?' стало меньше.':' пересчитали.'):'')),law:''});
  }
}
export function auditPayslip(s,profile={}) {
  const checks=[], earnings=s.rows.filter(r=>r.kind==='earnings'), holds=s.rows.filter(r=>r.kind==='deductions'), natural=s.rows.filter(r=>r.kind==='natural');
  const add=(...args)=>checks.push(check(...args));
  if(earnings.length) add('Сумма строк начислений',sum(earnings),s.gross,'Сложили '+earnings.length+' строк начислений');
  if(holds.length) add('Сумма удержаний и перечислений',sum(holds),s.deducted,'Сложили '+holds.length+' строк удержаний');
  if(known(s.gross,s.deducted,s.cash)) add('К перечислению через банк',s.gross-s.deducted-s.cash,s.bank,rub(s.gross)+' − '+rub(s.deducted)+' − '+rub(s.cash));
  else checks.push(missing('К перечислению через банк'));
  if(natural.length) add('Доходы в натуральной форме',sum(natural),s.inKind,'Стоимость по '+natural.length+' строкам');
  if(known(s.gross,s.inKind)) add('Денежный и натуральный доход',s.gross+s.inKind,s.income,rub(s.gross)+' + '+rub(s.inKind));
  const exempt=earnings.filter(r=>/^(461L|504P|504S)$/.test(r.code));
  if(known(s.income,s.taxable) && exempt.length) {
    const x=check('Облагаемый доход по справке',s.income-sum(exempt),s.taxable,rub(s.income)+' − компенсации '+rub(sum(exempt)));
    if(x.status==='diff') {x.status='approx';x.detail+=' Возможны другие исключения из базы или разные периоды выплат.';}
    checks.push(x);
  }
  const tickets=natural.filter(r=>travel.has(r.code)), main=s.taxes.filter(t=>t.kind==='main' && known(t.base,t.withheld));
  if(tickets.length && main.length===1 && known(s.gross,s.inKind,s.income,s.taxable) && Math.abs(s.gross+s.inKind-s.income)<0.01 && Math.abs(s.income-sum(exempt)-s.taxable)<0.01) {
    checks.push(note('info','Проезд за счёт работодателя',rub(sum(tickets))+' вошли в доход в натуральной форме. При ставке '+main[0].pct+' % на билеты приходится примерно '+rub(sum(tickets)*main[0].pct/100)+' налога. Эта доля уже входит в НДФЛ за месяц.'));
  }
  for(const [title,rows] of [
    ['Дни основного и дополнительных отпусков',earnings.filter(r=>regularLeave.has(r.code))],
    ['Дни учебного отпуска',earnings.filter(r=>r.code==='033B')]
  ]) {
    if(rows.length && rows.every(r=>known(r.days))) {
      checks.push(note('info',title,'По строкам листка '+num(rows.reduce((n,r)=>n+r.days,0))+' дн. Начислено '+rub(sum(rows))+'.'));
    }
  }
  taxChecks(s,checks,holds);
  if(known(s.pensionBase,s.insurance)) {
    const x=check('Страховые взносы работодателя',s.pensionBase*0.30,s.insurance,rub(s.pensionBase)+' × 30 %',1);
    if(x.status==='diff') {x.status='approx';x.detail+=' Уточните применяемый тариф взносов.';}
    checks.push(x);
  }
  if(known(s.worked,s.norm) && !s.rows.some(r=>/^072/.test(r.code))) checks.push(note('info','Отработано '+num(s.worked)+' ч при норме '+num(s.norm)+' ч','Разница '+num(s.worked-s.norm)+' ч. Для проверки учтённого времени нужны поездки и табель.'));
  const month=s.period?.split(' ')[0], current=earnings.filter(r=>r.month===month), premiums=earnings.filter(r=>month && r.month!==month && /^(010|011)/.test(r.code));
  const hrs=rows=>rows.reduce((a,r)=>a+(known(r.hours)?r.hours:0),0), round2=n=>Math.round(n*100)/100;
  const nightRows=current.filter(r=>r.code==='023L'), half=current.filter(r=>/^073[LE]$/.test(r.code)), dbl=current.filter(r=>/^(073M|C073|E073)$/.test(r.code));
  const payouts=holds.filter(r=>isPayout(r.code) && !/^880/.test(r.code) && r.amount>0 && !payoutSource(r.amount,s));
  const ctx={s,current,premiums,month,profile,
    nightPct:nightRows.find(r=>known(r.pct))?.pct ?? null, nightHours:nightRows.length?round2(hrs(nightRows)):null,
    over15:half.length?round2(hrs(half)):null, over2:dbl.length?round2(hrs(dbl)):null,
    salary:payouts.sort((a,b)=>b.amount-a.amount)[0]||null, bases:profile.bases||{}};
  const items=s.rows.map(r=>{
    const x={...r,...rowCheck(r,travel.has(r.code)?'Проезд за счёт работодателя':exactNames[r.code] || names[r.code.slice(0,3)] || r.name || 'Строка листка',ctx)};
    const law=lawFor(r.code);
    return law?{...x,law}:x;
  });
  overtimeChecks(s,current,checks);
  recalcChecks(s,month,checks);
  const pay=takeHome(s);
  if(known(pay.total,s.gross)) checks.push(check('На руки',s.gross-pay.withheld,pay.total,'Начислено '+rub(s.gross)+' − НДФЛ, профсоюз и другие удержания '+rub(pay.withheld)));
  for(const item of items.filter(r=>/^02[67][ABK]$|^023|^902A/.test(r.code))) checks.push({...item,title:item.title+' ('+item.code+')'});
  const hourly=items.filter(r=>(hourlyCodes.test(r.code) || Object.hasOwn(overtimeFactors,r.code)) && ['ok','approx','diff'].includes(r.status));
  if(hourly.length) checks.push(note(hourly.some(x=>x.status==='diff')?'diff':hourly.some(x=>x.status==='approx')?'approx':'ok','Часы и оплата по тарифу','Проверено строк по тарифу '+rub(s.rate)+' — '+hourly.length+'. Формулы приведены ниже.'));
  for(const [code,key,label] of [['026A','rk','Районный коэффициент'],['027A','sn','Северная надбавка']]) {
    const row=current.find(r=>r.code===code);
    if(known(row?.pct,profile[key])) checks.push(note(row.pct===profile[key]?'ok':'approx',label+' в листке и профиле',num(row.pct)+' % в листке, '+num(profile[key])+' % в профиле. Ставка могла измениться.'));
  }
  if(known(s.rate,profile.rate)) checks.push(note('info','Часовая тарифная ставка','В листке '+rub(s.rate)+', в профиле на этот период '+rub(profile.rate)+'.'));
  if(s.unread) checks.unshift(note('unknown','Часть строк не распознана','Строк без читаемого кода или суммы — '+s.unread+'. Сверьте отчёт с оригиналом.'));
  return {checks,items};
}
