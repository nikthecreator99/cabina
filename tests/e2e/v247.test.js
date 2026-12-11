// Браузерные проверки CABINA 2.47 (Никита 29.11.2026: «сделай как ты придумал» по разбору экранов):
// новая поездка («Обратно?», «Сейчас», вид отдыха — после конца работы, «Ещё», номера локомотивов), «Скоро явка» без 0 ₽,
// значок ВУ-45, отвлечения «За свой счёт» и «Другое», «Режим труда и отдыха» под календарём статистики, тарифные ставки
// строками и «Заполнить по расчётному листку», копия в одно нажатие. 320 и 390 px, обе темы, очень крупный текст.
// Все данные выдуманные. «Сейчас» — 20.10.2026 12:00 МСК (helpers.js). Снимки — если задать CABINA_SHOTS=папка.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, waitNoLayers, openSettings, text } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
const layerFits = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('#layers .layer')].at(-1); const s = l?.querySelector('.sheet-body, .dialog') || l; return !s || s.scrollWidth <= s.clientWidth + 1; });
const shot = async (page, name) => { if (process.env.CABINA_SHOTS) await page.waitForTimeout(500), await page.screenshot({ path: `${process.env.CABINA_SHOTS}/${name}.png` }); };
const PAY = { mode: 'tariff', rates: [{ from: null, rate: 287.4 }], bonus: 10, harm: 4, night: 40, rk: 20, sn: 50, union: 1, sickDay: 2900 };
const R1 = { id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 120 };

// октябрь: 17-го — 13,5 ч подряд (п. 16), 18-го дома только 10 ч до явки (п. 43); 20-го ночью приехали в Ольховку на отдых
const TRIPS = [
  { id: 'a', routeId: 'r1', start: '2026-10-17T06:00', end: '2026-10-17T19:30', restType: 'home', homeChoice: 'queue', locoType: '2ЭС5К', locoNumber: '355' },
  { id: 'b', routeId: 'r1', start: '2026-10-18T08:00', end: '2026-10-18T14:00', restType: 'home', homeChoice: 'queue', locoType: '2ЭС5К', locoNumber: '412' },
  { id: 'c', routeId: 'r1', start: '2026-10-19T00:00', end: '2026-10-19T06:00', restType: 'home', homeChoice: 'queue', locoType: '2ЭС5К', locoNumber: '355' },
  { id: 'd', routeId: 'r1', start: '2026-10-19T22:00', end: '2026-10-20T04:00', restType: 'turnaround', locoType: '2ЭС5К', locoNumber: '355' },
];

async function prep(page, { theme = 'dark', size = 'm', wd = 390, trips = TRIPS, absences = [] } = {}) {
  await seed(page, { routes: [R1], trips, absences, settings: { theme, textSize: size, pay: { main: PAY } } });
  await page.reload(); await page.waitForSelector('.screen');
  await page.setViewportSize({ width: wd, height: 820 });
}

test('новая поездка: «Обратно?», отдых после конца работы, «Ещё»', async () => {
  const { context, page, errors } = await openApp(env);
  await prep(page);
  await page.locator('[data-act=add-trip]').first().click();
  const f = top(page);
  await f.locator('#tf-sd').waitFor();
  // после отдыха в Ольховке — обратный участок сразу в поле, рядом ✓ (2.49.1)
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  assert.match(await f.locator('#tf-route-why').innerText(), /подставили обратный/);
  assert.equal(await f.locator('#tf-back-ok').count(), 1);
  assert.equal(await f.locator('#tf-rest-field').isHidden(), true, 'вид отдыха — только когда есть конец работы');
  // явка вписывается руками (кнопки «Сейчас» убраны в 2.49)
  assert.equal(await f.locator('[data-act=tf-now]').count(), 0);
  await f.locator('#tf-st').fill('12:00');
  await f.locator('#tf-st').dispatchEvent('change');
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/, 'явка после отдыха — «обратно» остаётся');
  // ✓ — «да, верно»: кнопка уходит, участок остаётся
  await f.locator('#tf-back-ok').click();
  await f.locator('#tf-back-ok').waitFor({ state: 'detached' });
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  assert.equal(await f.locator('#tf-route-why').innerText(), '', '2.51: без пояснения «для чего»');
  assert.match(await f.locator('[data-act=save-trip]').innerText(), /В путь/);
  // 2.51 (Никита): пометок «для чего» больше нет
  assert.doesNotMatch(await f.innerText(), /для километров, доплат и дома отдыха/);
  // «Ещё» — редкое кнопками
  for (const sel of ['[data-act=add-pass]', '#tf-add-routeno', '#tf-add-meter']) assert.equal(await f.locator(`#tf-more ${sel}`).count(), 1, sel);
  // 2.53.7: «Добавить участок» — внизу блока «Локомотив и поезд», а не в «Ещё»
  assert.equal(await f.locator('section[aria-label="Локомотив и поезд"] #tf-train-field ~ #tf-add-leg').count(), 1);
  // номеров локомотивов не предлагаем (2.49)
  await f.locator('#tf-type-quick [data-type="2ЭС5К"]').click();
  assert.equal(await f.locator('[data-lnum]').count(), 0);
  // конец работы — появляется выбор отдыха
  await f.locator('#tf-ed').fill('2026-10-20'); await f.locator('#tf-et').fill('18:00');
  await f.locator('#tf-et').dispatchEvent('change');
  await page.waitForFunction(() => !document.querySelector('#tf-rest-field')?.hidden);
  assert.match(await f.locator('[data-act=save-trip]').innerText(), /Сохранить/);
  await shot(page, 'v247-form');
  assert.ok(await layerFits(page));
  assert.deepEqual(errors, []);
  await context.close();
});

