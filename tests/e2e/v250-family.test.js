// Браузерные проверки CABINA 2.50 — «Семья» (решения Никиты 29.11.2026): машинист в Настройках аккаунта → «Семья» создаёт
// ссылку и QR, у близкого — своё розовое приложение data/family.html без аккаунта: только имя и статус, как у коллег,
// без точного времени явки, часов, заработка, поездок и номеров. Станции — только при «Где я». 4 значка на главный экран,
// название «CABINA». 320 px, обе темы. Подменный сервер (mock-colleagues.js) общий для двух «телефонов». Данные выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startEnv, openApp, NOW } from './helpers.js';
import { ready, mockServer, CUR } from './mock-colleagues.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const top = (page) => page.locator('#layers .layer:not(.closing)').last();
// ответы сервера с ошибкой (404 старых таблиц, 400 отказов) браузер пишет в консоль сам — это не ошибки страницы
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource|ERR_FAILED|net::/.test(e));
const noScrollX = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

async function openFamily(page) {
  await page.locator('.tab[data-tab=profile]').click();
  await page.locator('.screen [data-page=settings]').click();
  await page.locator('.screen [data-page=account]').click();
  await page.locator('#fam-entry').click();
  await page.locator('.fam-hero').waitFor();
}
// Телефон жены: отдельный браузер, без входа в CABINA, общий подменный сервер с мужем
async function wifePhone(srv, { width = 390, dark = false } = {}) {
  const context = await env.browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true,
    locale: 'ru-RU', timezoneId: 'Europe/Moscow', serviceWorkers: 'block', colorScheme: dark ? 'dark' : 'light' });
  const wife = await mockServer(context, { family: srv.db.family, statuses: srv.db.statuses, cards: srv.db.cards, consents: srv.db.consents });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return { context, page, errors, wife };
}
const resend = async (page, srv) => {
  const n = srv.calls('set_status').length;
  await page.evaluate(() => localStorage.removeItem('cabina-colleagues'));
  await page.reload(); await page.waitForSelector('.screen');
  await page.waitForFunction(() => true);
  for (let i = 0; i < 50 && srv.calls('set_status').length + srv.calls('clear_status').length <= n; i++) await page.waitForTimeout(100);
};

