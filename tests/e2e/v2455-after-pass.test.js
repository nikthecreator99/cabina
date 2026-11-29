// Браузерные проверки CABINA 2.45.5 (просьба Никиты 29.11.2026): приехали пассажиром и на другой локомотив не пересели —
// время от прибытия пассажиром до окончания работы считается ожиданием следования. В форме поездки — строка с объяснением,
// на 320 px с очень крупным текстом и в обеих темах. Данные выдуманные. Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const sheet = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png` }); };

// 12 ч на локомотиве, час ожидания, 2 ч пассажиром, полчаса до сдачи
const TRIP = { id: 't1', routeLabel: 'Сосновка → Ольховка', start: '2026-10-14T06:00', end: '2026-10-14T21:30', restType: 'turnaround',
  waiting: [{ id: 'w1', start: '2026-10-14T18:00', end: '2026-10-14T19:00' }],
  passenger: [{ id: 'p1', start: '2026-10-14T19:00', end: '2026-10-14T21:00' }] };
const FIRST = { id: 't2', routeLabel: 'Ольховка → Сосновка', start: '2026-10-16T06:00', end: '2026-10-16T18:00', restType: 'turnaround',
  passenger: [{ id: 'p2', start: '2026-10-16T06:00', end: '2026-10-16T08:00' }] };

for (const theme of ['dark', 'light']) {
  for (const size of ['m', 'xl']) {
    test(`ожидание после приезда пассажиром: ${theme}, текст ${size}`, async () => {
      const { context, page, errors } = await openApp(env);
      await seed(page, { trips: [TRIP, FIRST], settings: { theme, textSize: size } });
      await page.reload(); await page.waitForSelector('.screen');
      for (const wd of [390, 320]) {
        await page.setViewportSize({ width: wd, height: 800 });
        await page.locator('[data-act=trip][data-id=t1]').first().click();
        const row = sheet(page).locator('#tf-after-pass');
        await row.waitFor();
        const calc = await sheet(page).locator('.calc').first().innerText();
        assert.match(calc, /ожидание следования\s+1 ч 30/i, calc);
        await row.scrollIntoViewIfNeeded();
        assert.ok(await fits(page), `без прокрутки вбок: ${theme} ${size} ${wd}`);
        await shot(page, `after-pass-${theme}-${size}-${wd}`);
        await sheet(page).locator('button[data-close]').first().click();
        await page.waitForFunction(() => !document.querySelector('#layers .layer:not(.closing)'));
        // ехали пассажиром на явку — хвост это работа, строки нет
        await page.locator('[data-act=trip][data-id=t2]').first().click();
        await sheet(page).locator('.calc').first().waitFor();
        assert.equal(await sheet(page).locator('#tf-after-pass').count(), 0);
        assert.doesNotMatch(await sheet(page).locator('.calc').first().innerText(), /ожидание следования/i);
        await sheet(page).locator('button[data-close]').first().click();
        await page.waitForFunction(() => !document.querySelector('#layers .layer:not(.closing)'));
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}
