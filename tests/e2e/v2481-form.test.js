// Браузерные проверки CABINA 2.48.1 (просьбы Никиты 29.11.2026 по форме поездки и ставкам):
// «Обратно» и для поездок задним числом (от вписанной явки), без «Сейчас», следование пассажиром — не сворачивается само,
// «Готово» внизу и «Вся поездка — пассажиром», добавленное — над «Ещё», типы локомотива — 4 частых в строку, остальные при вводе,
// без номеров; ставки — одной карточкой. 320 px с очень крупным текстом, обе темы. Данные выдуманные; «сейчас» — 20.10.2026 12:00.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed } from './helpers.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const layerFits = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('#layers .layer')].at(-1); const s = l?.querySelector('.sheet-body, .dialog') || l; return !s || s.scrollWidth <= s.clientWidth + 1; });
const R1 = { id: 'r1', from: 'Сосновка', to: 'Ольховка', distanceKm: 120 };
const T = (id, start, end, extra = {}) => ({ id, routeId: 'r1', start, end, restType: 'home', homeChoice: 'queue', locoType: '2ЭС5К', locoNumber: '1', ...extra });

async function prep(page, trips, { theme = 'dark', size = 'm', wd = 390 } = {}) {
  await seed(page, { routes: [R1], trips, settings: { theme, textSize: size } });
  await page.reload(); await page.waitForSelector('.screen');
  await page.setViewportSize({ width: wd, height: 820 });
  await page.locator('[data-act=add-trip]').first().click();
  const f = top(page); await f.locator('#tf-sd').waitFor();
  return f;
}

