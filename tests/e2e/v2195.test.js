// Браузерные проверки CABINA 2.19.5: раздел «Помощь» — частые вопросы, поиск, кнопки «Открыть».
// Сервер подменён (mock-colleagues.js), данные выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, text, openSettings } from './helpers.js';
import { ready } from './mock-colleagues.js';
import { HELP, helpCount } from '../../js/help.js';
// вопросы о группах видны только после входа в аккаунт (2.22), здесь вход не выполнен
const shownCount = () => helpCount() - HELP.flatMap((g) => g.items).filter((it) => it.need === 'groups').length;

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const tab = (page, name) => page.locator(`.tab[data-tab=${name}]`).click();
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));
const faq = (page, id) => page.locator(`details.faq[data-id=${id}]`);
const isOpen = (page, id) => faq(page, id).evaluate((d) => d.open);
// 2.53.6: вопросы — внутри свёрнутых тем (кроме пяти частых); раскрыть все темы, как сделал бы человек
const openTopics = (page) => page.evaluate(() => document.querySelectorAll('details.faq-topic:not([open])').forEach((d) => { d.open = true; }));
const tap = async (page, id) => { await openTopics(page); await faq(page, id).locator('summary').click(); };
async function openHelpFromExtra(page) {
  await tab(page, 'extra');
  await page.locator('#extra-help').click();
  await page.waitForSelector('#help-q');
}

test('«Ещё» → «Помощь»: вопросы по группам, ответ раскрывается, «Открыть» ведёт на экран и подсвечивает строку, «Назад» — к открытому ответу', async () => {
  const { context, page, errors } = await openApp(env);
  await tab(page, 'extra');
  assert.match(await text(page, '#extra-help'), /Помощь и поддержка\s+Спросите своими словами/);
  await page.locator('#extra-help').click();
  await page.waitForSelector('#help-q');
  assert.match(await text(page, '.page-head'), /Помощь/); // 2.54.5: заголовок короче, строка в «Ещё» прежняя
  assert.equal(await page.locator('details.faq').count(), shownCount(), 'аккаунт есть в приложении — видны все вопросы (кроме групп без входа)');
  assert.match(await text(page, '.screen'), /Поездки[\s\S]*Отдых[\s\S]*Часы и заработок[\s\S]*Отвлечения[\s\S]*Данные и безопасность[\s\S]*Аккаунт и коллеги[\s\S]*Прочее/i);
  assert.match(await text(page, '.screen'), /ориентировочные[\s\S]*только в этом телефоне/);
  // ответ свёрнут, по нажатию — раскрыт
  assert.equal(await isOpen(page, 'abs-sick'), false);
  assert.equal(await faq(page, 'abs-sick').locator('.faq-a').isVisible(), false);
  await tap(page, 'abs-sick');
  assert.equal(await isOpen(page, 'abs-sick'), true);
  assert.match(await faq(page, 'abs-sick').innerText(), /Календарные дни больничного × оплата одного дня[\s\S]*Открыть «Тарифные ставки»/);
  // «Открыть» — экран ставок, прокрутка к больничному и подсветка
  await faq(page, 'abs-sick').locator('.faq-go').click();
  await page.waitForSelector('.screen[data-page=tariffs]');
  await page.waitForSelector('#pay-sick.spot-flash', { timeout: 3000 });
  const box = await page.locator('#pay-sick').boundingBox();
  const vh = page.viewportSize().height;
  assert.ok(box.y < vh && box.y + box.height > 0, `блок больничного на экране: ${box.y}`);
  // назад — снова «Помощь», ответ остался открытым
  await page.locator('[data-act=back]').click();
  await page.waitForSelector('#help-q');
  assert.equal(await isOpen(page, 'abs-sick'), true);
  // ещё раз назад — «Ещё»
  await page.locator('[data-act=back]').click();
  await page.waitForSelector('#extra-help');
  assert.deepEqual(errors, []);
  await context.close();
});

