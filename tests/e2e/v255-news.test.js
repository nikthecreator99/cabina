// Браузерные проверки CABINA 2.55: «Новости CABINA» (просьба Никиты 10.12.2026). Читают все, даже без аккаунта; реакции —
// с аккаунтом, одна на новость, видны только числа; комментариев нет; переслать — системным «Поделиться» ссылкой на
// страницу новости (значок CABINA, что это за приложение, «Открыть» / «На экран „Домой“»); публикует только администратор.
// Старый сервер без шага 20 — ни строки, ни карточки. 320 px с очень крупным текстом в обеих темах.
// Сервер подменён (mock-colleagues.js), новости и люди выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, text } from './helpers.js';
import { ready, mockServer, CUR } from './mock-colleagues.js';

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
const N1 = 'eeeeeeee-0000-4000-8000-000000000001';
const N2 = 'eeeeeeee-0000-4000-8000-000000000002';
const NEWS = () => [
  { id: N1, title: 'Индексация зарплаты с 1 января', body: 'По колдоговору оклады и ставки вырастут.\n\nПодробности — в источнике.', link: 'https://example.test/kd', at: '2026-10-18T09:00:00.000Z', counts: { like: 4, fire: 1 } },
  { id: N2, title: '<img src=x onerror="window.__x=1">Новый модуль ПТЭ', body: 'Строка 1\nСтрока 2 <b>не жирно</b>', link: null, at: '2026-10-19T09:00:00.000Z', counts: {} },
];

async function guest(page, context, init = {}) {
  const srv = await mockServer(context, { news: NEWS(), ...init });
  await page.reload(); await page.waitForSelector('.screen');
  return srv;
}

