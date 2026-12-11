// Браузерные проверки «Новостей CABINA» — что Никита попросил 11.12.2026: поиск по новостям, «Сохранённые» (только в телефоне,
// входят в резервную копию) и «Предложить новость» (пока — только администратор; имя автора — только по его галочке,
// нажать на имя — карточка, если автора можно найти). 320 px с очень крупным текстом в обеих темах.
// Сервер подменён (mock-colleagues.js), новости и люди выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, text, waitNoLayers } from './helpers.js';
import { ready, CUR, ANNA } from './mock-colleagues.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const SHOTS = process.env.CABINA_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const tab = (page, name) => page.locator(`.tab[data-tab=${name}]`).click();
const NEW = { consents: [{ document: CUR, withdrawn_at: null }] };
const id = (i) => `eeeeeeee-0000-4000-8000-${String(i).padStart(12, '0')}`;
const NEWS = () => [
  { id: id(1), title: 'Индексация зарплаты с 1 января', body: 'Оклады вырастут.', link: 'https://example.test/kd', at: '2026-10-19T09:00:00.000Z', counts: { like: 2 } },
  { id: id(2), title: 'Ёлка в депо', body: 'Праздник для детей работников.', link: null, at: '2026-10-18T09:00:00.000Z', counts: {} },
  { id: id(3), title: 'Новый модуль ПТЭ', body: 'В обучении — модуль про сигналы.', link: null, at: '2026-10-17T09:00:00.000Z', counts: {} },
];
const OLD = { id: id(40), title: 'Старая новость про отпуск', body: 'Давно было.', link: null, at: '2025-01-10T09:00:00.000Z', counts: {} };

async function openNews(page) {
  await tab(page, 'profile');
  await page.locator('#news-card').click();
  await page.locator('#news-list').waitFor();
}

