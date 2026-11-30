// Браузерные проверки CABINA 2.50.1 (Никита 30.11.2026, по фото с iPhone): «На экран „Домой“» — сначала мини-анимация
// «иконка CABINA появляется на телефоне», потом шаги по очереди (сначала только шаг 1), карточка крупнее, стрелка шага 2 —
// сверху в край меню Safari над «Поделиться» (меню рисует Safari поверх страницы), шаг 3 — «Добавить на экран „Домой“».
// Размер 402 × 711 — страница iPhone Никиты с панелью Safari 26 внизу. 320 px с очень крупным текстом, обе темы.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, openSettings, waitNoLayers } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png` }); };
async function phone(width, height, { text = 'm', theme = 'dark', reduce = false } = {}) {
  const context = await env.browser.newContext({ viewport: { width, height }, isMobile: true, hasTouch: true, locale: 'ru-RU', userAgent: UA, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference' });
  await context.addInitScript(([t, th]) => { try { localStorage.setItem('cabina-tours-off', '1'); localStorage.setItem('cabina-text', t); localStorage.setItem('cabina-theme', th); } catch {} }, [text, theme]);
  const page = await context.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(env.url);
  return { context, page, errors };
}
const opacity = (page, n) => page.evaluate((n) => Number(getComputedStyle(document.querySelector(`.ig-step[data-n="${n}"]`)).opacity), n);

for (const [w, h, text, theme] of [[402, 711, 'm', 'dark'], [320, 548, 'xl', 'light']]) {
  test(`мини-анимация перед подсказкой — ${w}×${h}, текст ${text}, ${theme}: телефон, иконка, две кнопки, ничего не обрезано`, async () => {
    const { context, page, errors } = await phone(w, h, { text, theme });
    const igi = page.locator('.igi'); await igi.waitFor();
    // кнопок нет, пока идёт первый круг анимации (Никита: иначе по привычке нажмут «Продолжить в браузере»)
    assert.equal(await page.getByRole('button', { name: 'Продолжить в браузере' }).isVisible(), false);
    assert.equal(await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).isVisible(), false);
    await page.getByRole('button', { name: 'Продолжить в браузере' }).waitFor({ state: 'visible', timeout: 7000 });
    assert.match(await igi.innerText(), /CABINA — на экран «Домой»[\s\S]*Иконка встанет рядом с другими приложениями/);
    assert.equal(await page.locator('.igi-grid .igi-slot .igi-app img').count(), 1, 'иконка CABINA на своём месте среди плиток');
    assert.ok((await page.locator('.igi-app').evaluate((e) => e.getAnimations().length)) > 0, 'иконка анимирована');
    const ph = await page.locator('.igi-phone').boundingBox();
    assert.ok(ph.y >= 0 && ph.x >= 0 && ph.x + ph.width <= w, 'телефон целиком виден');
    assert.ok(await igi.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'без прокрутки вбок');
    for (const name of ['Добавить на экран «Домой»', 'Продолжить в браузере']) {
      const b = page.getByRole('button', { name }); await b.scrollIntoViewIfNeeded();
      const box = await b.boundingBox(); assert.ok(box.y + box.height <= h + 1 && box.height >= 44, name);
    }
    await shot(page, `v2501-intro-${w}`);
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('шаги появляются по очереди: сначала только шаг 1; страница потеряла фокус — сразу все', async () => {
  const { context, page, errors } = await phone(402, 711);
  await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).click();
  await page.waitForSelector('.ig[data-mode=more]');
  await page.waitForTimeout(700);
  assert.ok(await opacity(page, 1) > 0.9, 'шаг 1 виден');
  assert.ok(await opacity(page, 2) < 0.1 && await opacity(page, 3) < 0.1, 'шаги 2 и 3 ещё не появились');
  assert.match(await page.locator('.ig-card').innerText(), /Добавляем CABINA на экран «Домой»[\s\S]*Повторяйте за стрелками: 3 касания/);
  await shot(page, 'v2501-step1');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.waitForTimeout(700);
  assert.ok(await opacity(page, 2) > 0.9 && await opacity(page, 3) > 0.9, 'после «ушли в Safari» видны все шаги');
  assert.deepEqual(errors, []);
  await context.close();
});

test('без «неона»: у стрелок нет свечения', async () => {
  const { context, page } = await phone(402, 711);
  await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).click();
  await page.waitForSelector('.ig-arrow');
  assert.equal(await page.locator('.ig-arrow').first().evaluate((e) => getComputedStyle(e).filter), 'none');
  await context.close();
});

test('стрелки — точно у кнопок Safari 26 по фото Никиты: «⋯» в 58 px от края, «Поделиться» — край меню в 320 px над низом', async () => {
  const { context, page, errors } = await phone(402, 711);
  await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).click();
  await page.waitForSelector('.ig[data-mode=more]');
  await page.evaluate(() => document.querySelector('.ig').classList.add('all'));
  await page.waitForTimeout(700);
  const tips = await page.evaluate(() => [...document.querySelectorAll('.ig-arrow svg')].map((s) => { const r = s.getBoundingClientRect(); return { x: r.x + r.width / 2, tip: r.top + r.height * 55 / 64 }; }));
  assert.equal(tips.length, 2, 'у шага 3 стрелки нет — кнопка в списке ниже');
  assert.ok(Math.abs(402 - tips[0].x - 58) < 3, 'шаг 1 — над «⋯»');
  assert.ok(Math.abs(tips[1].x - (402 - 237)) < 3, 'шаг 2 — над значком «Поделиться»');
  assert.ok(Math.abs(711 - tips[1].tip - 320) < 8, 'остриё — у верхнего края меню, а не под ним');
  const chip = await page.locator('.ig-at-menu .ig-chip').boundingBox();
  assert.ok(chip.x + chip.width <= 402 && chip.y + chip.height < 711 - 320, 'метка шага 2 — над меню, целиком на экране');
  const boxes = await page.evaluate(() => [...document.querySelectorAll('.ig-card, .ig-chip')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom]; }));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, c] = [boxes[i], boxes[j]];
    assert.ok(!(a[0] < c[1] && c[0] < a[1] && a[2] < c[3] && c[2] < a[3]), `метки ${i} и ${j} налезают`);
  }
  await shot(page, 'v2501-all-402');
  assert.deepEqual(errors, []);
  await context.close();
});

