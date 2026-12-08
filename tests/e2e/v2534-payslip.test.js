// 2.53.4 (Никита 08.12.2026): «на руки» с авансом и зарплатой 881A, «Вопросы расчётчику» с пунктом закона,
// «Мои листки» — только в телефоне. Листок выдуманный.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startEnv,openApp,seed} from './helpers.js';

const LINES=[
  'Расчетный листок за ноябрь месяц 2026 года','Оклад/Тариф 100,00','Норма часов(по закону) 10,00',
  'ноябрь Оплата 004L 10,00/ 1.000,00 ноябрь ПлановыйАванс 880A 1.000,00',
  'ноябрь Сверх 072L 4,00/ 400,00 ноябрь РазовВыплатБанк 8816 9,00',
  'ноябрь Доплата 073L 2,00/ 100,00 ноябрь РазовВыплатБанк 881A 709,02',
  'ноябрь Доплата 073M 2,00/ 200,00 ноябрь Удержанный 883A 390,00',
  'ноябрь Ночные 023L 4,00/ 40,00 160,00 ноябрь Профсоюз 902A 19,98',
  'ноябрь ДоплСверхНоч 023Q 80,00','ноябрь Вредность 057L 14,00/ 68,00','ноябрь Наём 349P 1.000,00','ноябрь Проценты 401A 10,00',
  'октябрь ДоплСверхНоч 023O 20,00','октябрь ДоплСверхНоч 023Q -40,00',
  'Всего начислено 2.998,00','Всего отработано часов за месяц 14,00','Всего удержано и перечислено 2.128,00',
  'К выплате через кассу 0,00','К перечислению через банк 870,00'];
const overflow=page=>page.evaluate(()=>{
  const bad=[];
  if(document.documentElement.scrollWidth>innerWidth+1) bad.push('страница '+document.documentElement.scrollWidth);
  for(const el of document.querySelectorAll('.ps-verdict, .ps-part, .ps-totals div, .ps-group > summary, .ps-row'))
    if(el.scrollWidth>el.clientWidth+1) bad.push(el.className+' '+el.scrollWidth+'>'+el.clientWidth);
  return bad;
});

test('на руки, вопросы расчётчику, мои листки',{timeout:240000},async()=>{
  const env=await startEnv();
  try {
    const doc=await env.browser.newPage();await doc.setContent(LINES.map(l=>'<p>'+l+'</p>').join(''));const pdf=await doc.pdf();await doc.close();
    for(const [width,text,theme] of [[390,'m','dark'],[320,'xl','light']]){
      const {page}=await openApp(env);
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.setViewportSize({width,height:820});
      await seed(page,{settings:{theme,textSize:text}});
      await page.evaluate(([t,x])=>{document.documentElement.dataset.theme=t;document.documentElement.dataset.text=x;},[theme,text]);
      await page.locator('.tab[data-tab=extra]').click();
      await page.locator('button[data-page=payslip]').click();
      assert.equal(await page.locator('#ps-saved').count(),0,'пока листков нет — блока нет');
      await page.locator('#ps-files').setInputFiles({name:'nov.pdf',mimeType:'application/pdf',buffer:pdf});
      await page.waitForSelector('#ps-details [data-verdict]',{timeout:60000});
      const report=page.locator('#ps-details');
      assert.match(await report.locator('.ps-totals').innerText(),/НДФЛ и взносы[\s\S]*409,98[\s\S]*На руки[\s\S]*2\s588,02/);
      const pay=await report.locator('[data-payout]').innerText();
      assert.match(pay,/Аванс[\s\S]*1\s000,00[\s\S]*Зарплата[\s\S]*709,02/);
      assert.match(pay,/Проценты за задержку выплаты[\s\S]*9,00/);
      assert.match(pay,/Ещё должны перечислить через банк[\s\S]*наём жилья[\s\S]*870,00/);assert.match(pay,/Уже перечислено[\s\S]*1\s718,02/);
      assert.match(await report.locator('[data-verdict]').innerText(),/вопрос расчётчику/i);
      const ask=report.locator('details[data-ps-group=ask]');
      assert.equal(await ask.getAttribute('open'),'');
      assert.match(await ask.innerText(),/Перерасчёт за октябрь[\s\S]*Сняли 20,00/);
      await report.locator('details[data-ps-group=ok] summary').click();
      assert.match(await report.locator('details[data-ps-group=ok]').innerText(),/ст\. 147/);
      assert.deepEqual(await overflow(page),[],width+' '+text+' '+theme);
      if(process.env.CABINA_SHOTS) await page.screenshot({path:process.env.CABINA_SHOTS+'/v2534-'+theme+'-'+width+'.png',fullPage:true});
      assert.match(await report.innerText(),/сохранён только в этом телефоне/);

      await page.locator('[data-act=ps-clear]').click();
      const saved=page.locator('#ps-saved');
      assert.match(await saved.innerText(),/Ноябрь 2026[\s\S]*2\s588,02/);
      await page.reload();await page.waitForSelector('.tab[data-tab=extra]');
      await page.locator('.tab[data-tab=extra]').click();await page.locator('button[data-page=payslip]').click();
      await saved.locator('[data-act=ps-open]').click();
      await page.waitForSelector('#ps-details [data-payout]');
      await page.locator('[data-act=ps-forget]').click();
      await page.locator('.dialog [data-act=yes]').click();
      await page.waitForSelector('#ps-details',{state:'detached'});
      assert.equal(await page.locator('#ps-saved').count(),0);
      assert.deepEqual(errors,[]);
      await page.close();
    }
  } finally {await env.stop();}
});