test('поиск: сразу по загруженным, потом по серверу (старые); «ё» = «е»; очистить; нет — честно', async () => {
  const { context, page, errors } = await openApp(env);
  // 31 новость: последняя (старая) в первую страницу ленты не попадает — найти её можно только поиском на сервере
  const many = [...NEWS(), ...Array.from({ length: 28 }, (_, i) => ({ id: id(100 + i), title: `Заметка ${i + 1}`, body: 'Текст', link: null, at: `2026-09-${String(28 - i).padStart(2, '0')}T09:00:00.000Z`, counts: {} })), OLD];
  const srv = await ready(context, page, { ...NEW, news: many });
  await openNews(page);
  assert.equal(await page.locator('.news-item').count(), 30);
  await page.locator('#news-q').fill('елка');
  await page.waitForFunction(() => document.querySelectorAll('.news-item').length === 1);
  assert.match(await text(page, '#news-list'), /Ёлка в депо/);
  await page.locator('#news-q').fill('отпуск');
  await page.locator('.news-item').filter({ hasText: 'Старая новость про отпуск' }).waitFor();
  assert.ok(srv.calls('news_search').some((c) => c.body.p_q === 'отпуск'), 'спросили сервер');
  await page.locator('#news-q').fill('нет такого слова');
  await page.locator('#news-none').getByText('Ничего не нашли').waitFor();
  await page.locator('[data-act=news-q-clear]').click();
  await page.waitForFunction(() => document.querySelectorAll('.news-item').length === 30);
  assert.equal(await page.locator('#news-q').inputValue(), '');
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('«Сохранённые»: закладка, вкладка, только в телефоне, остаются после удаления с сервера и входят в копию', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { ...NEW, news: NEWS() });
  await openNews(page);
  assert.equal(await page.locator('#news-tabs').count(), 0, 'пока ничего не сохранено — вкладок нет');
  const item = page.locator(`.news-item[data-id="${id(2)}"]`);
  await item.locator('[data-act=news-save]').click();
  await page.getByText('Сохранено').waitFor();
  assert.equal(await item.locator('[data-act=news-save]').getAttribute('aria-pressed'), 'true');
  await page.locator('#news-tabs').waitFor();
  assert.match(await text(page, '#news-tabs'), /Все[\s\S]*Сохранённые · 1/);
  await page.locator('[data-act=news-tab][data-v=saved]').click();
  await page.waitForFunction(() => document.querySelectorAll('.news-item').length === 1);
  assert.match(await text(page, '#news-list'), /Ёлка в депо/);
  await shot(page, 'news-saved-dark-390');
  const saveCalls = srv.log.filter((c) => /save|saved/i.test(c.path));
  assert.equal(saveCalls.length, 0, 'на сервер ничего не ушло');
  // в резервной копии
  const backup = await page.evaluate(async () => { const db = await import('./js/db.js'); return JSON.stringify(await db.getAll('meta')); });
  assert.match(backup, /newsSaved[\s\S]*Ёлка в депо/);
  // новость удалили на сервере — копия у человека осталась, без реакций
  srv.db.news = srv.db.news.filter((n) => n.id !== id(2));
  await page.reload(); await page.waitForSelector('.screen');
  await openNews(page);
  await page.locator('[data-act=news-tab][data-v=saved]').click();
  await page.locator(`.news-item[data-id="${id(2)}"]`).waitFor();
  assert.equal(await page.locator(`.news-item[data-id="${id(2)}"] .news-r`).count(), 0, 'реакций у копии нет');
  // убрать — вкладки снова нет
  await page.locator(`.news-item[data-id="${id(2)}"] [data-act=news-save]`).click();
  await page.waitForFunction(() => !document.querySelector('#news-tabs'));
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('«Предложить новость»: в режиме «только администратор» кнопки нет; с режимом «on» без Плюса — окно про Плюс; с Плюсом — подпись по галочке, «Мои предложения», без заголовка можно', async () => {
  const { context, page } = await openApp(env);
  await ready(context, page, { ...NEW, news: NEWS() });
  await openNews(page);
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#news-suggest').count(), 0);
  await context.close();
  const b = await openApp(env);
  await ready(b.context, b.page, { ...NEW, news: NEWS() }, (db) => { db.sugMode = 'on'; });
  await openNews(b.page);
  await b.page.locator('#news-suggest').click();
  await top(b.page).getByText('могут подписчики CABINA Плюс').waitFor();
  await b.context.close();
  const c = await openApp(env);
  const srv = await ready(c.context, c.page, { ...NEW, news: NEWS() }, (db) => { db.sugMode = 'on'; db.plusMe = true; });
  await openNews(c.page);
  await c.page.locator('#news-suggest').click();
  const sh = top(c.page);
  await sh.locator('#nw-title').waitFor();
  assert.match(await sh.innerText(), /Заголовок\nнеобязательно[\s\S]*Подписать моим именем[\s\S]*кто вы, не увидит никто[\s\S]*только после проверки/);
  assert.equal(await sh.locator('#nw-name').isVisible(), false, 'без галочки поля подписи нет');
  await sh.locator('#nw-body').fill('Открылся после ремонта.');
  await sh.locator('#nw-sign').check();
  await sh.locator('#nw-name').fill('');
  await sh.locator('#nw-ok').click();
  await c.page.getByText('Напишите подпись или снимите галочку').waitFor();
  await sh.locator('#nw-name').fill('Иван Т.');
  await shot(c.page, 'news-suggest-form-dark-390');
  await sh.locator('#nw-ok').click();
  await c.page.getByText('Отправлено на проверку').waitFor();
  assert.deepEqual(srv.calls('news_suggest').at(-1).body, { p_title: '', p_body: 'Открылся после ремонта.', p_link: null, p_photo: null, p_sign: true, p_name: 'Иван Т.' });
  await c.page.locator('#news-mine').click();
  assert.match(await top(c.page).innerText(), /Открылся после ремонта\.[\s\S]*На проверке[\s\S]*подпись: Иван Т\.[\s\S]*Отозвать/);
  await c.context.close();
});

test('администратор: своей кнопки «Предложить» нет; проверить чужое, поправить, опубликовать; «Предложено: …» и карточка автора', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { ...NEW, news: NEWS() }, (db) => {
    db.role = 'admin'; db.sugMode = 'on';
    db.sugs = [{ id: id(7), title: 'Новый дом отдыха в Ольховке', body: 'Открылся после ремонта.', link: null, photo: null, sign: true, name: 'Иван Т.', state: 'new', at: '2026-10-20T08:00:00.000Z' }];
  });
  await tab(page, 'profile');
  await page.waitForFunction(() => localStorage.getItem('cabina-premium-dev'));
  await page.locator('#news-card').click();
  await page.locator('#news-review').waitFor();
  assert.equal(await page.locator('#news-suggest').count(), 0, 'администратор публикует сам — «Предложить» ему не нужна');
  // проверить и опубликовать с правкой
  srv.db.sugCard = { id: ANNA, name: 'Анна Тестовая', role: 'driver', depot: 'ТЧ-13', avatar: null };
  await page.locator('#news-review').click();
  await top(page).locator('.news-rev').waitFor();
  assert.match(await top(page).innerText(), /Подпись: Иван Т\.[\s\S]*Новый дом отдыха/);
  await shot(page, 'news-review-dark-390');
  await top(page).locator('[data-act=rev-ok]').click();
  await top(page).locator('#nw-title').fill('Дом отдыха в Ольховке открыт');
  await top(page).locator('#nw-ok').click();
  await top(page).getByText('Опубликовать для всех?').waitFor();
  assert.match(await top(page).innerText(), /Предложено: Иван Т\./);
  await top(page).getByRole('button', { name: 'Опубликовать' }).click();
  await page.getByText('Новость опубликована').waitFor();
  assert.equal(srv.calls('admin_news_decide').at(-1).body.p_title, 'Дом отдыха в Ольховке открыт');
  await waitNoLayers(page);
  const item = page.locator('.news-item').filter({ hasText: 'Дом отдыха в Ольховке открыт' });
  await item.waitFor();
  assert.match(await item.locator('.news-by').innerText(), /CABINA[\s\S]*Предложено: Иван Т\./);
  await shot(page, 'news-suggested-dark-390');
  // нажать на подпись — карточка автора (его можно найти)
  await item.locator('[data-act=news-author]').click();
  assert.match(await top(page).innerText(), /Автор новости[\s\S]*Анна Тестовая[\s\S]*Предложить/);
  await top(page).locator('button[data-close]').first().click();
  await waitNoLayers(page);
  // новость без подписи — без кнопки
  srv.db.news.push({ id: id(9), title: 'Без подписи', body: 'Текст', at: '2026-10-20T08:00:00.000Z', by: { name: null } });
  await page.locator('[data-act=back]').click();
  await page.locator('#news-card').click();
  const anon = page.locator(`.news-item[data-id="${id(9)}"]`);
  await anon.waitFor();
  assert.match(await anon.innerText(), /Предложено пользователем/);
  assert.equal(await anon.locator('[data-act=news-author]').count(), 0);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

for (const theme of ['dark', 'light']) {
  test(`320 px, очень крупный текст, ${theme === 'dark' ? 'тёмная' : 'светлая'} тема: поиск, вкладки, «Предложено …» помещаются`, async () => {
    const { context, page, errors } = await openApp(env);
    const news = NEWS();
    news[0].by = { name: 'Константин Константинопольский' };
    await ready(context, page, { ...NEW, news }, (db) => { db.sugMode = 'on'; db.plusMe = true; });
    await page.evaluate(async (t) => {
      const s = await import('./js/store.js');
      await s.saveSettings({ theme: t, textSize: 'xl' });
      await s.saveNewsSaved([{ id: 'eeeeeeee-0000-4000-8000-000000000002', title: 'Ёлка в депо', body: 'Праздник', at: '2026-10-18T09:00:00.000Z' }]);
    }, theme);
    await page.reload(); await page.waitForSelector('.screen');
    await page.setViewportSize({ width: 320, height: 640 });
    await tab(page, 'profile');
    await page.locator('#news-card').click();
    await page.locator('#news-list').waitFor();
    await page.locator('#news-tabs').waitFor();
    await page.locator('#news-suggest').waitFor();
    assert.ok(await fits(page), 'лента');
    await shot(page, `news-more-320-${theme}`);
    await page.locator('#news-suggest').click();
    await top(page).locator('#nw-sign').check();
    assert.ok(await fits(page), 'форма предложения');
    assert.deepEqual(realErrors(errors), []);
    await context.close();
  });
}

// Разбор экранов 11.12.2026, П1–П2: в «Наградах» — последние полученные медали внахлёст (не больше трёх),
// у «Новостей» — значок CABINA (Никита против газеты); без имени — «Добавьте имя», ведёт в «Редактировать профиль» к полю имени
test('Профиль: три медали внахлёст, значок CABINA у новостей, «Добавьте имя»', async () => {
  const { context, page, errors } = await openApp(env);
  await page.evaluate(async () => { const s = await import('./js/store.js'); s.S.profile.accountAward = '2026-10-01'; s.S.profile.groupAward = '2026-10-02'; await s.saveProfile?.(s.S.profile); });
  const trips = Array.from({ length: 2 }, (_, i) => ({ id: `t${i}`, start: `2026-10-0${1 + i}T20:00`, end: `2026-10-0${2 + i}T06:00`, routeLabel: 'Сосновка → Ольховка', locoType: '2ЭС5К', locoNumber: String(100 + i) }));
  const { seed } = await import('./helpers.js');
  await seed(page, { trips });
  await page.reload(); await page.waitForSelector('.screen');
  await ready(context, page, { ...NEW, news: NEWS() });
  const { setProfile } = await import('./mock-colleagues.js');
  await setProfile(page, { name: '' });
  await page.reload(); await page.waitForSelector('.screen');
  await tab(page, 'profile');
  await page.locator('#news-card').waitFor();
  assert.equal(await page.locator('#news-card .news-logo[src$="icon-192.png"]').count(), 1, 'у новостей — значок CABINA');
  const n = await page.locator('#pr-awards .pr-tile-aw').count();
  assert.ok(n >= 1 && n <= 3, `медалей на плитке: ${n}`);
  assert.equal(await page.locator('.profile-name .ph').count(), 0);
  await page.locator('#pr-add-name').click();
  await page.locator('#pr-name').waitFor();
  await page.waitForFunction(() => document.activeElement?.id === 'pr-name');
  assert.ok(await fits(page));
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});