test('поиск (с 2.44 — умный): «копия» — подходящие ответы, Enter открывает лучший; лишнее слово — «Ответа не нашлось»; крестик очищает', async () => {
  const { context, page, errors } = await openApp(env);
  await openHelpFromExtra(page);
  await page.locator('#help-q').fill('копия');
  await page.waitForSelector('#help-found');
  const found = await page.locator('details.faq').evaluateAll((a) => a.map((d) => d.dataset.id));
  assert.ok(found.includes('data-lost') && found.includes('data-move'), String(found));
  // поле поиска не теряет фокус при наборе
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'help-q');
  await page.locator('#help-q').pressSequentially(' абракадабра');
  await page.locator('#help-q').press('Enter');
  await page.waitForFunction(() => document.querySelector('#help-found details.faq[open]'));
  await page.locator('#help-q').fill('абракадабра');
  await page.waitForSelector('.faq-none');
  assert.match(await text(page, '.faq-none'), /Ответа не нашлось/);
  await page.locator('[data-act=help-clear]').click();
  await page.waitForFunction((n) => document.querySelectorAll('details.faq').length === n, shownCount());
  assert.equal(await page.locator('#help-q').inputValue(), '');
  assert.equal(await page.locator('[data-act=help-clear]').count(), 0);
  // открытые поиском ответы не запоминаются как открытые человеком
  assert.equal(await isOpen(page, 'data-lost'), false);
  // «Открыть «Резервная копия»» — Настройки, строка копии подсвечена
  await tap(page, 'data-lost');
  await faq(page, 'data-lost').locator('.faq-go').click();
  await page.waitForSelector('.screen[data-page=set-data] #bk-card.spot-flash', { timeout: 3000 });
  assert.deepEqual(errors, []);
  await context.close();
});

test('Настройки → «Помощь»; без входа нет кнопки «Приватность», после входа — есть; 320 px и обе темы', async () => {
  const { context, page, errors } = await openApp(env);
  await tab(page, 'profile');
  await openSettings(page, 'set-about');
  await page.locator('#settings-help').click();
  await page.waitForSelector('#help-q');
  await tap(page, 'col-see');
  assert.match(await faq(page, 'col-see').innerText(), /Номер поезда, точное время явки и причину отвлечения коллеги не видят никогда/);
  assert.equal(await faq(page, 'col-see').locator('.faq-go').count(), 0, 'не вошли — «Приватность» не открываем');
  // узкий экран: всё помещается, кнопка «Открыть» не вылезает
  await page.setViewportSize({ width: 320, height: 700 });
  await tap(page, 'pay-heavy');
  assert.ok(await fits(page), '320 px без прокрутки вбок');
  const go = await faq(page, 'pay-heavy').locator('.faq-go').boundingBox();
  assert.ok(go.x >= 0 && go.x + go.width <= 320, `кнопка в ширину экрана: ${go.x}+${go.width}`);
  await openTopics(page);
  const sum = await faq(page, 'data-lost').locator('summary').boundingBox();
  assert.ok(sum.height >= 48, `вопрос — крупная зона нажатия: ${sum.height}`);
  // светлая тема
  await page.evaluate(async () => { const s = await import('./js/store.js'); await s.saveSettings({ theme: 'light' }); document.documentElement.setAttribute('data-theme', 'light'); });
  assert.ok(await fits(page));
  assert.deepEqual(errors, []);
  await context.close();

  // после входа — кнопка «Приватность» ведёт на экран приватности
  const b = await openApp(env);
  await ready(b.context, b.page);
  await tab(b.page, 'extra');
  await b.page.locator('#extra-help').click();
  await b.page.waitForSelector('#help-q');
  await tap(b.page, 'col-see');
  await faq(b.page, 'col-see').locator('.faq-go').click();
  await b.page.waitForSelector('.screen[data-page=privacy]');
  assert.deepEqual(realErrors(b.errors), []);
  await b.context.close();
});

test('каждая кнопка «Открыть» (без входа) открывает свой экран, нужная строка подсвечена, ошибок нет', async () => {
  const { context, page, errors } = await openApp(env);
  await openHelpFromExtra(page);
  const btns = await page.locator('.faq-go').evaluateAll((els) => els.map((b) => ({ id: b.closest('details').dataset.id, page: b.dataset.page, focus: b.dataset.focus || null })));
  assert.ok(btns.length >= 10, `кнопок ${btns.length}`);
  for (const b of btns) {
    await tap(page, b.id);
    await faq(page, b.id).locator('.faq-go').click();
    await page.waitForSelector(`.screen[data-page=${b.page}]`);
    if (b.focus) await page.waitForSelector(`.spot-flash :is(${b.focus}), ${b.focus}.spot-flash`, { timeout: 3000 });
    await page.locator('[data-act=back]').first().click();
    await page.waitForSelector('#help-q');
    assert.equal(await isOpen(page, b.id), true, `${b.id}: после «Назад» ответ открыт`);
    await tap(page, b.id); // свернуть обратно
  }
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});
