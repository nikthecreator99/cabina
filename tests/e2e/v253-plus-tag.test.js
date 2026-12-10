// «Подключить ПЛЮС» и «доступно с ПЛЮС» (просьба Никиты 04.12.2026): видит только администратор, нажатие — страница Плюса.
// Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { startEnv, openApp, seed, NOW } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const SHOTS = process.env.CABINA_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const EXP = Math.floor(Date.parse(NOW) / 1000) + 30 * 86400;
const SUB = '0d2b6c1e-7a44-4f1b-9c3e-5a6b7c8d9e0f';
const access = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u({ sub: SUB, email: 'dev@example.com', role: 'authenticated', exp: EXP })}.c2ln`;

const DATA = {
  routes: [{ id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 120 }, { id: 'r2', from: 'Ольховка', to: 'Сосновка', distanceKm: 120 }],
  trips: [
    { id: 'a', routeId: 'r1', start: '2026-10-05T08:00', end: '2026-10-05T16:00', locoType: '2ТЭ116', locoNumber: '1234', restType: 'turnaround' },
    { id: 'b', routeId: 'r2', start: '2026-10-06T02:00', end: '2026-10-06T10:00', locoType: '2ТЭ116', locoNumber: '0987', restType: 'home', homeChoice: 'queue' },
    { id: 'c', routeId: 'r1', start: '2026-10-12T07:30', end: '2026-10-12T15:00', locoType: 'ТЭМ18', locoNumber: '555', restType: 'turnaround' },
  ],
};

async function open(role, { width = 390, theme = 'dark', xl = false, plus = null } = {}) {
  const app = await openApp(env);
  const { context, page } = app;
  await page.setViewportSize({ width, height: 844 });
  await context.route('https://api.cabina-app.ru/**', (route) => {
    const u = new URL(route.request().url());
    if (u.pathname === '/rest/v1/rpc/my_plus') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(plus ? { active: true, until: plus } : { active: false }) });
    if (u.pathname === '/rest/v1/profiles') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([{ role }]) });
    return route.fulfill({ status: 200, contentType: 'application/json', body: 'null' });
  });
  await context.route('**/data/plus.html', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>plus</title><p id="plus-ok">Плюс</p>' }));
  await seed(page, DATA);
  await page.evaluate(async ({ s, theme, xl }) => {
    localStorage.setItem('cabina-account', JSON.stringify(s));
    const st = await import('./js/store.js');
    await st.saveSettings({ theme, ...(xl ? { textSize: 'xl' } : {}) });
  }, { s: { access, refresh: 'r', exp: EXP * 1000, email: 'dev@example.com', sub: SUB }, theme, xl });
  await page.reload();
  await page.waitForSelector('.screen');
  await page.waitForFunction((r) => (localStorage.getItem('cabina-premium-dev') === null) === (r !== 'admin'), role);
  return app;
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };

test('обычный человек ничего нового не видит', async () => {
  const { context, page, errors } = await open('user');
  for (const tab of ['profile', 'extra', 'learn']) {
    await page.locator(`.tab[data-tab=${tab}]`).click();
    assert.equal(await page.locator('.plus-tag, .plus-cta').count(), 0, tab);
  }
  await page.locator('.tab[data-tab=home]').click();
  await page.evaluate(() => document.querySelector('[data-act=stats]')?.click());
  await page.waitForSelector('.st-block');
  assert.equal(await page.locator('.plus-tag').count(), 0, 'статистика');
  assert.deepEqual(errors, []);
  await context.close();
});

test('администратор: «Подключить ПЛЮС» в профиле и пометки на функциях Плюса', async () => {
  const { context, page, errors } = await open('admin');
  await page.locator('.tab[data-tab=profile]').click();
  await page.locator('#pr-plus').waitFor();
  assert.match(await page.locator('#pr-plus').innerText(), /Подключить ПЛЮС/);
  // «Ещё»: листок
  await page.locator('.tab[data-tab=extra]').click();
  assert.equal(await page.locator('.ps-feature .plus-tag').count(), 1);
  // статистика: отдых, дни дома, локомотивы, плечи, время явки
  await page.locator('.tab[data-tab=home]').click();
  await page.evaluate(() => document.querySelector('[data-act=stats]')?.click());
  await page.waitForSelector('.st-block');
  const titles = await page.locator('.st-block h3:has(.plus-tag)').allInnerTexts();
  for (const t of ['Отдых', 'Дни дома', 'Локомотивы', 'Время явки']) assert.ok(titles.some((x) => x.toLowerCase().startsWith(t.toLowerCase())), t);
  assert.equal(await page.locator('.st-block h3:text-is("Календарь") .plus-tag').count(), 0);
  // обучение: карточка курса, модули со второго
  await page.locator('.tab[data-tab=learn]').click();
  if (await page.locator('.lr-hub, .lr-course').count() === 0) await page.locator('[data-act=back]').first().click().catch(() => {});
  await page.locator('[data-act=go][data-page=learn-modules]').first().click();
  await page.waitForSelector('.lr-mod');
  assert.equal(await page.locator('.lr-mod').first().locator('.plus-tag').count(), 0, 'первый модуль — бесплатно');
  assert.equal(await page.locator('.lr-mod').nth(1).locator('.plus-tag').count(), 1);
  // нажатие — страница Плюса
  await page.locator('.lr-mod').nth(1).locator('.plus-tag').click();
  await page.waitForURL(/data\/plus\.html/);
  await page.locator('#plus-ok').waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('администратор: виды на 390 и 320 px в обеих темах', async () => {
  for (const [width, theme, xl] of [[390, 'dark', false], [390, 'light', false], [320, 'dark', true], [320, 'light', true]]) {
    const { context, page, errors } = await open('admin', { width, theme, xl });
    const tag = `${theme}-${width}${xl ? '-xl' : ''}`;
    const noOverflow = async (where) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${where} ${tag}: без прокрутки вбок`);
    await page.locator('.tab[data-tab=profile]').click();
    await page.locator('#pr-plus').waitFor();
    await page.waitForTimeout(300);
    await noOverflow('профиль');
    const box = await page.locator('#pr-plus').boundingBox();
    assert.ok(box.width <= width, 'карточка помещается');
    await shot(page, `1-profil-${tag}`);
    await page.locator('.profile-card [data-act=av-open]').click();
    await page.locator('.av-chips').waitFor();
    assert.equal(await page.locator('.av-chips .plus-tag').count(), 0, 'у персонажа пометки нет');
    await page.waitForTimeout(300);
    await noOverflow('персонаж');
    await shot(page, `7-personazh-${tag}`);
    await page.locator('[data-act=av-close]').click();
    await page.locator('#pr-plus').waitFor();
    await page.locator('.tab[data-tab=extra]').click();
    await page.waitForTimeout(200);
    await noOverflow('ещё');
    await shot(page, `2-eshche-listok-${tag}`);
    await page.locator('.tab[data-tab=home]').click();
    await page.evaluate(() => document.querySelector('[data-act=stats]')?.click());
    await page.waitForSelector('.st-block');
    await page.locator('.st-block:has(h3 .plus-tag)').first().scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -80));
    await page.waitForTimeout(200);
    await noOverflow('статистика');
    await shot(page, `3-statistika-${tag}`);
    await page.locator('.tab[data-tab=learn]').click();
    await page.waitForTimeout(300);
    if (!(await page.locator('.lr-course').count())) { await page.locator('.tab[data-tab=learn]').click(); await page.waitForTimeout(300); }
    await noOverflow('обучение');
    await shot(page, `4-obuchenie-${tag}`);
    await page.locator('[data-act=go][data-page=learn-modules]').first().click();
    await page.waitForSelector('.lr-mod');
    await page.locator('.lr-mod').nth(1).scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, -200));
    await page.waitForTimeout(200);
    await noOverflow('модули');
    await shot(page, `5-moduli-${tag}`);
    await page.locator('[data-act=back]').first().click();
    await page.locator('.lr-course-main').click();
    await page.waitForSelector('.rd-mod');
    assert.equal(await page.locator('.rd-mod').first().locator('.plus-tag').count(), 0);
    assert.equal(await page.locator('.rd-mod').nth(1).locator('.plus-tag').count(), 1);
    await page.locator('.rd-mod').nth(1).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await noOverflow('дорога');
    await shot(page, `6-doroga-${tag}`);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