test('машинист приглашает жену: ссылка один раз, статус без точного времени, «Где я» отдельно, выключить и выйти', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { consents: [{ document: CUR, withdrawn_at: null }] });
  await openFamily(page);
  assert.match(await page.locator('.fam-hero').innerText(), /Аккаунт им не нужен/);
  assert.equal(await page.locator('#fam-list').count(), 0);
  assert.ok(await noScrollX(page));

  // пригласить: подпись только в телефоне → ссылка и QR
  await page.locator('#fam-new').click();
  let s = top(page);
  await s.locator('#fam-name').fill('Аня, жена');
  await s.locator('#fam-make').click();
  s = top(page);
  await s.locator('#fam-qr svg').waitFor();
  assert.match(await s.innerText(), /Ссылка для семьи[\s\S]*одном телефоне/);
  assert.equal(srv.calls('family_invite').length, 1);
  assert.ok(!JSON.stringify(srv.calls('family_invite')).includes('Аня'), 'подпись на сервер не уходит');
  assert.ok(srv.db.cards['6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d'], 'карточка с именем создана');
  await s.locator('button[data-close]').click();
  await page.locator('#fam-list .fam-wait').waitFor();
  assert.match(await page.locator('#fam-list').innerText(), /Аня, жена[\s\S]*ещё не открыли/);
  const code = srv.db.family[0].code;

  // жена открывает ссылку: «Иван Тестовый приглашает вас», код сразу убран из адреса
  const w = await wifePhone(srv);
  await w.page.goto(`${env.url}data/family.html#family=${code}`);
  await w.page.locator('.fm-invite h1').waitFor();
  assert.match(await w.page.locator('.fm-invite h1').innerText(), /Иван Тестовый приглашает вас/);
  assert.equal(new URL(w.page.url()).hash, '', 'код из адреса убран');
  assert.equal(await w.page.title(), 'CABINA Семья');
  await w.page.locator('[data-act=accept]').click();
  // выбор значка: 4 картинки Никиты, ярлык — «CABINA»
  await w.page.locator('.fm-pick').waitFor();
  assert.equal(await w.page.locator('.fm-icon').count(), 4);
  assert.equal(await w.page.locator('#fam-manifest').getAttribute('href'), 'family-pink.webmanifest', 'по умолчанию — розовый');
  await w.page.locator('.fm-icon[data-icon=night]').click();
  assert.equal(await w.page.locator('#fam-manifest').getAttribute('href'), 'family-night.webmanifest');
  assert.equal(await w.page.locator('#fam-touch').getAttribute('href'), '../icons/family/night-180.png');
  const man = await (await w.page.request.get(`${env.url}data/family-night.webmanifest`)).json();
  assert.equal(man.name, 'CABINA'); assert.equal(man.short_name, 'CABINA');
  for (const i of man.icons) assert.equal((await w.page.request.get(new URL(i.src, `${env.url}data/`).href)).status(), 200, i.src);
  await w.page.locator('.fm-pick [data-act=home]').click();
  await w.page.locator('.fm-card').waitFor();
  const key = await w.page.evaluate(() => localStorage.getItem('cabina-family-device'));
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);

  // второй телефон по той же ссылке — нет
  const w2 = await wifePhone(srv);
  await w2.page.goto(`${env.url}data/family.html#family=${code}`);
  await w2.page.locator('.fm-empty h1').waitFor();
  assert.match(await w2.page.locator('.fm-empty').innerText(), /Ссылка уже не работает/);
  await w2.context.close();

  // муж: статус уходит, хотя коллегам он выключен; станций нет, пока не включён «Где я»
  await resend(page, srv);
  assert.equal(srv.db.statuses['6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d']?.kind, 'rest');
  assert.equal(srv.calls('set_status').at(-1).body.p_place, null, 'станции не отправлены');
  await w.page.locator('[data-act=refresh]').click();
  await w.page.waitForFunction(() => /На отдыхе/.test(document.querySelector('.fm-card')?.innerText || ''));
  let card = await w.page.locator('.fm-card').innerText();
  assert.match(card, /Иван Тестовый[\s\S]*На отдыхе[\s\S]*до 14:00[\s\S]*обновлено/);
  assert.doesNotMatch(card, /Ольховка|Сосновка|355|2402|2ЭС5К|₽/, 'ни станций, ни номеров, ни денег');
  assert.equal(await w.page.locator('.fm-ring.r-rest').count(), 1);

  // «Где я» для Ани → станция видна
  await openFamily(page);
  await page.locator('#fam-list .fam-row').click();
  s = top(page);
  assert.match(await s.innerText(), /Открыл\(а\) ссылку/);
  await s.locator('[data-act=fam-pl]').click();
  await s.locator('[data-act=fam-pl][aria-checked=true]').waitFor();
  await s.locator('button[data-close]').first().click();
  await resend(page, srv);
  assert.equal(srv.calls('set_status').at(-1).body.p_place, 'Ольховка');
  await w.page.locator('[data-act=refresh]').click();
  await w.page.waitForFunction(() => /Ольховка/.test(document.querySelector('.fm-card')?.innerText || ''));

  // выключить всем → «Статус сейчас не показывается»
  await openFamily(page);
  await page.locator('[data-act=fam-all]').click();
  await page.locator('[data-act=fam-all][aria-checked=false]').waitFor();
  assert.equal(srv.db.statuses['6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d'], undefined, 'статус стёрт');
  await w.page.locator('[data-act=refresh]').click();
  await w.page.waitForFunction(() => /не показывается/.test(document.querySelector('.fm-card')?.innerText || ''));
  assert.equal(await w.page.locator('.fm-ring.r-none').count(), 1);

  // настройки жены: значок, тема, выйти
  await w.page.locator('[data-act=settings]').click();
  await w.page.locator('.fm-sheet').waitFor();
  assert.equal(await w.page.locator('.fm-sheet .fm-icon').count(), 4);
  assert.equal(await w.page.locator('.fm-sheet .fm-icon[data-icon=night]').getAttribute('aria-checked'), 'true');
  await w.page.locator('[data-act=theme][data-theme=dark]').click();
  assert.equal(await w.page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await w.page.locator('[data-act=leave]').click();
  await w.page.locator('[data-act=leave-yes]').click();
  await w.page.locator('.fm-empty').waitFor();
  assert.equal(await w.page.evaluate(() => localStorage.getItem('cabina-family-device')), null, 'ключ стёрт');
  assert.equal(w.wife.db.family.length, 0);

  assert.deepEqual(realErrors(errors), []);
  assert.deepEqual(realErrors(w.errors), []);
  await w.context.close();
  await context.close();
});

