// 2.52 (решения Никиты 02.12.2026): страница подписки «CABINA Плюс» (data/plus.html) вместо магазина персонажей.
// Персонажи и оформление — в подписке, поштучно не продаются; оплата пока не подключена (PAY_LIVE = false).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const overflow = (page) => page.evaluate(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('страница ' + document.documentElement.scrollWidth);
  // картинка шапки нарочно шире шапки (солнце справа от надписи) и обрезана — проверяем текст шапки
  for (const el of document.querySelectorAll('.plus-plan, .plus-feat summary, .plus-pay, .plus-hero-in')) if (el.scrollWidth > el.clientWidth + 1) bad.push(el.className + ' ' + el.scrollWidth + '>' + el.clientWidth);
  return bad;
});

async function plusPage({ width = 390, theme = 'dark', text = 'm' } = {}) {
  const context = await env.browser.newContext({ viewport: { width, height: 844 }, locale: 'ru-RU', serviceWorkers: 'block' });
  await context.addInitScript(([t, x]) => { localStorage.setItem('cabina-theme', t); localStorage.setItem('cabina-text', x); }, [theme, text]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(env.url + 'data/plus.html');
  return { context, page, errors };
}

test('страница Плюса: 4 плитки раскрываются, срок меняет цену на кнопке, без входа просит войти; продавец виден сразу', async () => {
  const { context, page, errors } = await plusPage();
  assert.deepEqual(await page.locator('.plus-feat summary b').allInnerTexts(),
    ['Проверка расчётного листка', 'Расширенная статистика', 'Обучение', 'Премиум-персонажи и оформление']);
  assert.equal(await page.locator('.plus-feat[open]').count(), 0, 'подробности свёрнуты — до оплаты коротко');
  await page.locator('.plus-feat summary', { hasText: 'Премиум-персонажи' }).click();
  const img = page.locator('.plus-feat[open] .plus-shot img.th-dark');
  await img.waitFor();
  assert.ok(await img.evaluate((i) => i.complete && i.naturalWidth > 0), 'картинка загрузилась');
  // сроки
  assert.deepEqual(await page.locator('.plus-plan-price').allInnerTexts(), ['149 ₽', '399 ₽', '699 ₽', '1 190 ₽']);
  assert.equal(await page.locator('input[name=plan]:checked').getAttribute('value'), 'm6');
  assert.match(await page.locator('#plus-pay').innerText(), /Оплатить 699 ₽[\s\S]*6 месяцев/);
  await page.locator('.plus-plan', { hasText: '1 год' }).click();
  await page.waitForFunction(() => /1 190 ₽/.test(document.querySelector('#plus-pay').textContent));
  assert.match(await page.locator('#plus-pay').innerText(), /1 год/);
  assert.ok(await page.locator('.plus-bar').evaluate((b) => getComputedStyle(b).position === 'fixed'), 'кнопка всегда внизу');
  // без входа
  await page.locator('.plus-buy').scrollIntoViewIfNeeded(); // 2.54.5: кнопка оплаты появляется у тарифов
  await page.locator('#plus-pay').click();
  assert.match(await page.locator('#plus-status').innerText(), /войдите в аккаунт CABINA/);
  // для проверки платёжного сервиса: продавец, оферта, возврат, без автопродления
  const all = await page.locator('main').innerText();
  for (const s of ['Григорьев Никита Сергеевич', 'ИНН 291802561037', 'cabina.help@mail.ru', 'Публичная оферта', 'Отказ и возврат', 'без автопродления']) assert.ok(all.includes(s), s);
  assert.deepEqual(errors, []);
  await context.close();
});

test('с аккаунтом кнопка честно говорит, что оплата подключается, и денег не берёт', async () => {
  const { context, page } = await plusPage();
  await page.evaluate(() => localStorage.setItem('cabina-account', JSON.stringify({ access_token: 'x', refresh_token: 'y', expires_at: Date.now() / 1000 + 3600, user: { id: 'u1', email: 'test@example.com' } })));
  await page.reload();
  await page.locator('.plus-buy').scrollIntoViewIfNeeded(); // 2.54.5: кнопка оплаты появляется у тарифов
  await page.locator('#plus-pay').click();
  assert.match(await page.locator('#plus-status').innerText(), /подключается|войдите/);
  await context.close();
});

test('«Ещё» → «CABINA Плюс» ведёт на страницу подписки, «Назад» — обратно в «Ещё»', async () => {
  const { context, page, errors } = await openApp(env);
  await page.locator('.tab[data-tab=extra]').click();
  const row = page.locator('#extra-list > .row[data-key=shop]');
  assert.match(await row.innerText(), /CABINA Плюс/);
  await row.click();
  await page.waitForURL(/\/data\/plus\.html$/);
  await page.locator('.plus-back').click();
  await page.waitForSelector('#extra-list');
  assert.deepEqual(errors, []);
  await context.close();
});

test('редактор персонажа: примерили робота — «Доступно в CABINA Плюс» ведёт на страницу подписки, примерка возвращается', async () => {
  const { context, page, errors } = await openApp(env);
  await page.locator('.tab[data-tab=profile]').click();
  await page.locator('.profile-card [data-act=av-open]').click();
  await page.locator('[data-act=av-chars]').click();
  await page.locator('[data-k=sex][data-v=robot]').click();
  const btn = page.locator('[data-act=av-order]');
  assert.match(await btn.innerText(), /Доступно в CABINA Плюс/);
  assert.match(await page.locator('.av-order-note').innerText(), /Примерять можно сколько угодно/);
  assert.equal(await page.locator('text=/Оформить за/').count(), 0, 'поштучных покупок нет');
  await btn.click();
  await page.waitForURL(/\/data\/plus\.html$/);
  await page.locator('.plus-back').click();
  await page.waitForSelector('#av-stage');
  assert.equal(await page.locator('[data-act=av-order]').count(), 1, 'вернулись в редактор с той же примеркой');
  assert.deepEqual(errors, []);
  await context.close();
});

test('320 px с очень крупным текстом в обеих темах: ничего не вылезает', async () => {
  for (const theme of ['dark', 'light']) {
    const { context, page, errors } = await plusPage({ width: 320, theme, text: 'xl' });
    assert.deepEqual(await overflow(page), [], theme);
    await page.locator('.plus-feat summary').first().click();
    assert.deepEqual(await overflow(page), [], theme + ' раскрыто');
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test('2.52.1: «Публичная оферта» — отдельная страница со сроками и ценами, назад — к Плюсу; 320 px с очень крупным текстом в обеих темах', async () => {
  for (const theme of ['dark', 'light']) {
    const { context, page, errors } = await plusPage({ width: 320, theme, text: 'xl' });
    await page.locator('a#terms').click();
    await page.waitForURL(/\/data\/oferta\.html$/);
    const text = await page.locator('main').innerText();
    for (const s of ['Публичная оферта на подписку CABINA Плюс', '149 ₽', '399 ₽', '699 ₽', '1 190 ₽', 'ЮKassa', 'не продлевается сама', 'Григорьев Никита Сергеевич']) assert.ok(text.includes(s), s);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), theme + ': без прокрутки вбок');
    assert.ok(await page.evaluate(() => getComputedStyle(document.body).backgroundColor !== 'rgba(0, 0, 0, 0)' || getComputedStyle(document.documentElement).backgroundColor !== 'rgba(0, 0, 0, 0)'), 'фон темы');
    await page.locator('a[href="shop-privacy.html"]').click();
    await page.waitForURL(/shop-privacy\.html$/);
    assert.match(await page.locator('#policy').innerText(), /ЮKassa/);
    await page.goBack();
    await page.locator('a[href="plus.html"]').click();
    await page.waitForURL(/\/data\/plus\.html$/);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
