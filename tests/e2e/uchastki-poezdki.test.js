// Поездка из нескольких участков («Как ехали», выбор Никиты 09.12.2026): грузовым Няндома → Пукса, отцепились,
// резервом назад до Ивакши, развернулись, резервом на Обозерскую — на одном локомотиве.
// Данные выдуманные (станции — только для примера). «Сейчас» — 20.10.2026 12:00 (helpers.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, text, waitNoLayers, closeTop } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const ROUTES = [{ id: 'no', from: 'Няндома', to: 'Обозерская', stations: ['Ивакша', 'Пукса'], distanceKm: 210, weightNorm: 6000, createdAt: 1 }];
const PAY = { main: { rates: [{ from: null, rate: 300 }] } };
const top = (page) => page.locator('.layer').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const tripOf = (page, id) => page.evaluate(async (id) => { const t = (await import('./js/store.js')).S.trips.find((x) => x.id === id); return JSON.parse(JSON.stringify(t)); }, id);
const stations = async (page, from, to) => {
  const pick = top(page);
  await pick.locator('.st-btn', { hasText: from }).click();
  await pick.locator('.st-btn', { hasText: to }).click();
  await page.waitForFunction(() => document.querySelectorAll('#layers .layer:not(.closing)').length === 1);
};

test('грузовой → резерв → резерв на одном локомотиве: «Обратно» кнопкой, вид списком, без веса у резерва, время через полночь', async () => {
  const { context, page, errors } = await openApp(env);
  await seed(page, { routes: ROUTES, settings: { pay: PAY },
    trips: [{ id: 'n', routeId: 'no', stFrom: 'Няндома', stTo: 'Пукса', routeLabel: 'Няндома → Пукса', start: '2026-10-14T18:10', end: '2026-10-15T05:40', locoType: '2ЭС5К', locoNumber: '123', kind: 'freight', weight: 6200, restType: 'turnaround' }] });
  await page.locator('.trip[data-id=n]').click();
  const f = top(page);
  // «Добавить участок» — внизу, под весом и осями
  const add = f.locator('section[aria-label="Локомотив и поезд"] #tf-train-field ~ #tf-add-leg');
  assert.match(await add.innerText(), /Добавить участок/);
  await add.click();
  const c2 = f.locator('#tf-legs .leg').nth(0);
  // 11.12.2026 (Никита): обратный сам не подставляется — участок пустой, под полем кнопка «Обратно»
  assert.doesNotMatch(await c2.locator('[data-leg-route]').innerText(), /Пукса → Няндома/);
  assert.match(await c2.innerText(), /Участок 2[\s\S]*Обратно: Пукса → Няндома[\s\S]*Локомотив тот же · 2ЭС5К №123/);
  await c2.locator('[data-lrev]').click();
  assert.match(await c2.locator('[data-leg-route]').innerText(), /Пукса → Няндома/);
  assert.match(await c2.locator('[data-act=leg-kind]').innerText(), /Грузовой/, 'вид — как у прошлого');
  assert.equal(await c2.locator('[data-lkchoice]').count(), 0, 'список вида свёрнут');
  // поправили «куда»: Пукса → Ивакша, резерв — веса и длины нет
  await c2.locator('[data-act=leg-route]').click();
  await stations(page, 'Пукса', 'Ивакша');
  assert.match(await c2.locator('[data-leg-route]').innerText(), /Пукса → Ивакша/);
  assert.equal(await c2.locator('[data-lf=weight]').count(), 1);
  // вид движения — выпадающим списком, как у участка 1 (Никита 09.12.2026)
  await c2.locator('[data-act=leg-kind]').click();
  assert.equal(await c2.locator('[data-act=leg-kind]').getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await c2.locator('[data-lkchoice]').evaluateAll((b) => b.map((x) => x.dataset.lkchoice)), ['freight', 'freight-solo', 'passenger', 'passenger-solo', 'reserve', 'shunt', 'shunt-solo']);
  await c2.locator('[data-lkchoice=reserve]').click();
  assert.equal(await c2.locator('[data-lkchoice]').count(), 0, 'выбрали — список закрылся');
  assert.match(await c2.locator('[data-act=leg-kind]').innerText(), /Резерв/);
  assert.equal(await c2.locator('[data-lf=weight]').count(), 0, 'у резерва вес не спрашиваем');
  await c2.locator('[data-lf=st]').fill('23:20');
  // участок 3: обратный к участку 2, резерв — как у прошлого; поехали после полуночи — дата сама следующая
  await add.click();
  const c3 = f.locator('#tf-legs .leg').nth(1);
  assert.match(await c3.innerText(), /Участок 3[\s\S]*Обратно: Ивакша → Пукса/);
  await c3.locator('[data-lrev]').click();
  assert.match(await c3.locator('[data-act=leg-kind]').innerText(), /Резерв/);
  await c3.locator('[data-act=leg-route]').click();
  await stations(page, 'Ивакша', 'Обозерская');
  await c3.locator('[data-lf=st]').fill('01:30');
  assert.match(await c3.locator('[data-leg-when]').innerText(), /Время отправления · 15 окт/);
  assert.equal(await f.locator('#tf-lt-cap').innerText(), 'Тип локомотива', 'локомотив один — подписи без «на участке 1»');
  assert.match(await text(f, '#tf-calc'), /Рабочее время\s+11 ч 30 мин/);
  await f.locator('[data-act=save-trip]').click();
  await waitNoLayers(page);
  const t = await tripOf(page, 'n');
  assert.deepEqual(t.legs.map((l) => [l.start, l.kind, l.locoType, l.locoNumber, l.stFrom, l.stTo, l.weight]), [
    ['2026-10-14T23:20', 'reserve', '2ЭС5К', '123', 'Пукса', 'Ивакша', null],
    ['2026-10-15T01:30', 'reserve', '2ЭС5К', '123', 'Ивакша', 'Обозерская', null],
  ]);
  // главная: весь путь
  assert.match(await page.locator('.trip[data-id=n]').innerText(), /Няндома → Пукса → Ивакша → Обозерская/);
  // открыли снова — «Локомотив тот же», «Сменили» — свои поля, «Нет, тот же» — обратно
  await page.locator('.trip[data-id=n]').click();
  const f2 = top(page);
  const d2 = f2.locator('#tf-legs .leg').nth(0);
  assert.match(await d2.innerText(), /Локомотив тот же · 2ЭС5К №123/);
  await d2.locator('[data-act=leg-own]').click();
  assert.equal(await d2.locator('[data-lf=locoType]').inputValue(), '');
  assert.equal(await f2.locator('#tf-lt-cap').innerText(), 'Тип локомотива на участке 1');
  await d2.locator('[data-act=leg-same]').click();
  assert.match(await d2.innerText(), /Локомотив тот же/);
  // поменяли локомотив участка 1 — «тот же» у следующих меняется вместе с ним
  await f2.locator('#tf-ln').fill('124');
  assert.match(await f2.locator('#tf-legs .leg').nth(1).innerText(), /Локомотив тот же · 2ЭС5К №124/);
  await f2.locator('[data-act=save-trip]').click();
  await waitNoLayers(page);
  assert.deepEqual((await tripOf(page, 'n')).legs.map((l) => l.locoNumber), ['124', '124']);
  assert.deepEqual(errors, []);
  await context.close();
});

