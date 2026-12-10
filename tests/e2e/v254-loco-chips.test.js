// Главная: тот же локомотив грузом и резервом — у каждого значка мелко вид движения (просьба Никиты 08.12.2026).
// Данные выдуманные. Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const ROUTES = [{ id: 'ab', from: 'Сосновка', to: 'Ольховка', distanceKm: 120, createdAt: 1 }];
const TRIPS = [
  { id: 'mix', routeId: 'ab', start: '2026-10-18T05:00', end: '2026-10-18T15:00', locoType: '2ЭС5К', locoNumber: '355', kind: 'freight',
    legs: [{ id: 'l1', start: '2026-10-18T10:00', routeId: 'ab', stFrom: 'Ольховка', stTo: 'Сосновка', locoType: '2ЭС5К', locoNumber: '355', kind: 'reserve' }] },
  { id: 'same', routeId: 'ab', start: '2026-10-15T05:00', end: '2026-10-15T15:00', locoType: 'ВЛ80С', locoNumber: '1024', kind: 'freight',
    legs: [{ id: 'l2', start: '2026-10-15T10:00', locoType: 'ВЛ80С', locoNumber: '1024' }] },
];
const chips = (page, id) => page.locator(`.trip[data-id=${id}] .chip.loco`).allInnerTexts();

for (const theme of ['dark', 'light']) {
  for (const size of ['m', 'xl']) {
    test(`главная: локомотивы с видом движения — ${theme}, текст ${size}, 390 и 320 px`, async () => {
      const { context, page, errors } = await openApp(env);
      await seed(page, { routes: ROUTES, trips: TRIPS, settings: { theme, textSize: size } });
      await page.reload(); await page.waitForSelector('.trip[data-id=mix]');
      for (const wd of [390, 320]) {
        await page.setViewportSize({ width: wd, height: 844 });
        const mix = (await chips(page, 'mix')).map((s) => s.replace(/\s+/g, ' ').trim());
        assert.deepEqual(mix, ['2ЭС5К №355 груз', '2ЭС5К №355 резерв']);
        assert.deepEqual((await chips(page, 'same')).map((s) => s.trim()), ['ВЛ80С №1024'], 'тот же локомотив и вид — один значок');
        // значки не обрезаны
        const cut = await page.locator('.trip[data-id=mix] .chip.loco').evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth + 1));
        assert.equal(cut, false, `${wd}px: значок обрезан`);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
        if (process.env.CABINA_SHOTS) {
          await page.locator('.trip[data-id=mix]').scrollIntoViewIfNeeded(); await page.waitForTimeout(700);
          await page.locator('.trip[data-id=mix]').screenshot({ path: `${process.env.CABINA_SHOTS}/loco-${theme}-${size}-${wd}.png` });
        }
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}
