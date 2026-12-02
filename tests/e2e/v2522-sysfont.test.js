// Браузерные проверки CABINA 2.52.2 (фото Никиты 02.12.2026 с Android: с крупным шрифтом телефона время поездки
// налезало на часы, месяц «к сегодня» обрезался до «ябр», «Зарегистрироваться» вылезала за окно).
// Chrome на Android увеличивает текст сам; в тестовом браузере так нельзя, поэтому: отметка cabina-test-sysscale
// (только localhost) говорит приложению, во сколько раз «телефон» увеличил текст, а boost() увеличивает
// все шрифты страницы во столько же раз — как Chrome. Данные выдуманные. Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png` }); };
const boost = (page, k) => page.evaluate((k) => {
  document.querySelectorAll('[data-boosted]').forEach((e) => { e.style.removeProperty('font-size'); delete e.dataset.boosted; });
  const els = [...document.querySelectorAll('body *')];
  const sz = els.map((e) => parseFloat(getComputedStyle(e).fontSize));
  els.forEach((e, i) => { e.style.setProperty('font-size', `${sz[i] * k}px`, 'important'); e.dataset.boosted = '1'; });
}, k);
const root = (page) => page.evaluate(() => ({ text: document.documentElement.getAttribute('data-text'), fs: document.documentElement.style.getPropertyValue('--fs'), sys: document.documentElement.style.getPropertyValue('--sys') }));
const TRIPS = [
  { id: 't1', routeLabel: 'Сосновка → Ольховка', start: '2026-10-19T16:08', end: '2026-10-19T20:21' },
  { id: 't2', routeLabel: 'Ольховка → Сосновка', start: '2026-09-28T06:08', end: '2026-09-28T18:21' },
];

async function open(sys, opts = {}) {
  const r = await openApp(env, opts);
  if (sys) await r.page.evaluate((s) => localStorage.setItem('cabina-test-sysscale', String(s)), sys);
  return r;
}

test('масштаб телефона: раскладка как у своего крупного текста, текст не увеличивается дважды', async () => {
  const { context, page, errors } = await open(0);
  assert.deepEqual(await root(page), { text: null, fs: '', sys: '' }, 'обычный шрифт телефона — ничего не меняем');
  for (const [sys, size, want] of [[1.2, 'm', { text: 'l', fs: '1', sys: '1.2' }], [1.3, 'm', { text: 'xl', fs: '1', sys: '1.3' }],
    [1.6, 'm', { text: 'xl', fs: '0.813', sys: '1.6' }], [1.15, 'xl', { text: 'xl', fs: '1.13', sys: '1.15' }]]) {
    await page.evaluate((s) => localStorage.setItem('cabina-test-sysscale', String(s)), sys);
    await seed(page, { settings: { textSize: size } });
    await page.reload(); await page.waitForSelector('.screen');
    assert.deepEqual(await root(page), want, `телефон ×${sys}, в CABINA ${size}`);
  }
  assert.deepEqual(errors, []);
  await context.close();
});

for (const theme of ['dark', 'light']) {
  for (const [wd, k] of [[360, 1.3], [320, 1.3], [360, 1.6]]) {
    test(`крупный шрифт телефона ×${k}: главная, месяц, окно — ${theme}, ${wd} px`, async () => {
      const { context, page, errors } = await open(k, { guest: true });
      await page.setViewportSize({ width: wd, height: 780 });
      await seed(page, { trips: TRIPS, settings: { theme } });
      await page.reload(); await page.waitForSelector('.screen');
      await boost(page, k);
      // время поездки не налезает на часы
      const overlap = await page.evaluate(() => [...document.querySelectorAll('.trip')].map((t) => {
        const a = t.querySelector('.trip-time').getBoundingClientRect(), b = t.querySelector('.trip-right .dur').getBoundingClientRect();
        return a.right > b.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
      }));
      assert.ok(overlap.length && overlap.every((x) => !x), `налезает: ${overlap}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'страница шире экрана');
      await shot(page, `sysfont-${theme}-${wd}-${k}-home`);
      // прошлый месяц: «Сентябрь / к сегодня» целиком
      await page.locator('[data-act=prev]').first().click();
      await page.waitForSelector('.month-title.back-today');
      await boost(page, k);
      const t = await page.locator('.month-title.back-today').evaluate((el) => ({ w: el.clientWidth, sw: el.scrollWidth }));
      assert.ok(t.sw <= t.w + 1, `месяц обрезан: ${JSON.stringify(t)}`);
      await shot(page, `sysfont-${theme}-${wd}-${k}-month`);
      // окно с длинной кнопкой: кнопки внутри окна
      await page.evaluate(async () => { localStorage.removeItem('cabina-awards-quiet'); localStorage.removeItem('cabina-guest-award'); const a = await import('./js/awards.js'); a.celebrate({ fresh: [{ a: a.AWARDS[0], tier: 1 }], repeats: [], record: 0 }); });
      const dlg = page.locator('.dialog.gp-nudge');
      await dlg.waitFor();
      await boost(page, k);
      const out = await dlg.evaluate((d) => { const r = d.getBoundingClientRect(); return [...d.querySelectorAll('.btn')].some((b) => { const x = b.getBoundingClientRect(); return x.left < r.left - 1 || x.right > r.right + 1 || b.scrollWidth > b.clientWidth + 1; }); });
      assert.equal(out, false, 'кнопка вылезает из окна');
      await shot(page, `sysfont-${theme}-${wd}-${k}-dialog`);
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}

test('без крупного шрифта: месяц «к сегодня» на 360 и 320 px не обрезается (было «ябр»)', async () => {
  const { context, page } = await open(0);
  for (const [wd, size] of [[360, 'm'], [360, 'xl'], [320, 'm'], [320, 'xl']]) {
    await page.setViewportSize({ width: wd, height: 780 });
    await seed(page, { settings: { textSize: size } });
    await page.reload(); await page.waitForSelector('.screen');
    await page.locator('[data-act=prev]').first().click();
    const t = await page.locator('.month-title.back-today').evaluate((el) => ({ w: el.clientWidth, sw: el.scrollWidth }));
    assert.ok(t.w > 60 && t.sw <= t.w + 1, `${wd} ${size}: ${JSON.stringify(t)}`);
    await page.locator('.month-title.back-today').click();
  }
  await context.close();
});
