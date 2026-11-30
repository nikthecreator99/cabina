import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, waitNoLayers } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

test('Safari: подсказка по панели и начало работы без регистрации', async () => {
  const { context, page } = await openApp(env, { onboard:false, guest:true,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1' });
  // 2.50.1: сначала мини-анимация «иконка CABINA появляется на телефоне»
  await page.waitForSelector('.igi .igi-phone .igi-slot .igi-app');
  await page.getByRole('button',{name:'Добавить на экран «Домой»'}).click();
  // 2.49.1: стрелки к кнопкам Safari — ⋯ справа внизу, «Поделиться» в меню, «Добавить на экран „Домой“» вверху
  await page.waitForSelector('.ig[data-mode=more]');
  const ig = await page.locator('.ig').innerText();
  for (const re of [/1\s*Нажмите/, /2\s*Поделиться/, /3\s*Пролистайте вниз и нажмите «Добавить на экран „Домой“»/]) assert.match(ig, re);
  const arrow = await page.locator('.ig-at-br .ig-arrow').boundingBox();
  assert.ok(Math.abs(390 - (arrow.x + arrow.width / 2) - 58) < 6, 'стрелка над «⋯» — около 58 px от правого края');
  assert.ok(arrow.y + arrow.height > 844 - 8, 'стрелка у нижнего края страницы');
  await page.getByRole('button',{name:'Внизу нет «⋯»?'}).click();
  await page.waitForSelector('.ig[data-mode=share]');
  const mid = await page.locator('.ig-at-bc .ig-arrow').boundingBox();
  assert.ok(Math.abs(mid.x + mid.width / 2 - 195) < 4, 'классическая панель — «Поделиться» посередине');
  await page.getByRole('button',{name:'Внизу есть «⋯»?'}).click();
  await page.waitForSelector('.ig[data-mode=more]');
  await page.locator('.ig [data-first=close]').click();
  // 2.49: дальше — «Свой машинист»
  await page.waitForSelector('#wl[data-step=me]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');
  await page.getByRole('button',{name:'Начать без аккаунта'}).click();
  await page.waitForSelector('#wl-qs');
  await page.locator('#wl-qs [data-close]').click();
  await waitNoLayers(page);
  await page.reload();
  await page.waitForSelector('.home-screen');
  assert.equal(await page.locator('[data-first]').count(),0);
  assert.equal(await page.locator('#wl').count(),0);
  await context.close();
});

test('Android: после системной установки — «Свой машинист» и регистрация', async () => {
  const { context, page } = await openApp(env,{onboard:false,guest:true,userAgent:'Android Chrome/143.0 Mobile Safari/537.36'});
  await page.evaluate(() => {
    const event=new Event('beforeinstallprompt',{cancelable:true});
    event.prompt=async()=>{document.body.dataset.installRequested='yes';};
    event.userChoice=Promise.resolve({outcome:'accepted'});
    window.dispatchEvent(event);
  });
  await page.getByRole('button',{name:'Добавить на экран «Домой»'}).click();
  assert.equal(await page.locator('body').getAttribute('data-install-requested'),'yes');
  await page.waitForSelector('#wl[data-step=me]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=avatar]');
  await page.locator('[data-wl=next]').click();
  await page.waitForSelector('#wl[data-step=account]');
  await page.getByRole('button',{name:'Создать аккаунт'}).click();
  await page.waitForSelector('[data-page="account"] input[type=email]');
  await context.close();
});

test('пометка демо помещается в широком окне и остаётся внутри сканера на узком', async () => {
  const {context,page}=await openApp(env);
  await page.getByRole('button',{name:'Добавить поездку',exact:true}).click();
  for(const width of [320,430]){
    await page.setViewportSize({width,height:820});
    const scan=page.locator('[data-act=tf-scan]');
    const fits=await scan.evaluate(el=>el.scrollWidth<=el.clientWidth+1);
    assert.ok(fits);
    assert.equal(await scan.locator('.scan-demo').isVisible(),width===430);
  }
  await page.setViewportSize({width:320,height:820});
  await page.locator('[data-act=tf-scan]').click();
  await page.getByRole('dialog',{name:'По фото маршрута · демо'}).waitFor();
  await context.close();
});