test('«Уменьшить движение»: иконка сразу на месте, все шаги сразу', async () => {
  const { context, page, errors } = await phone(390, 700, { reduce: true });
  await page.waitForSelector('.igi');
  assert.equal(await page.locator('.igi-app').evaluate((e) => getComputedStyle(e).opacity), '1');
  assert.equal(await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).isVisible(), true, 'без анимации — кнопки сразу');
  assert.equal(await page.locator('.ig-arrow').count(), 0);
  await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).click();
  await page.waitForSelector('.ig[data-mode=more]');
  for (const n of [1, 2, 3]) assert.equal(await opacity(page, n), 1);
  assert.deepEqual(errors, []);
  await context.close();
});

test('из Настроек — та же анимация, «Не сейчас» закрывает', async () => {
  const { context, page, errors } = await openApp(env, { userAgent: UA });
  await openSettings(page, 'set-install');
  await page.locator('[data-act=install-guide]').click();
  await page.waitForSelector('.igi');
  await page.getByRole('button', { name: 'Не сейчас' }).click();
  await waitNoLayers(page);
  await page.locator('[data-act=install-guide]').click();
  await page.getByRole('button', { name: 'Добавить на экран «Домой»' }).click();
  await page.waitForSelector('.ig[data-mode=more]');
  await page.locator('.ig [data-first=close]').click();
  await waitNoLayers(page);
  assert.deepEqual(errors, []);
  await context.close();
});
