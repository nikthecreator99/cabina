// Браузерные проверки CABINA 2.45.4 (просьба Никиты 28.11.2026: «когда закончил добавлять следование пассажиром —
// получается ерунда»): свёрнутая карточка следования — шапка «Пассажиром» и строки «Ожидание» / «Следование»,
// текст не ломается по буквам даже с датами, на 320 px и с очень крупным текстом, в обеих темах.
// Все данные выдуманные. «Сейчас» — 20.10.2026 12:00 МСК (helpers.js). Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const sheet = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png` }); };

// как на фото Никиты: поездка в пути с прошлого дня, ожидание и следование на другой день, с номером поезда
const TRIP = { id: 't1', routeLabel: 'Сосновка → Ольховка', start: '2026-10-19T21:40', end: '', restType: null,
  waiting: [{ id: 'w1', start: '2026-10-20T07:07', end: '2026-10-20T12:14' }],
  passenger: [{ id: 'p1', start: '2026-10-20T12:14', end: '2026-10-20T14:16', train: '2131' }] };

// ни один кусок текста карточки не уже 4 знаков: «по одной букве в столбик» больше не бывает
const narrowest = (loc) => loc.evaluate((el) => Math.min(...[...el.querySelectorAll('.iv-lbl, .iv-t b, .iv-t small, .iv-name')].map((x) => x.getBoundingClientRect().width)));
const lineCount = (loc, sel) => loc.locator(sel).evaluate((el) => Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight)));

for (const theme of ['dark', 'light']) {
  for (const size of ['m', 'xl']) {
    test(`свёрнутое следование с ожиданием: ${theme}, текст ${size}, 320 и 390 px`, async () => {
      const { context, page, errors } = await openApp(env);
      await seed(page, { trips: [TRIP], settings: { theme, textSize: size } });
      await page.reload(); await page.waitForSelector('.screen');
      for (const wd of [390, 320]) {
        await page.setViewportSize({ width: wd, height: 800 });
        await page.locator('[data-act=trip][data-id=t1]').first().click();
        const card = sheet(page).locator('#tf-pass .interval.short[data-pid=p1]');
        await card.waitFor();
        await card.scrollIntoViewIfNeeded();
        const txt = await card.innerText();
        assert.match(txt, /Пассажиром[\s\S]*Ожидание\s+20 октября, 07:07 – 12:14\s+5 ч 07[\s\S]*Следование\s+20 октября, 12:14 – 14:16\s+2 ч 02 · поезд 2131/, txt);
        const min = await narrowest(card);
        assert.ok(min > 40, `кусок текста слишком узкий: ${min}px (${theme} ${size} ${wd})`);
        // подписи — в одну строку, время следования — не больше двух строк
        assert.equal(await lineCount(card, '.iv-l.wait .iv-lbl'), 1);
        assert.ok(await lineCount(card, '.iv-l:not(.wait) .iv-t b') <= 2);
        const over = await card.evaluate((el) => { const r = el.getBoundingClientRect().right; return [...el.querySelectorAll('.nw, .iv-t small, .iv-lbl')].filter((x) => x.getBoundingClientRect().right > r - 4).map((x) => x.textContent); });
        assert.deepEqual(over, [], `ничего не вылезает за карточку: ${theme} ${size} ${wd}`);
        assert.ok(await fits(page), `без прокрутки вбок: ${theme} ${size} ${wd}`);
        await shot(page, `pass-card-${theme}-${size}-${wd}`);
        // нажали — развернулось со всеми полями
        await card.click();
        await sheet(page).locator('#tf-pass .interval[data-pid=p1]:not(.short) .iv-wait').waitFor();
        await sheet(page).locator('button[data-close]').first().click();
        await page.waitForFunction(() => !document.querySelector('#layers .layer:not(.closing)'));
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}

test('следование без ожидания — одна строка времени, без подписи «Следование»', async () => {
  const { context, page, errors } = await openApp(env);
  await seed(page, { trips: [{ ...TRIP, waiting: [] }] });
  await page.reload(); await page.waitForSelector('.screen');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.locator('[data-act=trip][data-id=t1]').first().click();
  const card = sheet(page).locator('#tf-pass .interval.short[data-pid=p1]');
  await card.waitFor();
  const txt = await card.innerText();
  assert.match(txt, /Пассажиром\s+20 октября, 12:14 – 14:16\s+2 ч 02 · поезд 2131/, txt);
  assert.doesNotMatch(txt, /Следование|Ожидание/);
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await context.close();
});