test('без аккаунта: карточка в Профиле, точка на вкладке, строка в «Ещё», лента читается, реакция — только с аккаунтом, разметка — текстом', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await guest(page, context);
  await page.waitForFunction(() => document.querySelector('.tab[data-tab=profile]')?.classList.contains('has-dot'));
  assert.equal(await page.locator('#news-card').count(), 0, 'на главной карточки нет (решение Никиты)');
  await tab(page, 'profile');
  await page.locator('#news-card').waitFor();
  assert.match(await text(page, '#news-card'), /Новости[\s\S]*Новых: 2/i, 'плитка Профиля (11.12.2026)');
  assert.equal(await page.locator('#news-card .news-dot').count(), 1);
  assert.equal(await page.evaluate(() => window.__x), undefined);
  await shot(page, 'news-card-dark-390');
  await tab(page, 'extra');
  assert.match(await text(page, '#extra-news'), /Новости CABINA[\s\S]*Новых: 2/);
  const order = await page.locator('#extra-list > .row').evaluateAll((els) => els.map((e) => e.dataset.key));
  assert.equal(order[order.indexOf('shop') + 1], 'news', 'сразу под «CABINA Плюс»');
  await page.locator('#extra-news').click();
  await page.locator('#news-list').waitFor();
  assert.equal(await page.locator('.news-item').count(), 2);
  const first = page.locator('.news-item').nth(1);
  assert.match(await first.innerText(), /CABINA[\s\S]*18 октября, 12:00[\s\S]*Индексация зарплаты с 1 января[\s\S]*По колдоговору[\s\S]*Подробности[\s\S]*Источник: example\.test/);
  assert.equal(await first.locator('.news-body p').count(), 2, 'два абзаца');
  assert.equal(await first.locator('.news-src').getAttribute('rel'), 'noopener noreferrer');
  assert.equal(await page.locator('.news-item b, .news-item img:not(.news-logo)').count(), 0, 'чужая разметка не стала элементами');
  assert.match(await first.locator('[data-k=like]').getAttribute('aria-label'), /Нравится: 4/);
  assert.match(await text(page, '.screen'), /Комментариев нет[\s\S]*кто их поставил, не видит никто[\s\S]*с аккаунтом/);
  assert.equal(await page.locator('#news-new').count(), 0, 'писать может только администратор');
  await shot(page, 'news-list-dark-390');
  await first.locator('[data-k=fire]').click();
  await top(page).getByText('Реакции — с аккаунтом').waitFor();
  assert.equal(srv.calls('news_react').length, 0);
  assert.ok(srv.calls('news_feed').every((c) => !c.auth), 'без входа — без ключа человека');
  await page.evaluate(() => history.back());
  // прочитано: в Профиле карточка без «новых» и без точки, на вкладке точки нет
  await page.locator('.screen [data-act=back]').click();
  await tab(page, 'profile');
  await page.locator('#news-card').waitFor();
  assert.match(await text(page, '#news-card'), /Всё прочитано/);
  assert.equal(await page.locator('#news-card .news-dot').count(), 0);
  assert.equal(await page.locator('.tab[data-tab=profile].has-dot').count(), 0);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('плитка «Новости» в Профиле — первая и ведёт в ленту; старый сервер — ни карточки, ни строки, ни точки', async () => {
  const { context, page } = await openApp(env);
  await ready(context, page, { ...NEW, news: NEWS() });
  await tab(page, 'profile');
  await page.locator('#news-card').waitFor();
  assert.equal(await page.locator('#pr-tiles > #col-entry:first-child + #news-card').count(), 1, 'вторая плитка, после «Коллег» (Никита 11.12)');
  await page.locator('#news-card').click();
  await page.locator('#news-list').waitFor();
  await context.close();
  const b = await openApp(env);
  await guest(b.page, b.context, { newsOff: true });
  await tab(b.page, 'profile');
  await b.page.waitForSelector('.screen');
  assert.equal(await b.page.locator('#news-card, .tab[data-tab=profile].has-dot').count(), 0);
  await tab(b.page, 'extra');
  await b.page.locator('#extra-list').waitFor();
  assert.equal(await b.page.locator('#extra-news, #news-card').count(), 0);
  await b.context.close();
});

test('с аккаунтом: одна реакция, повтор — снять; «Переслать» — ссылка на страницу новости без данных человека', async () => {
  const { context, page, errors } = await openApp(env);
  await context.addInitScript(() => { navigator.share = (d) => { window.__shared = d; return Promise.resolve(); }; });
  const srv = await ready(context, page, { ...NEW, news: NEWS() });
  await tab(page, 'extra');
  await page.locator('#extra-news').click();
  const item = page.locator(`.news-item[data-id="${N1}"]`);
  await item.waitFor();
  await item.locator('[data-k=fire]').click();
  await page.waitForFunction((id) => document.querySelector(`.news-item[data-id="${id}"] [data-k=fire]`)?.classList.contains('on'), N1);
  assert.deepEqual(srv.calls('news_react').at(-1).body, { p_id: N1, p_kind: 'fire' });
  assert.match(await item.locator('[data-k=fire]').getAttribute('aria-label'), /Огонь: 2 — ваша реакция/);
  await item.locator('[data-k=like]').click();
  await page.waitForFunction((id) => document.querySelector(`.news-item[data-id="${id}"] [data-k=like]`)?.classList.contains('on'), N1);
  assert.match(await item.locator('[data-k=fire]').getAttribute('aria-label'), /^Огонь: 1$/, 'одна реакция: поменяли, а не добавили');
  await item.locator('[data-k=like]').click();
  await page.waitForFunction((id) => !document.querySelector(`.news-item[data-id="${id}"] .news-r.on`), N1);
  assert.deepEqual(srv.calls('news_react').at(-1).body, { p_id: N1, p_kind: null });
  await item.locator('[data-act=news-share]').click();
  await page.waitForFunction(() => window.__shared);
  const d = await page.evaluate(() => window.__shared);
  assert.equal(d.url, `https://cabina-app.ru/data/news.html?n=${N1}`);
  assert.match(d.text, /^Индексация зарплаты с 1 января[\s\S]*CABINA — учёт рабочих часов машиниста и помощника$/);
  assert.ok(!/Иван|ivan@|Сосновка/.test(JSON.stringify(d)), 'ни имени, ни почты, ни депо');
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('администратор: написать, предупреждение, «Опубликовать для всех?», изменить и удалить', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { ...NEW, news: [] }, (db) => { db.role = 'admin'; });
  await tab(page, 'profile'); // роль администратора приложение узнаёт после входа
  await page.waitForFunction(() => localStorage.getItem('cabina-premium-dev'));
  await tab(page, 'extra');
  await page.locator('#extra-news').click();
  await page.locator('#news-new').click();
  const sh = top(page);
  await sh.locator('#nw-title').waitFor();
  assert.match(await sh.innerText(), /увидят все — даже без аккаунта, от имени «CABINA»[\s\S]*ссылкой на источник[\s\S]*«ДСП»/);
  await shot(page, 'news-form-dark-390');
  await sh.locator('#nw-title').fill('Индексация с 1 января');
  await sh.locator('#nw-body').fill('Первый абзац.\n\n\n\nВторой абзац.');
  await sh.locator('#nw-link').fill('http://example.test');
  await sh.locator('#nw-ok').click();
  await page.getByText('Ссылка должна начинаться с https://').waitFor();
  await sh.locator('#nw-link').fill('https://example.test/doc');
  await sh.locator('#nw-ok').click();
  await top(page).getByText('Опубликовать для всех?').waitFor();
  await top(page).getByRole('button', { name: 'Опубликовать' }).click();
  await page.locator('.news-item').waitFor();
  assert.deepEqual(srv.calls('news_post').at(-1).body, { p_title: 'Индексация с 1 января', p_body: 'Первый абзац.\n\nВторой абзац.', p_link: 'https://example.test/doc' });
  await page.locator('[data-act=news-edit]').click();
  await top(page).locator('#nw-title').fill('Индексация с 1 января 2027');
  await top(page).locator('#nw-ok').click();
  await page.waitForFunction(() => /2027/.test(document.querySelector('.news-title')?.textContent || ''));
  assert.match(await text(page, '.news-item'), /изменено/);
  await page.locator('[data-act=news-del]').click();
  await top(page).getByRole('button', { name: 'Удалить' }).click();
  await page.waitForFunction(() => !document.querySelector('.news-item'));
  assert.equal(srv.db.news.length, 0);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('2.55.1: новость без заголовка — в ленте сразу текст, в «Ещё» начало текста, страница новости тоже без заголовка', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { ...NEW, news: [] }, (db) => { db.role = 'admin'; });
  await tab(page, 'profile');
  await page.waitForFunction(() => localStorage.getItem('cabina-premium-dev'));
  await tab(page, 'extra');
  await page.locator('#extra-news').click();
  await page.locator('#news-new').click();
  const sh = top(page);
  await sh.locator('#nw-body').fill('С 1 января в депо меняется порядок выдачи спецодежды: заявку подают через нарядчика, выдача — по средам и пятницам.');
  await sh.locator('#nw-ok').click();
  await top(page).getByText('Опубликовать для всех?').waitFor();
  await top(page).getByRole('button', { name: 'Опубликовать' }).click();
  await page.locator('.news-item').waitFor();
  assert.equal(srv.calls('news_post').at(-1).body.p_title, '');
  assert.equal(await page.locator('.news-item .news-title').count(), 0, 'пустого заголовка нет');
  assert.match(await text(page, '.news-item'), /CABINA[\s\S]*С 1 января в депо/);
  await shot(page, 'news-no-title-dark-390');
  await page.setViewportSize({ width: 320, height: 640 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320), '320 px');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-act=back]').click();
  assert.match(await text(page, '#extra-news'), /С 1 января в депо меняется порядок выдачи спецодежды: заявку подают через…/);
  const id = srv.db.news[0].id;
  const p2 = await context.newPage();
  await p2.goto(`${env.url}data/news.html?n=${id}`);
  await p2.locator('#nwp-item .news-body').waitFor();
  assert.equal(await p2.locator('#nwp-item .news-title').count(), 0);
  assert.match(await p2.title(), /^С 1 января в депо[\s\S]*— Новости CABINA$/);
  await p2.close();
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('фото: администратор добавляет (перерисовано в JPEG, до 180 КБ), видно в ленте и на странице новости, заменить и убрать', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, { ...NEW, news: [] }, (db) => { db.role = 'admin'; });
  await tab(page, 'profile');
  await page.waitForFunction(() => localStorage.getItem('cabina-premium-dev'));
  // выдуманный снимок 3000×2000 (PNG) — большой, чтобы проверить уменьшение
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 3000; c.height = 2000;
    const g = c.getContext('2d');
    for (let i = 0; i < 300; i++) { g.fillStyle = `hsl(${i * 37 % 360} 70% ${30 + i % 40}%)`; g.fillRect((i * 97) % 3000, (i * 53) % 2000, 400, 300); }
    return c.toDataURL('image/png').split(',')[1];
  });
  const file = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') };
  await tab(page, 'extra');
  await page.locator('#extra-news').click();
  await page.locator('#news-new').click();
  const sh = top(page);
  await sh.locator('#nw-title').waitFor();
  assert.match(await sh.innerText(), /Фото[\s\S]*Добавить фото[\s\S]*Место съёмки из фото не уходит/);
  await sh.locator('#nw-pick').setInputFiles(file);
  await sh.locator('#nw-photo .news-photo').waitFor();
  assert.match(await sh.innerText(), /Заменить фото[\s\S]*/);
  await shot(page, 'news-form-photo-dark-390');
  await sh.locator('#nw-title').fill('Новое депо открыто');
  await sh.locator('#nw-body').fill('Текст новости.');
  await sh.locator('#nw-ok').click();
  await top(page).getByRole('button', { name: 'Опубликовать' }).click();
  await page.locator('.news-item .news-photo').waitFor();
  const sent = srv.calls('news_set_photo').at(-1).body.p_photo;
  assert.ok(sent.startsWith('/9j/'), 'уходит JPEG');
  const bytes = Buffer.from(sent, 'base64');
  assert.ok(bytes.length <= 180000, `не больше 180 КБ: ${bytes.length}`);
  assert.ok(!bytes.includes(Buffer.from('Exif')), 'без EXIF');
  const size = await page.locator('.news-item .news-photo').evaluate((i) => [i.naturalWidth, i.naturalHeight]);
  assert.ok(Math.max(...size) <= 1600, `уменьшено: ${size}`);
  await shot(page, 'news-photo-dark-390');
  const id = srv.db.news[0].id;
  // страница пересланной новости — с фото
  const p2 = await context.newPage();
  await p2.goto(`${env.url}data/news.html?n=${id}`);
  await p2.locator('#nwp-photo .news-photo').waitFor();
  await p2.close();
  // убрать фото
  await page.locator('[data-act=news-edit]').click();
  await top(page).locator('#nw-photo .news-photo').waitFor();
  await top(page).locator('#nw-unphoto').click();
  assert.equal(await top(page).locator('#nw-photo .news-photo').count(), 0);
  await top(page).locator('#nw-ok').click();
  await page.waitForFunction(() => !document.querySelector('.news-item .news-photo-box'));
  assert.equal(srv.calls('news_set_photo').at(-1).body.p_photo, null);
  // правка без фото не трогает фото
  const before = srv.calls('news_set_photo').length;
  await page.locator('[data-act=news-edit]').click();
  await top(page).locator('#nw-ok').click();
  await page.waitForTimeout(300);
  assert.equal(srv.calls('news_set_photo').length, before);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('страница пересланной новости: новость, что такое CABINA, кнопка; на iPhone — «На экран „Домой“»; нет новости — честно', async () => {
  const { context, page, errors } = await openApp(env);
  await mockServer(context, { news: NEWS() });
  await page.goto(`${env.url}data/news.html?n=${N1}`);
  await page.locator('#nwp-item .news-title').waitFor();
  assert.match(await text(page, '#nwp'), /CABINA[\s\S]*Индексация зарплаты с 1 января[\s\S]*По колдоговору[\s\S]*Источник: example\.test[\s\S]*Учёт рабочих часов машиниста и помощника[\s\S]*Бесплатно[\s\S]*Открыть CABINA/);
  assert.equal(await page.locator('#nwp-rustore').isVisible(), false, 'RuStore — когда приложение там появится');
  assert.equal(await page.locator('#nwp-open').getAttribute('href'), '../');
  assert.match(await page.title(), /Индексация зарплаты/);
  await shot(page, 'news-page-dark-390');
  await page.goto(`${env.url}data/news.html?n=${N2}`);
  await page.locator('#nwp-item .news-title').waitFor();
  assert.equal(await page.evaluate(() => window.__x), undefined, 'разметка из заголовка не выполнилась');
  await page.goto(`${env.url}data/news.html?n=eeeeeeee-0000-4000-8000-000000000099`);
  await page.getByText('Новость не найдена').waitFor();
  await page.goto(`${env.url}data/news.html?n=<script>`);
  await page.getByText('Новость не найдена').waitFor();
  assert.deepEqual(realErrors(errors), []);
  await context.close();

  const ios = await openApp(env, { onboard: false, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' });
  await mockServer(ios.context, { news: NEWS() });
  await ios.page.goto(`${env.url}data/news.html?n=${N1}`);
  await ios.page.locator('#nwp-item .news-title').waitFor();
  assert.equal(await ios.page.locator('#nwp-open').innerText(), 'Добавить на экран «Домой»');
  assert.match(await text(ios.page, '#nwp-ios'), /покажет по шагам/);
  await ios.context.close();
});

for (const theme of ['dark', 'light']) {
  test(`320 px, очень крупный текст, ${theme === 'dark' ? 'тёмная' : 'светлая'} тема: карточка, лента и страница новости помещаются`, async () => {
    const { context, page, errors } = await openApp(env);
    await ready(context, page, { ...NEW, news: NEWS() });
    await page.evaluate(async (t) => { const s = await import('./js/store.js'); await s.saveSettings({ theme: t, textSize: 'xl' }); }, theme);
    await page.reload(); await page.waitForSelector('.screen');
    await page.setViewportSize({ width: 320, height: 640 });
    await tab(page, 'profile');
    await page.locator('#news-card').waitFor();
    assert.ok(await fits(page), 'профиль');
    await shot(page, `news-card-${theme}-320-xl`);
    await page.locator('#news-card').click();
    await page.locator('#news-list').waitFor();
    assert.ok(await fits(page), 'лента');
    const r = await page.locator('.news-item').first().locator('.news-r').last().boundingBox();
    assert.ok(r.x + r.width <= 320, 'реакции не уходят за край');
    await shot(page, `news-list-${theme}-320-xl`);
    await page.goto(`${env.url}data/news.html?n=${N1}`);
    await page.locator('#nwp-item .news-title').waitFor();
    assert.ok(await fits(page), 'страница новости');
    await shot(page, `news-page-${theme}-320-xl`);
    assert.deepEqual(realErrors(errors), []);
    await context.close();
  });
}
