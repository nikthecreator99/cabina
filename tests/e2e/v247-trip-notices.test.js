// Отметки «коллега в поездке / поездка закончилась» в колокольчике (просьба Никиты 29.11.2026). Сервер подменён, люди выдуманные.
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
const shareStatus = (page) => page.evaluate(async () => { const s = await import('./js/store.js'); await s.saveProfile({ privacy: { ...(s.S.profile.privacy || {}), status: true } }); });
async function openBell(page) {
  await profile(page);
  await page.locator('#pr-bell').click();
  await page.locator('#ntc-page').waitFor();
}
async function openAnna(page) {
  await profile(page);
  await page.locator('#col-entry').click();
  await page.locator('#col-sec').waitFor();
  await page.locator('.col-row', { hasText: 'Анна Тестовая' }).click();
  await top(page).locator('#col-watch-box').waitFor();
}
const closeTop = (page) => top(page).locator('.sheet-head [data-close]').click();

test('включил «Сообщать, когда поедет» → «в поездке» со станцией, потом «поездка закончилась»; на сервер ничего не ушло', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW, (db) => {
    db.links = [link(ME, ANNA), link(ME, OLEG)];
    db.access = [{ user_id: ME, item: 'status', viewer_id: ANNA }];
    db.statuses[ANNA] = st('between');
  });
  await shareStatus(page);
  await page.reload(); await page.waitForSelector('.screen');
  await openAnna(page);
  const sw = top(page).locator('#col-watch');
  assert.equal(await sw.getAttribute('aria-checked'), 'false', 'по умолчанию выключено');
  assert.match(await text(page, '#layers #col-watch-box'), /Сообщать, когда поедет[\s\S]*без времени/);
  await sw.click();
  assert.equal(await sw.getAttribute('aria-checked'), 'true');
  await shot(page, 'trip-watch-sheet-dark-390');
  await closeTop(page);
  // Анна поехала (и показывает мне «где я»)
  srv.db.statuses[ANNA] = st('trip', { place: 'Сосновка', dest: 'Ольховка' });
  await openBell(page);
  await page.locator('#ntc-trips').waitFor();
  assert.match(await text(page, '#ntc-trips'), /Анна Тестовая в поездке[\s\S]*сегодня · → Ольховка/);
  assert.doesNotMatch(await text(page, '#ntc-trips'), /\d:\d\d/, 'без времени');
  assert.equal(await page.locator('#ntc-trips .ntc-new').count(), 1, 'новая — выделена');
  await shot(page, 'trip-notice-dark-390');
  // прочитано: на колокольчике точки больше нет
  await page.locator('.screen [data-act=back]').first().click();
  await page.waitForFunction(() => !document.querySelector('#pr-bell .bell-dot'));
  // вернулась домой
  srv.db.statuses[ANNA] = st('between');
  await page.locator('#pr-bell').click();
  await page.waitForFunction(() => /поездка закончилась/.test(document.querySelector('#ntc-trips')?.innerText || ''));
  assert.doesNotMatch(await text(page, '#ntc-trips'), /в поездке/, 'одна отметка — последняя');
  assert.equal(srv.calls('set_access').length, 0);
  // выход из аккаунта стирает отметки
  const kept = await page.evaluate(() => localStorage.getItem('cabina-trip-notices'));
  assert.match(kept, /"go"|"back"/);
  await page.evaluate(async () => { const a = await import('./js/auth.js'); a.forget(); });
  assert.equal(await page.evaluate(() => localStorage.getItem('cabina-trip-notices')), null);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('взаимно: я не показываю статус — переключатель недоступен, отметок нет; приглашение «Показать свой» ничего не включает само', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW, (db) => {
    db.links = [link(ME, ANNA), link(ME, OLEG)];
    db.statuses[ANNA] = st('between');
  });
  await openAnna(page);
  assert.equal(await top(page).locator('#col-watch').isDisabled(), true);
  assert.match(await text(page, '#layers #col-watch-box'), /Сначала покажите ему свой статус/);
  await closeTop(page);
  await openBell(page);
  await page.locator('#ntc-offers').waitFor();
  assert.match(await text(page, '#ntc-offers'), /Анна Тестовая показывает вам свой статус[\s\S]*Покажите ему свой/);
  assert.doesNotMatch(await text(page, '#ntc-offers'), /Олег/, 'Олег статус не показывает — его не зовём');
  await shot(page, 'trip-offer-dark-390');
  await page.locator('[data-act=ntc-inv-on]').click();
  await top(page).locator('.col-offer-note').waitFor();
  assert.equal(await top(page).locator('#col-acc [data-item=status]').getAttribute('aria-checked'), 'false');
  assert.equal(srv.calls('set_access').length, 0, 'само ничего не включилось');
  await closeTop(page);
  await page.locator('[data-act=ntc-inv-later]').click();
  await page.waitForFunction(() => !document.querySelector('#ntc-offers'));
  assert.match(await text(page, '#ntc-page'), /Пока уведомлений нет/);
  const inv = await page.evaluate(() => JSON.parse(localStorage.getItem('cabina-trip-notices')).inv);
  const now = await page.evaluate(() => Date.now());
  assert.ok(inv[ANNA] > now + 29 * 864e5, `«Не сейчас» — на месяц: ${JSON.stringify(inv)} ${now}`);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

for (const theme of ['light', 'dark']) {
  test(`320 px, очень крупный текст, ${theme === 'light' ? 'светлая' : 'тёмная'} тема: отметка, приглашение и окно коллеги`, async () => {
    const { context, page, errors } = await openApp(env);
    await page.setViewportSize({ width: 320, height: 640 });
    await ready(context, page, NEW, (db) => {
      db.links = [link(ME, ANNA), link(ME, OLEG)];
      db.access = [{ user_id: ME, item: 'status', viewer_id: ANNA }];
      db.statuses[ANNA] = st('trip', { place: 'Сосновка', dest: 'Очень длинное название станции назначения' });
      db.statuses[OLEG] = st('trip');
    });
    await shareStatus(page);
    await page.evaluate(async (t) => { const s = await import('./js/store.js'); await s.saveSettings({ theme: t, textSize: 'xl' }); }, theme);
    await page.evaluate((ids) => localStorage.setItem('cabina-trip-notices', JSON.stringify({ sub: ids.me, watch: { [ids.a]: true }, ph: { [ids.a]: 'home' }, items: [], inv: {} })), { me: ME, a: ANNA });
    await page.reload(); await page.waitForSelector('.screen');
    await openAnna(page);
    await page.waitForTimeout(400);
    assert.ok(await page.evaluate(() => { const b = document.querySelector('#layers .sheet-body'); return b.scrollWidth <= b.clientWidth + 1; }), 'окно без прокрутки вбок');
    await top(page).locator("#col-watch-box").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shot(page, `trip-sheet-${theme}-320-xl`);
    await closeTop(page);
    await openBell(page);
    await page.locator('#ntc-offers').waitFor();
    await page.locator('#ntc-trips').waitFor();
    assert.ok(await fits(page), 'уведомления без прокрутки вбок');
    await shot(page, `trip-bell-${theme}-320-xl`);
    assert.deepEqual(realErrors(errors), []);
    await context.close();
  });
}
