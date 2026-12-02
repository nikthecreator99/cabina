// Браузерные проверки CABINA 2.51 (просьбы Никиты 30.11.2026 по форме новой поездки): без «По фото», «Получить от напарника»
// без свечения, виды движения «в одно лицо» (грузовой, пассажирский, манёвры) и процент доплаты прямо в форме, участок
// у следования пассажиром, новая кнопка ожидания, форма блоками без пояснений «для чего». 320 px с очень крупным текстом,
// обе темы. Данные выдуманные; «сейчас» — 20.10.2026 12:00.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const layerFits = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('#layers .layer')].at(-1); const s = l?.querySelector('.sheet-body, .dialog') || l; return !s || s.scrollWidth <= s.clientWidth + 1; });
const R1 = { id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 120 };
const R2 = { id: 'r2', from: 'Ольховка', to: 'Берёзовка', distanceKm: 90 };

async function prep(page, { theme = 'dark', size = 'm', wd = 390, settings = {} } = {}) {
  await seed(page, { routes: [R1, R2], settings: { theme, textSize: size, ...settings } });
  await page.reload(); await page.waitForSelector('.screen');
  await page.setViewportSize({ width: wd, height: 820 });
  await page.locator('[data-act=add-trip]').first().click();
  const f = top(page); await f.locator('#tf-sd').waitFor();
  return f;
}
const trips = (page) => page.evaluate(async () => (await import('./js/store.js')).S.trips);
const closed = (page) => page.waitForFunction(() => !document.querySelector('#layers .layer:not(.closing)'));

test('нет «По фото», «Получить от напарника» без свечения, нет пояснений «для чего»', async () => {
  const { context, page, errors } = await openApp(env);
  const f = await prep(page);
  assert.equal(await f.locator('[data-act=tf-scan]').count(), 0, 'кнопки «По фото» нет');
  const imp = f.locator('.tf-import[data-act=tf-receive]');
  assert.match(await imp.innerText(), /Получить от напарника/);
  assert.equal(await imp.evaluate((b) => getComputedStyle(b).boxShadow), 'none', 'без свечения');
  const body = await f.locator('.sheet-body').innerText();
  for (const t of ['когда пришли на работу', 'для заметок, наград', 'для доплаты за тяжёлый', 'пусто — поездка «в пути»', 'для километров, доплат']) assert.ok(!body.includes(t), `нет «${t}»`);
  assert.equal(await f.locator('.tf-sec').count(), 3, 'три блока: время, участок, локомотив');
  await imp.click();
  await page.waitForFunction(() => /напарника/i.test([...document.querySelectorAll('#layers .layer:not(.closing)')].at(-1)?.querySelector('h2')?.textContent || ''));
  // «Назад» (стрелка, не крестик) возвращает в форму, введённое не теряется
  const head = top(page).locator('.sheet-head [data-close]');
  assert.equal(await head.getAttribute('aria-label'), 'Назад');
  await head.click();
  await page.waitForFunction(() => document.querySelectorAll('#layers .layer:not(.closing)').length === 1);
  assert.equal(await top(page).locator('#tf-sd').count(), 1, 'форма поездки на месте');
  assert.deepEqual(errors, []);
  await context.close();
});

