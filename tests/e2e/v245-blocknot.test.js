// Браузерные проверки CABINA 2.45 (просьба Никиты 28.11.2026): поездки из «Блокнота машиниста».
// Файл выдуманный (tests/fixtures/make-blocknot.py). «Сейчас» — 20.10.2026 12:00 МСК (helpers.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { startEnv, openApp, seed, waitNoLayers, openSettings, closeTop } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const FILE = fileURLToPath(new URL('../fixtures/blocknot-sample.sqlite', import.meta.url));
const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const SHOTS = process.env.CABINA_SHOTS;

async function look(page, theme, text) {
  await page.evaluate(async ({ theme, text }) => {
    const s = await import('./js/store.js');
    await s.saveSettings({ theme, textSize: text });
    localStorage.setItem('cabina-text', text);
  }, { theme, text });
  await page.reload();
  await page.waitForSelector('.screen');
}

test('Блокнот: окно по месяцам, «уже есть», «Снять все», добавление, участки с нормами; повтор — ничего нового', async () => {
  const A = await openApp(env);
  // одна поездка уже записана в CABINA — в окне она «уже есть»
  await seed(A.page, { trips: [{ id: 'mine', routeLabel: 'Сосновка → Ольховка', start: '2026-10-01T09:00', end: '2026-10-01T15:00' }] });
  await openSettings(A.page, 'set-data');
  assert.match(await A.page.locator('#bn-import-row').innerText(), /Перенести поездки из «Блокнота машиниста»/);
  await A.page.locator('#bn-import').setInputFiles(FILE);
  await A.page.waitForSelector('.imp-list');
  const pv = top(A.page);
  const txt = await pv.innerText();
  assert.match(txt, /Поездки из «Блокнота машиниста»[\s\S]*Проверьте поездки/);
  assert.match(txt, /Новых: 405 · уже есть: 1/);
  assert.match(txt, /Октябрь 2026 · 6/);
  assert.match(txt, /пассажиром \(поезд 8809\) без времени/);
  assert.match(txt, /время смены примерное/);
  assert.equal(await pv.locator('.imp-row').count(), 406);
  // свежие сверху: первый месяц — октябрь 2026
  assert.match(await pv.locator('.imp-month').first().innerText(), /Октябрь 2026/);
  assert.match(await A.page.locator('#imp-add').innerText(), /Добавить 405 поездок/);
  await A.page.locator('#imp-all').click();
  assert.match(await A.page.locator('#imp-add').innerText(), /Ничего не выбрано/);
  assert.equal(await A.page.locator('#imp-all').innerText(), 'Выбрать все новые');
  await A.page.locator('#imp-all').click();
  assert.match(await A.page.locator('#imp-add').innerText(), /Добавить 405 поездок/);
  const t0 = Date.now();
  await A.page.locator('#imp-add').click();
  await waitNoLayers(A.page);
  await A.page.locator('.toast', { hasText: 'Добавлено 405 поездок' }).waitFor();
  assert.ok(Date.now() - t0 < 15000, 'добавление 405 поездок не тянется');
  const got = await A.page.evaluate(async () => {
    const s = await import('./js/store.js');
    const db = await import('./js/db.js');
    const saved = await db.getAll?.('trips');
    const by = (x) => s.S.trips.find((t) => t.start === x);
    return {
      n: s.S.trips.length, ids: new Set(s.S.trips.map((t) => t.id)).size, saved: saved ? saved.length : null,
      routes: s.S.routes.map((r) => [r.from, r.to, r.distanceKm, r.weightNorm, r.lengthNorm]).sort(),
      pass: by('2026-10-05T10:00').passenger.map((p) => [p.start, p.end, p.train]), passRoute: s.routeOf(by('2026-10-05T10:00')),
      leg: s.routeOf(by('2026-10-11T00:00')), back: s.routeOf(by('2026-10-07T06:00')), loco: s.locosText(by('2026-10-03T20:00')),
    };
  });
  assert.equal(got.n, 406);
  assert.equal(got.ids, 406);
  if (got.saved != null) assert.equal(got.saved, 406, 'всё записано в память телефона');
  assert.deepEqual(got.routes, [['Ольховка', 'Берёзово', 80, 5999, 71], ['Сосновка', 'Ольховка', 120, 5999, 71]], '«туда» и «обратно» — один участок');
  assert.deepEqual(got.pass, [['2026-10-05T10:00', '2026-10-05T14:00', '6515']]);
  assert.equal(got.passRoute, 'Сосновка → Ольховка');
  assert.equal(got.leg, 'Сосновка → Ольховка → Берёзово');
  assert.equal(got.back, 'Ольховка → Сосновка');
  assert.equal(got.loco, '№0123', 'серию не придумываем — только номер');
  // тот же файл ещё раз — всё «уже есть», ничего не выбрано
  await openSettings(A.page, 'set-data');
  await A.page.locator('#bn-import').setInputFiles(FILE);
  await A.page.waitForSelector('.imp-list');
  assert.match(await A.page.locator('#imp-add').innerText(), /Ничего не выбрано/);
  assert.ok(await A.page.locator('#imp-add').isDisabled());
  assert.deepEqual(A.errors, []);
  await A.context.close();
});

test('Блокнот: не тот файл — понятное сообщение; 320 px, крупный текст, обе темы', async () => {
  const A = await openApp(env);
  await openSettings(A.page, 'set-data');
  await A.page.locator('#bn-import').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(2000, 7) });
  await A.page.locator('.toast', { hasText: 'Это не файл базы данных' }).waitFor();
  for (const theme of ['dark', 'light']) {
    await look(A.page, theme, 'xl');
    await A.page.setViewportSize({ width: 320, height: 700 });
    await openSettings(A.page, 'set-data');
    await A.page.locator('#bn-import-row').scrollIntoViewIfNeeded();
    assert.ok(await fits(A.page));
    if (SHOTS) await A.page.screenshot({ path: `${SHOTS}/bn-row-${theme}.png` });
    await A.page.locator('#bn-import').setInputFiles(FILE);
    await A.page.waitForSelector('.imp-list');
    assert.ok(await fits(A.page));
    const box = await top(A.page).locator('.imp-row').first().boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320, 'строка поездки помещается');
    if (SHOTS) await A.page.screenshot({ path: `${SHOTS}/bn-preview-${theme}.png` });
    await closeTop(A.page);
    await waitNoLayers(A.page);
  }
  assert.deepEqual(A.errors, []);
  await A.context.close();
});

// 2.45.2: на Андроиде выбор файла уводит приложение в фон, и оно «просыпается» раньше, чем приходит файл.
// Раньше пробуждение перерисовывало экран, поле выбора заменялось — и файл терялся («выкидывает обратно»).
test('Андроид: возврат из выбора файла не теряет файл (Блокнот, таблица)', async () => {
  const A = await openApp(env);
  await openSettings(A.page, 'set-data');
  const wake = () => A.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  let fc = A.page.waitForEvent('filechooser');
  await A.page.locator('#bn-import-row').click();
  let chooser = await fc;
  await wake();
  await chooser.setFiles(FILE);
  await A.page.waitForSelector('.imp-list');
  await closeTop(A.page);
  await waitNoLayers(A.page);
  // и второй раз подряд — тоже
  fc = A.page.waitForEvent('filechooser');
  await A.page.locator('#bn-import-row').click();
  chooser = await fc;
  await wake();
  await chooser.setFiles(FILE);
  await A.page.waitForSelector('.imp-list');
  await closeTop(A.page);
  await A.close?.();
});
