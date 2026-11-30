// Отметки «Анна недавно начала новую поездку / завершила поездку» в колокольчике (просьба Никиты 29.11.2026, проще — 2.49.1). Сервер подменён, люди выдуманные.
// Всё считается в телефоне из статуса, который коллега уже показывает: на сервер ничего нового не уходит.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, text } from './helpers.js';
import { ME, ANNA, OLEG, ready, CUR } from './mock-colleagues.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const SHOTS = process.env.CABINA_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const NEW = { consents: [{ document: CUR, withdrawn_at: null }] };
const link = (a, b) => ({ from_id: a, to_id: b, state: 'accepted' });
const UPD = '2026-10-20T08:00:00Z';
const st = (kind, extra = {}) => ({ kind, place: null, dest: null, part: 'morning', note: null, until_at: null, after_kind: null, updated_at: UPD, ...extra });
const profile = (page) => page.locator('.tab[data-tab=profile]').click();
async function openBell(page) {
  await profile(page);
  await page.locator('#pr-bell').click();
  await page.locator('#ntc-page').waitFor();
}
const closeTop = (page) => top(page).locator('.sheet-head [data-close]').click();

test('без переключателей: Анна поехала → «начала новую поездку», вернулась → «завершила»; без станции, нажать нельзя; на сервер ничего', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW, (db) => {
    db.links = [link(ME, ANNA), link(ME, OLEG)];
    db.cards[ANNA].avatar = { sex: 'f' };
    db.statuses[ANNA] = st('between');   // Анна показывает мне статус, а я ей — нет: это не мешает
  });
  await openBell(page);                  // первый снимок — только запомнили, где она
  assert.equal(await page.locator('#ntc-trips').count(), 0);
  await page.locator('.screen [data-act=back]').first().click();
  srv.db.statuses[ANNA] = st('trip', { place: 'Сосновка', dest: 'Ольховка' });
  await page.locator('#pr-bell').click();
  await page.waitForFunction(() => /начала новую поездку/.test(document.querySelector('#ntc-trips')?.innerText || ''));
  const t = await text(page, '#ntc-trips');
  assert.match(t, /^Анна Тестовая недавно начала новую поездку$/m);
  assert.doesNotMatch(t, /Ольховка|Сосновка|\d:\d\d|сегодня/, 'без станции и времени');
  assert.equal(await page.locator('#ntc-trips button, #ntc-trips [data-act]').count(), 0, 'строку нажать нельзя');
  assert.equal(await page.locator('#ntc-trips .ntc-new').count(), 1, 'новая — выделена');
  await shot(page, 'trip-notice-dark-390');
  await page.locator('.screen [data-act=back]').first().click();
  await page.waitForFunction(() => !document.querySelector('#pr-bell .bell-dot'));
  // отдых в пункте оборота — та же поездка; потом вернулась домой
  srv.db.statuses[ANNA] = st('rest', { place: 'Ольховка' });
  await page.locator('#pr-bell').click();
  await page.locator('#ntc-trips').waitFor();
  await page.waitForTimeout(400);
  assert.doesNotMatch(await text(page, '#ntc-page'), /Ольховка|отдых/i);
  await page.locator('.screen [data-act=back]').first().click();
  srv.db.statuses[ANNA] = st('between');
  await page.locator('#pr-bell').click();
  await page.waitForFunction(() => /завершила поездку/.test(document.querySelector('#ntc-trips')?.innerText || ''));
  assert.doesNotMatch(await text(page, '#ntc-trips'), /начала/, 'одна отметка — последняя');
  assert.equal(srv.calls('set_access').length, 0);
  // выход из аккаунта стирает отметки
  assert.match(await page.evaluate(() => localStorage.getItem('cabina-trip-notices')), /"back"/);
  await page.evaluate(async () => { const a = await import('./js/auth.js'); a.forget(); });
  assert.equal(await page.evaluate(() => localStorage.getItem('cabina-trip-notices')), null);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('пол по персонажу: без персонажа — без рода; «Настройки уведомлений» убирают отдельного коллегу', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW, (db) => {
    db.links = [link(ME, ANNA), link(ME, OLEG)];
    db.cards[OLEG].avatar = { sex: 'm' };
    db.statuses[ANNA] = st('trip');
    db.statuses[OLEG] = st('trip');
  });
  await page.evaluate((ids) => localStorage.setItem('cabina-trip-notices', JSON.stringify({ sub: ids.me, ph: { [ids.a]: 'home', [ids.o]: 'home' }, items: [] })), { me: ME, a: ANNA, o: OLEG });
  await openBell(page);
  await page.locator('#ntc-trips').waitFor();
  const t = await text(page, '#ntc-trips');
  assert.match(t, /Анна Тестовая: новая поездка/);
  assert.match(t, /Олег Пробный недавно начал новую поездку/);
  assert.match(await text(page, '#ntc-set'), /Настройки уведомлений[\s\S]*от всех/);
  await page.locator('#ntc-set').click();
  await top(page).locator('#ntc-mute-list').waitFor();
  assert.match(await text(page, '#layers #ntc-mute-list'), /Анна Тестовая[\s\S]*Олег Пробный/);
  const sw = top(page).locator('#ntc-mute-list .switch').first();
  assert.equal(await sw.getAttribute('aria-checked'), 'true', 'по умолчанию — от всех');
  await sw.click();
  assert.equal(await top(page).locator('#ntc-mute-list .switch').first().getAttribute('aria-checked'), 'false');
  await shot(page, 'trip-settings-dark-390');
  await closeTop(page);
  await page.waitForFunction(() => !/Анна/.test(document.querySelector('#ntc-trips')?.innerText || ''));
  assert.match(await text(page, '#ntc-set'), /убрано 1 из 2/);
  // Анна вернулась и снова поехала — отметок о ней нет, об Олеге — есть
  srv.db.statuses[ANNA] = st('between');
  srv.db.statuses[OLEG] = st('between');
  await page.locator('.screen [data-act=back]').first().click();
  await page.locator('#pr-bell').click();
  await page.waitForFunction(() => /завершил поездку/.test(document.querySelector('#ntc-trips')?.innerText || ''));
  assert.doesNotMatch(await text(page, '#ntc-trips'), /Анна/);
  assert.equal(srv.calls('set_access').length, 0);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