test('«в одно лицо»: три вида, процент спрашивается один раз прямо в форме, поездка и доплата', async () => {
  const { context, page, errors } = await openApp(env);
  let f = await prep(page, { settings: { pay: { main: { mode: 'tariff', rates: [{ from: null, rate: 400 }] } } } });
  await f.locator('#tf-kind').click();
  const labels = await f.locator('#tf-kind-list [data-kchoice]').allInnerTexts();
  for (const t of ['Грузовой (в одно лицо)', 'Пассажирский (в одно лицо)', 'Манёвры (в одно лицо)']) assert.ok(labels.some((l) => l.startsWith(t)), t);
  assert.equal(await f.locator('[data-kchoice=reserve-solo]').count(), 0, 'у резерва нет');
  await f.locator('[data-kchoice=shunt-solo]').click();
  assert.match(await f.locator('#tf-kind-label').innerText(), /Манёвры \(в одно лицо\)/);
  assert.match(await f.locator('#tf-solo-ask').innerText(), /Какая у вас доплата за работу в одно лицо/);
  await f.locator('#tf-solo-pct').fill('150');
  await f.locator('[data-act=solo-save]').click();
  assert.match(await page.locator('.toast').last().innerText(), /от 1 до 100/);
  await f.locator('#tf-solo-pct').fill('20,5');
  await f.locator('[data-act=solo-save]').click();
  await page.waitForFunction(() => !document.querySelector('#tf-solo-pct'));
  assert.equal(await page.evaluate(async () => (await import('./js/store.js')).S.settings.pay.main.solo), 20.5);
  await f.locator('#tf-sd').fill('2026-10-19'); await f.locator('#tf-st').fill('08:00');
  await f.locator('#tf-ed').fill('2026-10-19'); await f.locator('#tf-et').fill('18:00'); await f.locator('#tf-et').dispatchEvent('change');
  await f.locator('[data-rest=home]').click();
  await f.locator('[data-choice=queue]').click();
  await f.locator('[data-act=save-trip]').click();
  await closed(page);
  const t = (await trips(page))[0];
  assert.equal(t.kind, 'shunt'); assert.equal(t.solo, true);
  // доплата: 20,5% × 400 ₽ × 10 ч = 820 ₽ строкой «Работа в одно лицо»
  const line = await page.evaluate(async () => {
    const { payMonth } = await import('./js/pay.js'); const s = await import('./js/store.js');
    const r = payMonth(2026, 10, s.S.trips, s.S.absences, s.myPay(), s.statsOf);
    return r.lines.find((l) => l.key === 'solo');
  });
  assert.equal(line.amount, 820); assert.equal(line.hours, 10);
  // вторая поездка «в одно лицо» — больше не спрашиваем; обычный грузовой — «solo» не сохраняется
  await page.locator('[data-act=add-trip]').first().click();
  f = top(page); await f.locator('#tf-sd').waitFor();
  assert.match(await f.locator('#tf-kind-label').innerText(), /в одно лицо/, 'по умолчанию — самый частый вид');
  assert.equal(await f.locator('#tf-solo-pct').count(), 0);
  await f.locator('#tf-kind').click(); await f.locator('[data-kchoice=freight]').click();
  await f.locator('#tf-sd').fill('2026-10-20'); await f.locator('#tf-st').fill('01:00');
  await f.locator('#tf-ed').fill('2026-10-20'); await f.locator('#tf-et').fill('05:00'); await f.locator('#tf-et').dispatchEvent('change');
  await f.locator('[data-rest=home]').click(); await f.locator('[data-choice=queue]').click();
  await f.locator('[data-act=save-trip]').click(); await closed(page);
  const t2 = (await trips(page)).find((x) => x.start === '2026-10-20T01:00');
  assert.equal(t2.kind, 'freight'); assert.ok(!('solo' in t2));
  assert.deepEqual(errors, []);
  await context.close();
});

