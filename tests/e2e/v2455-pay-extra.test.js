// Браузерные проверки CABINA 2.45.5 (Никита 29.11.2026, «Делаем 1, 4, 5, 6»): донорский день, подсказка к больничному
// по стажу, материальная помощь к отпуску, «По закону может быть больше» в статистике. 320 и 390 px, обе темы, крупный текст.
// Все данные выдуманные. «Сейчас» — 20.10.2026 12:00 МСК (helpers.js). Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, waitNoLayers } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png`, fullPage: false }); };
const PAY = { mode: 'tariff', rates: [{ from: '2020-01-01', rate: 300 }], bonus: 10, harm: 4, night: 40, rk: 20, avgHour: 500, oklad: 50000 };
const career = { hired: '2017-03-01', jobs: [], past: [] };
// поездки за год до ноября: для отпускных; в октябре 25 смен по 8 ч — переработка
const monthly = () => Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(2025, 9 + i, 10)); const k = d.toISOString().slice(0, 10); return { id: `m${i}`, routeLabel: 'Сосновка → Ольховка', start: `${k}T08:00`, end: `${k}T16:00`, restType: 'home', homeChoice: 'queue' }; })
  .filter((t) => !t.start.startsWith('2026-10'));
const october = () => Array.from({ length: 19 }, (_, i) => { const k = `2026-10-${String(i + 1).padStart(2, '0')}`; return { id: `o${i}`, routeLabel: 'Сосновка → Ольховка', start: `${k}T07:00`, end: `${k}T18:00`, restType: 'home', homeChoice: 'queue' }; });

async function prep(page, theme, size, wd) {
  await seed(page, { trips: [...monthly(), ...october()], settings: { theme, textSize: size, pay: { main: PAY } } });
  await page.evaluate(async (career) => (await import('./js/store.js')).saveProfile({ career }), career);
  await page.reload(); await page.waitForSelector('.screen');
  await page.setViewportSize({ width: wd, height: 800 });
}

for (const theme of ['dark', 'light']) {
  for (const size of ['m', 'xl']) {
    test(`донор, больничный, матпомощь, «по закону»: ${theme}, текст ${size}`, async () => {
      const { context, page, errors } = await openApp(env);
      for (const wd of [390, 320]) {
        await prep(page, theme, size, wd);
        const tag = `${theme}-${size}-${wd}`;
        // 4 — донорский день среди видов отвлечений
        await page.locator('[data-act=absences]').click();
        let f = top(page);
        const donor = f.locator('.type-pick button[data-type=donor]');
        assert.match(await donor.innerText(), /Донорский день/);
        await donor.click();
        assert.equal(await donor.getAttribute('aria-pressed'), 'true');
        const clipped = await f.locator('.type-pick button').evaluateAll((bs) => bs.filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > window.innerWidth).map((b) => b.textContent.trim()));
        assert.deepEqual(clipped, [], `виды отвлечений помещаются: ${tag}`);
        assert.ok(await fits(page), `форма отвлечения: ${tag}`);
        await shot(page, `donor-${tag}`);
        // 6 — отпуск: материальная помощь под отпускными
        await f.locator('.type-pick button[data-type=vacation]').click();
        await f.locator('#af-start').fill('2026-11-02');
        await f.locator('#af-end').fill('2026-11-15');
        const aid = f.locator('#af-vac-aid');
        await aid.waitFor();
        await aid.scrollIntoViewIfNeeded();
        const at = await aid.innerText();
        assert.match(at, /Материальная помощь к отпуску\s*≈\s*15\s000/, at);
        assert.match(at, /Стаж для неё есть/);
        assert.ok(await fits(page), `отпуск: ${tag}`);
        await shot(page, `vac-aid-${tag}`);
        await f.locator('button[data-close]').first().click();
        await waitNoLayers(page);
        // 5 — подсказка к больничному со стажем из «Карьеры»
        await page.evaluate(async () => (await import('./js/forms.js')).openTariffs('pay-sick'));
        const help = page.locator('#pay-sick-help');
        await help.waitFor();
        await help.scrollIntoViewIfNeeded();
        const ht = await help.innerText();
        assert.match(ht, /8 лет и больше — 100 %[\s\S]*Социальный фонд[\s\S]*до 8 лет — 100 %/);
        assert.match(ht, /По стажу из «Карьеры» \(9 лет 7 месяцев\) — 100 %/, ht);
        assert.ok(await fits(page), `больничный: ${tag}`);
        await shot(page, `sick-${tag}`);
        // 1 — статистика за октябрь: блок «По закону» справкой
        await page.goto(page.url().split('#')[0]); await page.waitForSelector('.screen');
        await page.locator('.hero').click();
        await page.locator('#st-kind button').nth(1).click();
        const law = page.locator('#st-law');
        await law.waitFor();
        await law.scrollIntoViewIfNeeded();
        const lt = await law.innerText();
        assert.match(lt, /Сверхурочные\s*\+[\d\s]+,\d\d\s₽/, lt);
        assert.match(lt, /Всего\s*с районным и северными\s*≈\s*\+/);
        const cut = await page.locator('.type-pick').count();
        assert.equal(cut, 0);
        assert.match(lt, /В CABINA в итог это не входит/);
        assert.ok(await fits(page), `статистика: ${tag}`);
        await shot(page, `law-${tag}`);
      }
      assert.deepEqual(errors, []);
      await context.close();
    });
  }
}