for (const theme of ['light', 'dark']) {
  test(`320 px, очень крупный текст, ${theme === 'light' ? 'светлая' : 'тёмная'} тема: отметки и настройки уведомлений`, async () => {
    const { context, page, errors } = await openApp(env);
    await page.setViewportSize({ width: 320, height: 640 });
    await ready(context, page, NEW, (db) => {
      db.links = [link(ME, ANNA), link(ME, OLEG)];
      db.cards[ANNA].avatar = { sex: 'f' };
      db.cards[ANNA].name = 'Анастасия Длиннофамильная';
      db.statuses[ANNA] = st('trip');
      db.statuses[OLEG] = st('between');
    });
    await page.evaluate(async (t) => { const s = await import('./js/store.js'); await s.saveSettings({ theme: t, textSize: 'xl' }); }, theme);
    await page.evaluate((ids) => localStorage.setItem('cabina-trip-notices', JSON.stringify({ sub: ids.me, ph: { [ids.a]: 'home', [ids.o]: 'away' }, items: [] })), { me: ME, a: ANNA, o: OLEG });
    await page.reload(); await page.waitForSelector('.screen');
    await openBell(page);
    await page.locator('#ntc-trips').waitFor();
    await page.waitForFunction(() => document.querySelectorAll('#ntc-trips .row').length === 2);
    assert.ok(await fits(page), 'уведомления без прокрутки вбок');
    await shot(page, `trip-bell-${theme}-320-xl`);
    await page.locator('#ntc-set').click();
    await top(page).locator('#ntc-mute-list').waitFor();
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => { const b = document.querySelector('#layers .sheet-body'); return b.scrollWidth <= b.clientWidth + 1; }), 'окно без прокрутки вбок');
    await shot(page, `trip-settings-${theme}-320-xl`);
    assert.deepEqual(realErrors(errors), []);
    await context.close();
  });
}
