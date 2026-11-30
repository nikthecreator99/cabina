// Браузерные проверки CABINA 2.49.1 (просьбы Никиты 29.11.2026): «обратно» — участок сразу в поле и ✓ рядом
// (в том числе когда участка в эту сторону ещё нет и у законченной поездки без участка), шаг «Ставка» в «Быстром старте»,
// профиль гостя, «На экран „Домой“» на 320 px. 320 px с очень крупным текстом, обе темы. Данные выдуманные; «сейчас» — 20.10.2026 12:00.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, text, waitNoLayers } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const layerFits = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('#layers .layer')].at(-1); const s = l?.querySelector('.sheet-body, .dialog') || l; return !s || s.scrollWidth <= s.clientWidth + 1; });
const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.waitForTimeout(600), await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png` }); };
const store = (page) => page.evaluate(async () => { const s = (await import('./js/store.js')).S; return { routes: s.routes.map((r) => ({ id: r.id, from: r.from, to: r.to })), trips: s.trips.map((t) => ({ id: t.id, routeId: t.routeId, routeLabel: t.routeLabel })) }; });

test('«обратно»: своего участка в эту сторону нет — в поле «Б → А», участок создаётся только при сохранении', async () => {
  const { context, page, errors } = await openApp(env);
  // приехали в Ольховку по поездке без сохранённого участка (например, из таблицы)
  await seed(page, { trips: [{ id: 'a', routeLabel: 'Сосновка → Ольховка', start: '2026-10-19T22:00', end: '2026-10-20T04:00', restType: 'turnaround' }] });
  await page.reload(); await page.waitForSelector('.screen');
  await page.locator('[data-act=add-trip]').first().click();
  const f = top(page); await f.locator('#tf-sd').waitFor();
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  assert.equal(await f.locator('#tf-back-ok').count(), 1);
  assert.equal((await store(page)).routes.length, 0, 'заранее ничего не пишем');
  // закрыли без сохранения — участок не появился
  await f.locator('button[data-close]').first().click();
  await waitNoLayers(page);
  assert.equal((await store(page)).routes.length, 0);
  // сохранили, не нажимая ✓, — участок создан, поездка на нём
  await page.locator('[data-act=add-trip]').first().click();
  const g = top(page); await g.locator('#tf-sd').waitFor();
  await g.locator('#tf-st').fill('11:00');
  await g.locator('[data-act=save-trip]').click();
  await waitNoLayers(page);
  const s = await store(page);
  assert.equal(s.routes.length, 1);
  assert.deepEqual({ from: s.routes[0].from, to: s.routes[0].to }, { from: 'Ольховка', to: 'Сосновка' });
  assert.equal(s.trips.find((t) => t.id !== 'a').routeId, s.routes[0].id);
  assert.deepEqual(errors, []);
  await context.close();
});

test('«обратно» у законченной поездки без участка — только показан, войдёт по ✓', async () => {
  const { context, page, errors } = await openApp(env);
  await seed(page, {
    routes: [{ id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 120 }],
    trips: [
      { id: 'a', routeId: 'r1', start: '2026-10-18T22:00', end: '2026-10-19T04:00', restType: 'turnaround' },
      { id: 'b', routeId: null, start: '2026-10-19T14:00', end: '2026-10-19T20:00', restType: 'home', homeChoice: 'queue' },
    ],
  });
  await page.reload(); await page.waitForSelector('.screen');
  await page.locator('.trip[data-id=b]').click();
  const f = top(page); await f.locator('#tf-sd').waitFor();
  assert.match(await f.locator('#tf-route-label').innerText(), /Обратно: Ольховка → Сосновка\?/);
  assert.match(await f.locator('#tf-route-why').innerText(), /нажмите ✓/);
  await f.locator('#tf-back-ok').click();
  await f.locator('#tf-back-ok').waitFor({ state: 'detached' });
  assert.match(await f.locator('#tf-route-label').innerText(), /^Ольховка → Сосновка/);
  await f.locator('[data-act=save-trip]').click();
  await waitNoLayers(page);
  assert.equal((await store(page)).trips.find((t) => t.id === 'b').routeId, 'r1');
  assert.deepEqual(errors, []);
  await context.close();
});

for (const [theme, size, wd] of [['dark', 'm', 390], ['light', 'xl', 320]]) {
  test(`шаг «Ставка», профиль гостя, «обратно» и «На экран „Домой“» — ${theme}, ${wd} px, текст ${size}`, async () => {
    const { context, page, errors } = await openApp(env, { guest: true });
    await seed(page, { routes: [{ id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 120 }], trips: [{ id: 'd', routeId: 'r1', start: '2026-10-19T22:00', end: '2026-10-20T04:00', restType: 'turnaround' }], settings: { theme, textSize: size } });
    await page.evaluate(() => localStorage.setItem('cabina-start', '{"auto":true}'));
    await page.reload(); await page.waitForSelector('#wl-card');
    await page.setViewportSize({ width: wd, height: 760 });
    // «Ставка»: крупная мысль, картинка, большая кнопка, «Позже» — ссылкой
    await page.locator('#wl-card [data-step=rate]').click();
    const q = page.locator('#wl-qs[data-step=rate]'); await q.waitFor();
    assert.match(await q.innerText(), /Чтобы CABINA считала заработок[\s\S]*Прикрепите расчётный листок[\s\S]*сервисного портала[\s\S]*найдёт сама[\s\S]*в телефоне и никуда не уходит/);
    assert.equal(await q.locator('.wl-slip').isVisible(), true);
    assert.ok((await q.locator('#qs-slip-btn').boundingBox()).height >= 54, 'большая кнопка');
    assert.ok(await layerFits(page));
    await shot(page, `v2491-rate-${theme}-${wd}`);
    await q.locator('button[data-close]').click(); await waitNoLayers(page);
    // «обратно»
    await page.locator('[data-act=add-trip]').first().click();
    const f = top(page); await f.locator('#tf-back-ok').waitFor(); await page.waitForTimeout(450);
    const pick = await f.locator('#tf-route').boundingBox(); const ok = await f.locator('#tf-back-ok').boundingBox();
    assert.ok(Math.abs(pick.y - ok.y) < 2 && ok.x > pick.x + pick.width - 1, '✓ — рядом с полем, справа');
    assert.ok(await layerFits(page));
    await f.locator('#tf-route').scrollIntoViewIfNeeded();
    await shot(page, `v2491-back-${theme}-${wd}`);
    await f.locator('button[data-close]').first().click(); await waitNoLayers(page);
    // профиль гостя
    await page.locator('.tab[data-tab=profile]').click();
    await page.waitForSelector('#gp-perks');
    assert.equal(await page.locator('#gp-perks .gp-soon').count(), 4);
    assert.ok(await fits(page));
    await shot(page, `v2491-guest-${theme}-${wd}`);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('«На экран „Домой“» на 320 px с очень крупным текстом: всё помещается, метки не налезают', async () => {
  const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
  const context = await env.browser.newContext({ viewport: { width: 320, height: 548 }, isMobile: true, hasTouch: true, locale: 'ru-RU', userAgent: UA, serviceWorkers: 'block' });
  await context.addInitScript(() => { try { localStorage.setItem('cabina-tours-off', '1'); localStorage.setItem('cabina-text', 'xl'); } catch {} });
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(env.url);
  await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).click();
  await page.waitForSelector('.ig[data-mode=more]');
  await page.evaluate(() => document.querySelector('.ig').classList.add('all')); // 2.50.1: шаги появляются по очереди — здесь все сразу
  await page.waitForTimeout(700);
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ig-card, .ig-chip')].map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
  for (const b of boxes) assert.ok(b.l >= 0 && b.r <= 320 + 1 && b.t >= 0 && b.b <= 548 + 1, JSON.stringify(b));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i]; const c = boxes[j];
    const cross = a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b;
    assert.ok(!cross, `метки ${i} и ${j} налезают`);
  }
  await shot(page, 'v2491-install-320');
  assert.deepEqual(errors, []);
  await context.close();
});