test('«Не знаю, позже» — поле убирается до следующего раза, в «Ставках» есть строка', async () => {
  const { context, page, errors } = await openApp(env);
  const f = await prep(page);
  await f.locator('#tf-kind').click(); await f.locator('[data-kchoice=freight-solo]').click();
  await f.locator('[data-act=solo-later]').click();
  assert.equal(await f.locator('#tf-solo-pct').count(), 0);
  await f.locator('#tf-kind').click(); await f.locator('[data-kchoice=passenger-solo]').click();
  assert.equal(await f.locator('#tf-solo-pct').count(), 0, 'в этой поездке больше не спрашиваем');
  const { PAY_FIELDS } = await page.evaluate(async () => ({ PAY_FIELDS: (await import('./js/pay.js')).PAY_FIELDS.map((x) => x.k) }));
  assert.ok(PAY_FIELDS.includes('solo'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('участок у следования пассажиром и новая кнопка ожидания', async () => {
  const { context, page, errors } = await openApp(env);
  const f = await prep(page);
  await f.locator('#tf-sd').fill('2026-10-19'); await f.locator('#tf-st').fill('08:00');
  await f.locator('#tf-ed').fill('2026-10-19'); await f.locator('#tf-et').fill('18:00'); await f.locator('#tf-et').dispatchEvent('change');
  await f.locator('[data-act=add-pass]').click();
  const wait = f.locator('#tf-add-wait');
  assert.match(await wait.innerText(), /Добавить ожидание поезда/);
  assert.equal(await wait.evaluate((b) => getComputedStyle(b).boxShadow), 'none');
  await f.locator('[data-act=pass-route]').click();
  await top(page).locator('.sec-pick[data-rid=r2]').click();
  await page.waitForFunction(() => document.querySelectorAll('#layers .layer:not(.closing)').length === 1);
  assert.match(await f.locator('[data-act=pass-route]').innerText(), /Ольховка → Берёзовка/);
  const p = f.locator('#tf-pass .interval[data-kind=pass]');
  await p.locator('[data-pf=st]').fill('14:00'); await p.locator('[data-pf=et]').fill('17:00'); await p.locator('[data-pf=et]').dispatchEvent('change');
  await wait.click();
  // ожидание: окончание = начало следования, начало пустое, и поле времени само не открывается
  assert.equal(await p.locator('.iv-wait [data-pf=et]').inputValue(), '14:00');
  assert.equal(await p.locator('.iv-wait [data-pf=st]').inputValue(), '');
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'BODY');
  await p.locator('.iv-wait [data-pf=st]').fill('13:00'); await p.locator('.iv-wait [data-pf=st]').dispatchEvent('change');
  await f.locator('[data-act=pass-fold]').click();
  assert.match(await f.locator('#tf-pass .interval.short').innerText(), /Ольховка → Берёзовка/, 'участок — в свёрнутой карточке');
  await f.locator('[data-rest=home]').click(); await f.locator('[data-choice=queue]').click();
  await f.locator('[data-act=save-trip]').click(); await closed(page);
  const t = (await trips(page))[0];
  assert.equal(t.passenger[0].routeId, 'r2');
  assert.equal(t.passenger[0].routeLabel, 'Ольховка → Берёзовка');
  assert.equal(t.waiting.length, 1);
  // правка: участок следования на месте
  await page.evaluate(async (id) => (await import('./js/forms.js')).openTripForm(id), t.id);
  const f2 = top(page); await f2.locator('#tf-sd').waitFor();
  await f2.locator('#tf-pass .interval.short').click();
  assert.match(await f2.locator('[data-act=pass-route]').innerText(), /Ольховка → Берёзовка/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('вся поездка — пассажиром: явку и конец работы не вписываем, «Завершить поездку» и вопрос', async () => {
  const { context, page, errors } = await openApp(env);
  const f = await prep(page, { settings: { pay: { main: { mode: 'tariff', rates: [{ from: null, rate: 400 }] } } } });
  assert.match(await f.locator('[data-act=save-trip]').innerText(), /В путь/);
  await f.locator('[data-act=add-pass]').click();
  const p = f.locator('#tf-pass .interval[data-kind=pass]');
  await f.locator('#tf-add-wait').click();
  await p.locator('.iv-wait [data-pf=sd]').fill('2026-10-19'); await p.locator('.iv-wait [data-pf=st]').fill('07:30');
  await p.locator('.iv-wait [data-pf=ed]').fill('2026-10-19'); await p.locator('.iv-wait [data-pf=et]').fill('09:00'); await p.locator('.iv-wait [data-pf=et]').dispatchEvent('change');
  const ps = p.locator('[data-pf=st]').last(), pe = p.locator('[data-pf=et]').last();
  await p.locator('[data-pf=sd]').last().fill('2026-10-19'); await ps.fill('09:00');
  await p.locator('[data-pf=ed]').last().fill('2026-10-19'); await pe.fill('13:00'); await pe.dispatchEvent('change');
  const whole = f.locator('[data-act=pass-whole]');
  assert.equal(await whole.getAttribute('aria-pressed'), 'false');
  assert.equal(await whole.evaluate((b) => getComputedStyle(b).boxShadow), 'none');
  await whole.click();
  assert.equal(await f.locator('[data-act=pass-whole]').getAttribute('aria-pressed'), 'true');
  assert.equal(await f.locator('#tf-st').inputValue(), '07:30', 'явка — от начала ожидания');
  assert.equal(await f.locator('#tf-sd').inputValue(), '2026-10-19');
  assert.equal(await f.locator('#tf-et').inputValue(), '13:00', 'конец работы — окончание следования');
  assert.match(await f.locator('[data-act=save-trip]').innerText(), /Завершить поездку/);
  // следование поменяли — конец работы за ним
  await f.locator('#tf-pass [data-pf=et]').last().fill('13:30'); await f.locator('#tf-pass [data-pf=et]').last().dispatchEvent('change');
  assert.equal(await f.locator('#tf-et').inputValue(), '13:30');
  await f.locator('[data-rest=home]').click(); await f.locator('[data-choice=queue]').click();
  await f.locator('[data-act=save-trip]').click();
  const dlg = top(page);
  assert.match(await dlg.innerText(), /только следование пассажиром\?/);
  assert.match(await dlg.innerText(), /6 ч/);
  await dlg.getByRole('button', { name: 'Исправить' }).click();
  assert.equal((await trips(page)).length, 0, '«Исправить» — не сохраняем');
  await f.locator('[data-act=save-trip]').click();
  await top(page).getByRole('button', { name: 'Да', exact: true }).click();
  await closed(page);
  const t = (await trips(page))[0];
  assert.equal(t.start, '2026-10-19T07:30'); assert.equal(t.end, '2026-10-19T13:30');
  // оплата: всё — следование и ожидание, работы на локомотиве нет
  const lines = await page.evaluate(async () => {
    const { payMonth } = await import('./js/pay.js'); const s = await import('./js/store.js');
    return payMonth(2026, 10, s.S.trips, s.S.absences, s.myPay(), s.statsOf).lines.map((l) => [l.key, l.hours]);
  });
  const h = Object.fromEntries(lines);
  assert.ok(!h.base, 'нет оплаты по тарифу на локомотиве: ' + JSON.stringify(lines));
  assert.equal(h.pass, 4.5); assert.equal(h.wait, 1.5);
  // правка: отметка на месте, кнопка — «Сохранить»
  await page.evaluate(async (id) => (await import('./js/forms.js')).openTripForm(id), t.id);
  const f2 = top(page); await f2.locator('#tf-sd').waitFor();
  await f2.locator('#tf-pass .interval.short').click().catch(() => {});
  assert.equal(await f2.locator('[data-act=pass-whole]').getAttribute('aria-pressed'), 'true');
  assert.match(await f2.locator('[data-act=save-trip]').innerText(), /Сохранить/);
  assert.deepEqual(errors, []);
  await context.close();
});

test('320 px с очень крупным текстом в обеих темах: форма не шире экрана, «в одно лицо» читается', async () => {
  for (const theme of ['light', 'dark']) {
    const { context, page, errors } = await openApp(env);
    const f = await prep(page, { theme, size: 'xl', wd: 320 });
    assert.ok(await layerFits(page), `${theme}: без прокрутки вбок`);
    await f.locator('#tf-kind').click(); await f.locator('[data-kchoice=freight-solo]').click();
    assert.ok(await layerFits(page));
    const lbl = f.locator('#tf-kind-label');
    assert.ok(await lbl.evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'название вида целиком');
    await f.locator('[data-act=add-pass]').click();
    assert.ok(await layerFits(page));
    assert.deepEqual(errors, []);
    await context.close();
  }
});