test('«Обратно» после отдыха в пункте оборота — и когда поездку записывают задним числом', async () => {
  const { context, page, errors } = await openApp(env);
  // в Ольховку приехали 14-го (почти неделю назад) — записываем обратную поездку только сейчас
  const f = await prep(page, [T('a', '2026-10-12T08:00', '2026-10-12T14:00'), T('b', '2026-10-14T02:00', '2026-10-14T08:00', { restType: 'turnaround', homeChoice: null })]);
  assert.match(await f.locator('#tf-route-why').innerText(), /подставили обратный/);
  assert.equal(await f.locator('#tf-back-ok').count(), 1, 'рядом с полем — ✓');
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  assert.equal(await f.locator('[data-act=tf-now]').count(), 0, 'кнопок «Сейчас» нет');
  // явка 14-го вечером — обратно остаётся
  await f.locator('#tf-sd').fill('2026-10-14'); await f.locator('#tf-st').fill('19:00'); await f.locator('#tf-st').dispatchEvent('change');
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  // явка раньше поездки в Ольховку — подсказки нет, подставленный участок снят
  await f.locator('#tf-sd').fill('2026-10-13'); await f.locator('#tf-sd').dispatchEvent('change');
  assert.equal(await f.locator('#tf-back-ok').count(), 0);
  assert.doesNotMatch(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  // снова после неё — подсказка вернулась
  await f.locator('#tf-sd').fill('2026-10-15'); await f.locator('#tf-sd').dispatchEvent('change');
  assert.match(await f.locator('#tf-route-label').innerText(), /Ольховка → Сосновка/);
  assert.equal(await f.locator('#tf-back-ok').count(), 1);
  // выбранный руками участок подсказка не трогает
  await f.locator('[data-act=pick-route]').click();
  await top(page).locator('.sec-pick[data-rid=r1]').click();
  await page.waitForFunction(() => document.querySelectorAll('#layers .layer:not(.closing)').length === 1);
  assert.match(await f.locator('#tf-route-label').innerText(), /Сосновка → Ольховка/);
  assert.equal(await f.locator('#tf-back-ok').count(), 0, 'выбрали сами — ✓ не нужна');
  await f.locator('#tf-sd').fill('2026-10-13'); await f.locator('#tf-sd').dispatchEvent('change');
  await f.locator('#tf-sd').fill('2026-10-15'); await f.locator('#tf-sd').dispatchEvent('change');
  assert.match(await f.locator('#tf-route-label').innerText(), /Сосновка → Ольховка/, 'выбранное руками остаётся');
  assert.deepEqual(errors, []);
  await context.close();
});

test('следование пассажиром: не сворачивается само, номер поезда, «Готово», «Вся поездка — пассажиром», над «Ещё»', async () => {
  const { context, page, errors } = await openApp(env);
  const f = await prep(page, [T('a', '2026-10-12T08:00', '2026-10-12T14:00')]);
  await f.locator('#tf-sd').fill('2026-10-19'); await f.locator('#tf-st').fill('08:00');
  await f.locator('#tf-ed').fill('2026-10-19'); await f.locator('#tf-et').fill('16:00'); await f.locator('#tf-et').dispatchEvent('change');
  await f.locator('[data-act=add-pass]').click();
  const card = f.locator('#tf-pass .interval').first();
  assert.equal(await card.locator('.iv-fold').isHidden(), true, '«Готово» — когда есть начало и окончание');
  await card.locator('[data-pf=st]').fill('13:00');
  await card.locator('[data-pf=et]').fill('16:00');
  await card.locator('[data-pf=et]').blur();
  await page.waitForTimeout(100);
  // окончание вписали — карточка открыта, номер поезда можно ввести
  await card.locator('[data-pf=train]').fill('6501');
  assert.equal(await card.locator('.iv-fold').isVisible(), true);
  // добавленное — выше «Ещё»
  const yCard = (await card.boundingBox()).y;
  const yMore = (await f.locator('#tf-more').boundingBox()).y;
  assert.ok(yCard < yMore, 'карточка следования над кнопками «Ещё»');
  await card.locator('.iv-fold').click();
  const short = f.locator('#tf-pass .interval.short');
  assert.match(await short.innerText(), /13:00[\s\S]*16:00[\s\S]*поезд 6501/);
  // вся поездка — пассажиром
  await short.click();
  await f.locator('#tf-pass [data-act=pass-whole]').click();
  const open = f.locator('#tf-pass .interval').first();
  assert.equal(await open.locator('[data-pf=st]').inputValue(), '08:00');
  assert.equal(await open.locator('[data-pf=et]').inputValue(), '16:00');
  await f.locator('#tf-rest [data-rest=home]').click();
  await f.locator('[data-home=queue], [data-choice=queue]').first().click().catch(() => {});
  assert.deepEqual(errors, []);
  await context.close();
});

for (const [theme, size, wd] of [['dark', 'm', 390], ['light', 'xl', 320]]) {
  test(`типы локомотива: 4 частых в строку, остальные при вводе, номеров нет (${theme}, ${size}, ${wd})`, async () => {
    const { context, page, errors } = await openApp(env);
    const many = [['2ЭС5К', 4], ['ВЛ80С', 3], ['3ЭС5К', 2], ['2ТЭ10М', 2], ['ВЛ10', 1], ['ВЛ11М', 1]];
    const trips = many.flatMap(([t, n], j) => [...Array(n)].map((_, i) => T(`${j}-${i}`, `2026-09-${String(j * 4 + i + 1).padStart(2, '0')}T08:00`, `2026-09-${String(j * 4 + i + 1).padStart(2, '0')}T14:00`, { locoType: t, locoNumber: String(100 + i) })));
    const f = await prep(page, trips, { theme, size, wd });
    const chips = f.locator('#tf-type-quick [data-type]');
    assert.equal(await chips.count(), 4);
    assert.deepEqual((await chips.allInnerTexts()).sort(), ['2ТЭ10М', '2ЭС5К', '3ЭС5К', 'ВЛ80С']);
    const ys = await chips.evaluateAll((l) => l.map((b) => Math.round(b.getBoundingClientRect().top)));
    // 2.54.5: на обычном экране — одной строкой; на 320 px с очень крупным текстом кнопки переносятся, но серия видна целиком
    if (size === 'm') assert.equal(new Set(ys).size, 1, 'одна строка');
    assert.ok(await chips.evaluateAll((l) => l.every((b) => b.scrollWidth <= b.clientWidth + 1)), 'серия не обрезана');
    await f.locator('#tf-lt').fill('вл');
    assert.deepEqual((await chips.allInnerTexts()).sort(), ['ВЛ10', 'ВЛ11М', 'ВЛ80С']);
    await f.locator('#tf-type-quick [data-type="ВЛ11М"]').click();
    assert.equal(await f.locator('#tf-lt').inputValue(), 'ВЛ11М');
    assert.equal(await chips.count(), 4, 'выбрали — снова четыре, выбранный среди них');
    assert.equal(await f.locator('#tf-type-quick [data-type="ВЛ11М"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await f.locator('[data-lnum], #tf-num-quick').count(), 0, 'номеров не предлагаем');
    assert.equal(await f.locator('#tf-lt').getAttribute('list'), null);
    assert.ok(await layerFits(page));
    assert.deepEqual(errors, []);
    await context.close();
  });
}

test('ставки — одной карточкой без разрывов, в листке ищем и удержания', async () => {
  const { context, page, errors } = await openApp(env);
  await page.evaluate(async () => (await import('./js/forms.js')).openTariffs());
  await page.locator('.tr-group').waitFor();
  const inGroup = await page.locator('.tr-group > .panel').evaluateAll((l) => l.map((x) => x.id || x.className));
  assert.ok(inGroup.length >= 5, String(inGroup));
  const gaps = await page.locator('.tr-group > .panel').evaluateAll((l) => l.slice(1).map((x, i) => Math.round(x.getBoundingClientRect().top - l[i].getBoundingClientRect().bottom)));
  assert.ok(gaps.every((g) => g <= 1), `без разрывов: ${gaps}`);
  assert.match(await page.locator('#tr-slip').innerText(), /удержания/);
  assert.deepEqual(errors, []);
  await context.close();
});