test('«Скоро явка» — без 0 ₽, у ВУ-45 свой значок', async () => {
  const { context, page, errors } = await openApp(env);
  await prep(page, { trips: [...TRIPS, { id: 'p', routeId: 'r1', start: '2026-10-21T08:00', end: '', restType: null }] });
  const card = page.locator('.trip[data-id=p]');
  await card.waitFor();
  assert.match(await card.innerText(), /Явка в 08:00/);
  assert.doesNotMatch(await card.innerText(), /₽/);
  await page.locator('.tab[data-tab=extra]').click();
  const vu = await page.locator('[data-key=vu45] .ico').innerHTML();
  const notes = await page.locator('[data-key=notes] .ico').innerHTML().catch(() => '');
  assert.notEqual(vu, notes);
  assert.deepEqual(errors, []);
  await context.close();
});

test('«За свой счёт» и «Другое»: норма не уменьшается, пояснение про доплату', async () => {
  const { context, page, errors } = await openApp(env);
  await prep(page);
  const norm0 = await text(page, '#hero-norm');
  await page.locator('[data-act=absences]').click();
  let f = top(page);
  await f.locator('.type-pick button[data-type=unpaid]').click();
  await f.locator('#af-start').fill('2026-10-26'); await f.locator('#af-end').fill('2026-10-27');
  await f.locator('#af-end').dispatchEvent('change');
  assert.match(await f.locator('#af-unpaid').innerText(), /Норма не уменьшится[\s\S]*доплату за недоработку/);
  assert.equal(await f.locator('#af-hours-field').isHidden(), true);
  await f.locator('[data-act=save-abs]').click();
  await waitNoLayers(page);
  assert.equal(await text(page, '#hero-norm'), norm0, 'норма та же');
  // «Другое» — своё название и выключатель «вычитать из нормы»
  await page.locator('[data-act=absences]').click();
  await top(page).locator('[data-act=al-new]').click();
  f = top(page);
  await f.locator('.type-pick button[data-type=other]').click();
  assert.equal(await f.locator('#af-name').isVisible(), true);
  await f.locator('[data-act=save-abs]').click();
  assert.equal(await f.locator('#af-name').isVisible(), true, 'без названия не сохраняется');
  await shot(page, 'v247-abs');
  assert.deepEqual(errors, []);
  await context.close();
});