// 2.54.2 (Никита 10.12.2026): у кого Плюс — вместо «Подключить ПЛЮС» на той же плашке «Подписка активна» и дата окончания.
test('Плюс активен — «Подписка активна» на плашке в профиле', async () => {
  for (const [role, width, theme] of [['user', 390, 'dark'], ['admin', 320, 'light'], ['user', 320, 'dark']]) {
    const { context, page, errors } = await open(role, { width, theme, plus: '2099-01-10T09:00:00Z' });
    await page.locator('.tab[data-tab=profile]').click();
    const card = page.locator('#pr-plus.on');
    await card.waitFor();
    const txt = await card.innerText();
    assert.match(txt, /Подписка активна/);
    assert.match(txt, /до 10 января 2099/);
    assert.doesNotMatch(txt, /Подключить/);
    const box = await card.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width + 0.5, 'в ширине экрана');
    await shot(page, `plus-on-${role}-${width}-${theme}`);
    await card.click();
    await page.waitForURL(/data\/plus\.html/);
    assert.deepEqual(errors, []);
    await context.close();
  }
  const { context, page } = await open('user', { plus: null });
  await page.locator('.tab[data-tab=profile]').click();
  await page.waitForSelector('.pr-card');
  assert.equal(await page.locator('#pr-plus').count(), 0, 'без Плюса у обычного человека плашки нет');
  await context.close();
});