test('у резерва участка 1 веса нет; в одно лицо из списка; 320 px, обе темы, крупный текст — ничего не вылезает', async () => {
  for (const theme of ['light', 'dark']) {
    const { context, page, errors } = await openApp(env);
    await page.setViewportSize({ width: 320, height: 700 });
    await seed(page, { routes: ROUTES, settings: { pay: PAY, theme, textSize: 'xl' },
      trips: [{ id: 'r', routeId: 'no', start: '2026-10-14T05:00', end: '2026-10-14T15:00', locoType: '2ЭС5К', locoNumber: '123', kind: 'reserve', restType: 'turnaround',
        legs: [{ id: 'l', start: '2026-10-14T09:00', routeId: 'no', stFrom: 'Обозерская', stTo: 'Няндома', kind: 'freight', locoType: '2ЭС5К', locoNumber: '123', weight: 5800 }] }] });
    await page.evaluate((t) => { localStorage.setItem('cabina-theme', t); localStorage.setItem('cabina-text', 'xl'); }, theme);
    await page.reload(); await page.waitForSelector('.screen');
    await page.locator('.trip[data-id=r]').click();
    const f = top(page);
    await f.locator('#tf-legs .leg').waitFor();
    assert.equal(await f.locator('#tf-train-field').isHidden(), true, 'резерв на участке 1 — поезда нет');
    const c = f.locator('#tf-legs .leg');
    assert.equal(await c.locator('[data-lf=weight]').inputValue(), '5800');
    await c.locator('[data-act=leg-kind]').click();
    await c.locator('[data-lkchoice=freight-solo]').click();
    assert.match(await c.locator('[data-act=leg-kind]').innerText(), /Грузовой \(в одно лицо\)/);
    await c.locator('[data-act=leg-kind]').click();
    assert.ok(await fits(page));
    const over = await f.evaluate((el) => [...el.querySelectorAll('section *, #tf-legs *')].filter((x) => !x.closest('.quick > *') && x.getBoundingClientRect().right > window.innerWidth + 0.5).length);
    assert.equal(over, 0, 'ничего не вылезает за край');
    if (process.env.CABINA_SHOTS) {
      await c.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.CABINA_SHOTS}/uchastki-${theme}-320-xl.png` });
    }
    await closeTop(page);
    assert.deepEqual(errors, []);
    await context.close();
  }
});