test('статистика: «Режим труда и отдыха» под календарём, «Подробнее» и справка PDF', async () => {
  const { context, page, errors } = await openApp(env);
  await prep(page);
  await page.locator('.hero[data-act=stats]').first().click();
  const blk = page.locator('#st-rto');
  await blk.waitFor();
  // сразу под календарём
  const prev = await page.evaluate(() => document.querySelector('#st-rto').previousElementSibling?.innerText || '');
  assert.match(prev, /Календар|работа/i);
  assert.match(await blk.innerText(), /Непрерывная работа больше 12 ч[\s\S]*17 октября[\s\S]*Домашний отдых меньше 16 ч[\s\S]*17 октября: отдых 12 ч 30/);
  assert.equal(await blk.locator('.rto-row[data-k=cont] .rto-n').innerText(), '1');
  await page.locator('#rto-more').click();
  assert.match(await top(page).innerText(), /приказу Минтранса № 339[\s\S]*1 ч 30/);
  await top(page).locator('button[data-close]').first().click();
  await waitNoLayers(page);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('#rto-pdf').click()]);
  assert.match(dl.suggestedFilename(), /^CABINA-rezhim-.+\.pdf$/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('тарифные ставки: строки раскрываются, «Заполнить по расчётному листку»', async () => {
  const { context, page, errors } = await openApp(env);
  await prep(page);
  await page.evaluate(async () => (await import('./js/forms.js')).openTariffs('tr-slip'));
  await page.locator('#tr-slip').waitFor();
  assert.equal(await page.locator('#pf-rate').inputValue(), '287,40');
  assert.match(await text(page, '#pay-add'), /ночные 40\s%[\s\S]*районный 20\s%/);
  assert.equal(await page.locator('#pf-night').count(), 0, 'надбавки свёрнуты');
  await page.locator('#pay-add [data-act=tr-sec]').click();
  await page.locator('#pf-night').waitFor();
  // листок — выдуманный, собирается здесь же
  const doc = await context.newPage();
  await doc.setViewportSize({ width: 1050, height: 600 });
  await doc.setContent('<style>body{font:28px Arial;margin:32px}p{margin:10px 0}</style><p>Расчетный листок за октябрь месяц 2026 года</p><p>Оклад/Тариф 291,50</p><p>октябрь Оплата 004L 150,00/ 43725,00</p><p>октябрь ДоплНочн 023L 50,00/ 40,00 5830,00</p><p>октябрь РайонКоэф 026A 25,00 10000,00</p><p>Всего начислено 59555,00</p>');
  const pdf = await doc.pdf({ width: '1050px', height: '600px' });
  await doc.close();
  await page.locator('#tr-slip-file').setInputFiles({ name: 'list.pdf', mimeType: 'application/pdf', buffer: pdf });
  await page.locator('#slip-apply').waitFor({ timeout: 45000 });
  const dlg = top(page);
  assert.match(await dlg.innerText(), /октябрь 2026[\s\S]*Тарифная ставка[\s\S]*291,50[\s\S]*Районный коэффициент[\s\S]*25 %/);
  assert.equal(await dlg.locator('input[data-k=night]').isChecked(), false, 'совпадает — не отмечено');
  await page.locator('#slip-apply').click();
  await page.waitForFunction(() => document.querySelector('#pf-rate')?.value === '291,50');
  assert.match(await text(page, '.tr-rate'), /с 1 октября 2026/);
  assert.equal(await page.locator('#pf-rk').inputValue(), '25');
  const pay = await page.evaluate(async () => (await import('./js/store.js')).S.settings.pay.main.rates);
  assert.deepEqual(pay.map((r) => [r.from, r.rate]), [[null, 287.4], ['2026-10-01', 291.5]]);
  // справка о больничном открывается своей строкой
  await page.evaluate(async () => (await import('./js/forms.js')).openTariffs('pay-sick'));
  await page.locator('#pay-sick-help').waitFor();
  assert.deepEqual(errors, []);
  await context.close();
});

test('копия: карточка, вторая копия без вопроса, частота напоминания', async () => {
  const { context, page, errors } = await openApp(env);
  await prep(page);
  await page.evaluate(async () => (await import('./js/store.js')).saveBackupInfo({ lastAt: Date.now() - 9 * 86400000, since: Date.now() - 30 * 86400000, snoozeUntil: 0 }));
  await page.reload(); await page.waitForSelector('.screen');
  assert.match(await text(page, '.nag'), /9 дней назад/);
  await openSettings(page, 'set-data');
  assert.match(await text(page, '#bk-card'), /Последняя копия — 9 дней назад/);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#bk-send').click()]);
  assert.match(dl.suggestedFilename(), /^cabina-backup-/);
  await page.waitForFunction(() => /сегодня/.test(document.querySelector('#bk-card')?.innerText || ''));
  await page.locator('#bk-every [data-v="30"]').click();
  await page.waitForFunction(() => document.querySelector('#bk-every [data-v="30"]')?.getAttribute('aria-pressed') === 'true');
  assert.equal(await page.evaluate(async () => (await import('./js/store.js')).S.backup.every), 30);
  assert.deepEqual(errors, []);
  await context.close();
});

for (const theme of ['dark', 'light']) {
  test(`320 px, очень крупный текст, ${theme}: форма, ставки, статистика, копия без сдвига вбок`, async () => {
    const { context, page, errors } = await openApp(env);
    await prep(page, { theme, size: 'xl', wd: 320 });
    await page.locator('[data-act=add-trip]').first().click();
    await top(page).locator('#tf-sd').waitFor();
    assert.ok(await layerFits(page), 'форма');
    await shot(page, `v247-form-${theme}-320`);
    await top(page).locator('button[data-close]').first().click();
    const leave = top(page).getByRole('button', { name: /Выйти|Не сохранять|Закрыть без/ });
    if (await leave.count()) await leave.first().click();
    await waitNoLayers(page);
    await page.evaluate(async () => (await import('./js/forms.js')).openTariffs('pay-add'));
    await page.locator('#pf-night').waitFor();
    assert.ok(await fits(page), 'ставки');
    await shot(page, `v247-rates-${theme}-320`);
    await page.locator('.screen .page-head [data-act=back]').click();
    await page.locator('.screen .page-head [data-act=back]').click().catch(() => {});
    await page.locator('.tab[data-tab=home]').click();
    await page.locator('.hero[data-act=stats]').first().click();
    await page.locator('#st-rto').scrollIntoViewIfNeeded();
    assert.ok(await fits(page), 'статистика');
    await shot(page, `v247-rto-${theme}-320`);
    await openSettings(page, 'set-data');
    assert.ok(await fits(page), 'копия');
    assert.deepEqual(errors, []);
    await context.close();
  });
}
