// Браузерные проверки CABINA 2.55.1: норма по пятидневке у всех (решение Никиты 12.12.2026),
// шестидневка — по выбору в «Ставках и надбавках» и в «Календаре и часовом поясе». Все данные — выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, text, openSettings } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const DEC12 = '2026-12-12T10:00:00+03:00';
const shots = process.env.CABINA_SHOTS;

async function tariffs(page) {
  await page.locator('.tab[data-tab=home]').click();
  await page.locator('.home-head [data-page=work]').click();
  await page.locator('.screen [data-act=go][data-page=tariffs]').click();
  await page.waitForSelector('#tr-week');
}

test('новый человек: декабрь 2026 — 176 ч (пятидневка), выбор в «Ставках» и в «Календаре» — один и тот же', async () => {
  const { context, page, errors } = await openApp(env, { now: DEC12 });
  assert.match(await text(page, '#hero-norm'), /^Норма: 176 ч/);
  await tariffs(page);
  assert.equal(await page.locator('#tr-week [aria-pressed=true]').innerText(), 'Пятидневка');
  assert.match(await text(page, '#tr-week'), /В декабре — 176 ч\. [\s\S]*Так считает расчётный листок/);
  await page.locator('#tr-week [data-act=norm-week][data-v="6"]').click();
  await page.waitForFunction(() => document.querySelector('#tr-week [aria-pressed=true]')?.textContent === 'Шестидневка');
  assert.match(await text(page, '#tr-week'), /В декабре — 174 ч\. [\s\S]*суббота 5 ч/);
  await openSettings(page, 'set-time');
  assert.equal(await page.locator('#week-seg [aria-pressed=true]').innerText(), 'Шестидневка', 'тот же выбор');
  assert.doesNotMatch(await text(page, '#week-hint'), /Выберите «Шестидневка»/);
  // выбор шестидневки сохраняется после перезапуска — переход на пятидневку был один раз
  await page.reload(); await page.waitForSelector('.hero');
  assert.match(await text(page, '#hero-norm'), /^Норма: 174 ч/);
  await openSettings(page, 'set-time');
  await page.locator('#week-seg [data-act=norm-week][data-v="5"]').click();
  await page.waitForFunction(() => document.querySelector('#week-seg [aria-pressed=true]')?.textContent === 'Пятидневка');
  await page.reload(); await page.waitForSelector('.hero');
  assert.match(await text(page, '#hero-norm'), /^Норма: 176 ч/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('у кого настройки до 2.55.1 (шестидневка) — один раз пятидневка, поездки и ставки на месте', async () => {
  const { context, page, errors } = await openApp(env, { now: DEC12 });
  await seed(page, { trips: [{ id: 't1', start: '2026-12-01T08:00', end: '2026-12-01T18:00' }] });
  await page.evaluate(async () => {
    const db = await import('./js/db.js');
    // как сохраняла 2.54: normWeek 6 было по умолчанию и записывалось вместе с остальными настройками, отметки week5 нет
    await db.put('meta', { id: 'settings', theme: 'dark', tz: 'Europe/Moscow', normWeek: 6, minRest: 240, pay: { main: { rates: [{ from: '', rate: 300 }] } } });
  });
  await page.reload(); await page.waitForSelector('.hero');
  assert.match(await text(page, '#hero-norm'), /^Норма: 176 ч/);
  const saved = await page.evaluate(async () => (await import('./js/db.js')).get('meta', 'settings'));
  assert.equal(saved.normWeek, 5);
  assert.equal(saved.week5, 1);
  assert.equal(saved.minRest, 240, 'остальные настройки не тронуты');
  assert.equal(saved.pay.main.rates[0].rate, 300);
  assert.equal(await page.evaluate(async () => (await import('./js/db.js')).getAll('trips').then((t) => t.length)), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('переключатель в «Ставках»: 320 px с очень крупным текстом и 390 px, обе темы', async () => {
  for (const [w, theme, textSize] of [[320, 'light', 'xl'], [390, 'dark', 'm'], [320, 'dark', 'xl'], [390, 'light', 'm']]) {
    const { context, page, errors } = await openApp(env, { now: DEC12 });
    await seed(page, { settings: { theme, textSize } });
    await page.setViewportSize({ width: w, height: 760 });
    await page.reload(); await page.waitForSelector('.hero');
    if (shots) await page.screenshot({ path: `${shots}/glavnaya-${theme}-${w}${textSize === 'xl' ? '-krupnyj' : ''}.png` });
    await tariffs(page);
    const box = await page.locator('#tr-week-seg').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= w, `влезает в ${w} px`);
    for (const b of await page.locator('#tr-week-seg button').all()) {
      const ok = await b.evaluate((el) => el.scrollWidth <= el.clientWidth + 1);
      assert.ok(ok, 'надпись не обрезана');
    }
    if (shots) {
      await page.locator('#tr-week').scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${shots}/stavki-${theme}-${w}${textSize === 'xl' ? '-krupnyj' : ''}.png` });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
});