test('у мужа: не больше трёх, отменить приглашение, без согласия privacy-8 — сначала согласие; старый сервер', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { consents: [{ document: 'privacy-7', withdrawn_at: null }] });
  await openFamily(page);
  await page.locator('#fam-new').click();
  await top(page).locator('#fam-name').fill('Мама');
  await top(page).locator('#fam-make').click();
  // новая редакция согласия
  const c = top(page);
  await c.locator('input[type=checkbox]').first().waitFor();
  assert.match(await c.innerText(), /privacy-8[\s\S]*«Семья»/);
  for (const b of await c.locator('input[type=checkbox]').all()) await b.check();
  await c.locator('.sheet-foot .btn-primary').click();
  await top(page).locator('#fam-qr').waitFor();
  await top(page).locator('button[data-close]').click();
  await page.locator('#fam-new').click(); await top(page).locator('#fam-make').click(); await top(page).locator('#fam-qr').waitFor(); await top(page).locator('button[data-close]').click();
  await page.locator('#fam-new').click(); await top(page).locator('#fam-make').click(); await top(page).locator('#fam-qr').waitFor(); await top(page).locator('button[data-close]').click();
  await page.locator('#fam-full').waitFor();
  assert.equal(await page.locator('#fam-new').count(), 0);
  assert.equal(await page.locator('.fam-wait').count(), 3);
  assert.match(await page.locator('#fam-list').innerText(), /Мама/);
  // отменить
  await page.locator('[data-act=fam-cancel]').first().click();
  await page.locator('.dialog [data-act=yes]').click();
  await page.locator('#fam-new').waitFor();
  assert.equal(srv.db.family.length, 2);
  assert.deepEqual(realErrors(errors), []);
  await context.close();

  const o = await openApp(env);
  await ready(o.context, o.page, { familyOff: true, consents: [{ document: CUR, withdrawn_at: null }] });
  await openFamily(o.page).catch(() => {});
  await o.page.locator('#fam-off').waitFor();
  await o.context.close();
});

test('приложение жены: 320 px в обеих темах, без интернета — последний статус, мусор с сервера не рисуется', async () => {
  for (const dark of [false, true]) {
    const srv = { db: { family: [], statuses: {}, cards: {}, consents: [] } };
    const w = await wifePhone(srv, { width: 320, dark });
    await w.page.addInitScript(() => { localStorage.setItem('cabina-family-device', 'k'.repeat(43)); localStorage.setItem('cabina-family-theme', 'auto'); });
    const ME = '6f1c2a9e-0b7d-4c55-9a43-1e2f3a4b5c6d';
    w.wife.db.cards[ME] = { user_id: ME, name: 'Константин Длиннофамильный<img src=x onerror=alert(1)>', avatar: { evil: '<script>' } };
    w.wife.db.statuses[ME] = { kind: 'trip', place: 'Большая Каменная Станция', dest: 'Очень Длинное Название Станции', part: 'morning', note: null, until_at: null, updated_at: '2026-10-20T08:10:00Z' };
    w.wife.db.family.push({ id: 'aaaaaaaa-0000-4000-8000-000000000999', created_at: NOW, expires_at: null, joined_at: NOW, show_status: true, show_place: true, code: null, device: 'k'.repeat(43) });
    await w.page.goto(`${env.url}data/family.html`);
    await w.page.waitForFunction(() => /В пути/.test(document.querySelector('.fm-card')?.innerText || ''));
    assert.equal(await w.page.locator('.fm-card img').count(), 0, 'разметка из имени не стала элементом');
    assert.match(await w.page.locator('.fm-card').innerText(), /Большая Каменная Станция → Очень Длинное Название Станции · с утра/);
    assert.ok(await noScrollX(w.page), `320 px без прокрутки вбок (${dark ? 'тёмная' : 'светлая'})`);
    if (process.env.CABINA_SHOTS) await w.page.screenshot({ path: `${process.env.CABINA_SHOTS}/family-${dark ? 'dark' : 'light'}.png`, fullPage: true });
    // без интернета: последний статус и пометка
    await w.context.route('https://api.cabina-app.ru/**', (r) => r.abort());
    await w.page.reload();
    await w.page.locator('.fm-err').waitFor();
    assert.match(await w.page.locator('.fm-err').innerText(), /Нет интернета/);
    assert.match(await w.page.locator('.fm-card').innerText(), /В пути/);
    assert.deepEqual(w.errors.filter((e) => !/Failed to load resource|ERR_FAILED/.test(e)), []);
    await w.context.close();
  }
  // без ссылки и ключа — объяснение, где взять ссылку
  const w = await wifePhone({ db: { family: [], statuses: {}, cards: {}, consents: [] } });
  await w.page.goto(`${env.url}data/family.html`);
  assert.match(await w.page.locator('.fm-empty').innerText(), /Настройки аккаунта → «Семья»/);
  await w.context.close();
  // CSP страницы — своя, как у основного приложения: скрипты только свои, запросы — только к своему сайту и серверу
  const html = readFileSync(new URL('../../data/family.html', import.meta.url), 'utf8');
  assert.match(html, /script-src 'self';/);
  assert.match(html, /connect-src 'self' https:\/\/api\.cabina-app\.ru;/);
  assert.doesNotMatch(html, /<script(?![^>]*src=)/, 'скриптов внутри страницы нет');
});
