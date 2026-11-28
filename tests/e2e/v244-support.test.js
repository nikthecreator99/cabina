// Браузерные проверки CABINA 2.44: «Написать в поддержку» (решение Никиты 28.11.2026). Ответа в «Помощи» нет — кнопка
// «Написать в поддержку», в окне — то, что человек уже вписал; ответ приходит в колокольчик и в «Мои обращения»;
// дописать, стереть; без аккаунта — объяснение; старый сервер — честное сообщение; администратор отвечает и закрывает;
// 320 px с очень крупным текстом в обеих темах. Сервер подменён (mock-colleagues.js), люди и вопросы выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, text } from './helpers.js';
import { ready, CUR } from './mock-colleagues.js';
import { readFile } from 'node:fs/promises';

const VERSION = (await readFile(new URL('../../js/app.js', import.meta.url), 'utf8')).match(/VERSION = '([\d.]+)'/)[1];
let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

const SHOTS = process.env.CABINA_SHOTS || '';
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(600); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const realErrors = (errors) => errors.filter((e) => !/Failed to load resource/.test(e));
const box = async (loc) => { for (let i = 0; i < 30; i++) { const b = await loc.boundingBox().catch(() => null); if (b) return b; await new Promise((r) => setTimeout(r, 100)); } return null; };
const fits = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const NEW = { consents: [{ document: CUR, withdrawn_at: null }] };
const T1 = 'dddddddd-0000-4000-8000-000000000001';
const T2 = 'dddddddd-0000-4000-8000-000000000002';
const AT = '2026-10-19T09:00:00.000Z';
const LATER = '2026-10-19T15:30:00.000Z';
const answered = (db) => {
  db.tickets = [{ id: T1, state: 'answered', created_at: AT, updated_at: LATER, user_seen_at: AT, admin_seen_at: LATER, platform: 'web', version: '2.44.0',
    msgs: [{ admin: false, body: 'Не считается переотдых после второй поездки', at: AT }, { admin: true, body: 'Проверьте, что у поездки выбран «Отдых в пункте оборота».', at: LATER }] }];
};
const tab = (page, name) => page.locator(`.tab[data-tab=${name}]`).click();
async function openHelp(page) {
  await tab(page, 'extra');
  await page.locator('#extra-help').click();
  await page.waitForSelector('#help-q');
}

test('нет ответа → «Написать в поддержку»: в окне — мой вопрос, предупреждение; ушли текст, версия и тип; потом — «Мои обращения»', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW);
  await openHelp(page);
  assert.match(await text(page, '#sup-cta'), /Не нашли ответ\?[\s\S]*Написать в поддержку/, 'и без вопроса кнопка — внизу частых вопросов');
  assert.equal(await page.locator('#sup-mine').count(), 0, 'обращений нет — строки нет');
  await page.locator('#help-q').fill('приложение вылетает при открытии квитка');
  await page.waitForSelector('#sup-cta');
  await page.locator('#sup-write').click();
  const sh = top(page);
  await sh.locator('#sup-text').waitFor();
  assert.equal(await sh.locator('#sup-text').inputValue(), 'приложение вылетает при открытии квитка');
  assert.match(await text(page, '#layers .layer:last-child'), /Не пишите имена, телефоны, номера поездов[\s\S]*без вашей почты[\s\S]*версия приложения/);
  await shot(page, 'support-write-dark-390');
  await sh.locator('#sup-text').fill('Приложение вылетает, когда открываю квиток за октябрь');
  await sh.locator('#sup-send').click();
  await page.locator('#sup-list').waitFor();
  assert.deepEqual(srv.calls('support_ask').at(-1).body, { p_body: 'Приложение вылетает, когда открываю квиток за октябрь', p_platform: 'web', p_version: VERSION });
  assert.match(await text(page, '.screen'), /Мои обращения[\s\S]*Ждёт ответа[\s\S]*Вы ·[\s\S]*квиток за октябрь[\s\S]*Дописать/);
  // назад на «Помощь» — строка «Мои обращения»
  await page.locator('.screen [data-act=back]').click();
  await page.locator('#sup-mine').waitFor();
  assert.match(await text(page, '#sup-mine'), /Мои обращения[\s\S]*Ждут ответа: 1/);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('ответ поддержки: точка на колокольчике, «Ответы поддержки», в «Моих обращениях» — ответ; дописать и стереть', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW, answered);
  await tab(page, 'profile');
  await page.locator('#pr-bell .bell-dot').waitFor();
  assert.equal(await text(page, '#pr-bell .bell-dot'), '1');
  await page.locator('#pr-bell').click();
  await page.locator('#ntc-support').waitFor();
  assert.match(await text(page, '#ntc-support'), /Ответ поддержки[\s\S]*переотдых после второй[\s\S]*Ответ: Проверьте/);
  // 2.45.1 (Никита): заголовок «Ответы поддержки» не жмётся к блоку
  const gap = await page.evaluate(() => {
    const p = document.querySelector('#ntc-support'); const t = p.previousElementSibling;
    return p.getBoundingClientRect().top - t.getBoundingClientRect().bottom;
  });
  assert.ok(gap >= 8, `между заголовком и блоком ${gap}px`);
  await shot(page, 'support-bell-dark-390');
  await page.locator('#ntc-support .row').click();
  await page.locator('#sup-list').waitFor();
  assert.match(await text(page, '#sup-list'), /Есть ответ[\s\S]*Вы ·[\s\S]*Поддержка CABINA ·[\s\S]*Отдых в пункте оборота/);
  assert.ok(srv.calls('support_seen').length >= 1, 'ответ отмечен прочитанным');
  // 2.45.1 (Никита): корзинка не задевает сообщение и край карточки
  const g = await page.evaluate(() => {
    const t = document.querySelector('#sup-list .sup-t'); const b = t.querySelector('.sup-del').getBoundingClientRect();
    const m = t.querySelector('.sup-msg').getBoundingClientRect(); const c = t.getBoundingClientRect();
    return { below: m.top - b.bottom, right: c.right - b.right, top: b.top - c.top };
  });
  assert.ok(g.below >= 8 && g.right >= 8 && g.top >= 8, JSON.stringify(g));
  await shot(page, 'support-answer-dark-390');
  // дописать
  await page.locator(`[data-act=sup-more][data-id="${T1}"]`).click();
  await top(page).locator('#sup-text').fill('Выбран, всё равно не считается');
  await top(page).locator('#sup-send').click();
  await page.waitForFunction(() => /Ждёт ответа/.test(document.querySelector('#sup-list')?.innerText || ''));
  assert.deepEqual(srv.calls('support_reply').at(-1).body, { p_ticket: T1, p_body: 'Выбран, всё равно не считается' });
  // стереть
  await page.locator(`[data-act=sup-del][data-id="${T1}"]`).click();
  await page.locator('.dialog').getByText('Стереть', { exact: true }).click();
  await page.locator('.sup-empty').waitFor();
  assert.deepEqual(srv.calls('support_delete').at(-1).body, { p_ticket: T1 });
  await tab(page, 'profile');
  assert.equal(await page.locator('#pr-bell .bell-dot').count(), 0, 'точки больше нет');
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('без аккаунта: кнопка есть, окно объясняет и ведёт ко входу; на сервер ничего не уходит', async () => {
  const { context, page, errors } = await openApp(env, { guest: true });
  const sent = [];
  page.on('request', (r) => { if (/api\.cabina-app\.ru/.test(r.url())) sent.push(r.url()); });
  await openHelp(page);
  await page.locator('#help-q').fill('абракадабра непонятное');
  await page.locator('#sup-cta.none').waitFor();
  assert.match(await text(page, '#sup-cta'), /Спросите разработчика[\s\S]*нужен аккаунт/);
  await page.locator('#sup-write').click();
  assert.match(await text(page, '#layers .layer:last-child'), /с аккаунтом[\s\S]*никуда не уходят[\s\S]*cabina\.help@mail\.ru/);
  await top(page).getByText('Войти или создать аккаунт').click();
  await page.waitForFunction(() => /аккаунт/i.test(document.querySelector('.screen h1')?.innerText || ''));
  assert.deepEqual(sent, []);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('старый сервер без шага 17: честное сообщение, «Помощь» работает как раньше', async () => {
  const { context, page, errors } = await openApp(env);
  await ready(context, page, { ...NEW, supportOff: true });
  await openHelp(page);
  await page.locator('#help-q').fill('вопрос про что-то редкое');
  await page.locator('#sup-write').click();
  await top(page).locator('#sup-text').waitFor();
  await top(page).locator('#sup-send').click();
  await page.waitForFunction(() => /Поддержка на сервере ещё не включена/.test(document.querySelector('.toast-wrap')?.innerText || ''));
  assert.equal(await page.locator('#sup-mine').count(), 0);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('администратор: «Вопросы в поддержку» в колокольчике, без почты; ответить и закрыть', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW, (db) => {
    db.role = 'admin';
    db.tickets = [{ id: T2, state: 'open', created_at: AT, updated_at: AT, user_seen_at: AT, admin_seen_at: null, platform: 'android', version: '2.44.0',
      msgs: [{ admin: false, body: 'Как перенести записи на новый телефон?', at: AT }] }];
  });
  await tab(page, 'profile');
  await page.locator('#pr-bell .bell-dot').waitFor();
  assert.equal(await text(page, '#pr-bell .bell-dot'), '1');
  await page.locator('#pr-bell').click();
  await page.locator('#ntc-sup-admin').waitFor();
  assert.match(await text(page, '#ntc-sup-admin'), /Вопросы в поддержку[\s\S]*Новых: 1/);
  await page.locator('#ntc-sup-admin').click();
  await page.locator('#adm-sup').waitFor();
  const list = await text(page, '#adm-sup');
  assert.match(list, /Новых: 1[\s\S]*Ждёт ответа[\s\S]*Android · 2\.44\.0[\s\S]*Автор ·[\s\S]*новый телефон/);
  assert.doesNotMatch(list, /@/, 'почты нет');
  assert.equal(srv.calls('admin_support_seen').length, 1);
  await shot(page, 'support-admin-dark-390');
  await page.locator(`[data-sup-ans][data-id="${T2}"]`).click();
  await top(page).locator('#sup-text').fill('Настройки → Данные и резервная копия → «Сохранить копию».');
  await top(page).locator('#sup-close-tick').check();
  await top(page).locator('#sup-send').click();
  await page.waitForFunction(() => /Закрыто/.test(document.querySelector('#adm-sup')?.innerText || ''));
  assert.deepEqual(srv.calls('admin_support_answer').at(-1).body, { p_ticket: T2, p_body: 'Настройки → Данные и резервная копия → «Сохранить копию».', p_close: true });
  assert.equal(await page.locator(`[data-sup-close][data-id="${T2}"]`).count(), 0, 'закрытое не закрыть второй раз');
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

test('обычный человек: «Вопросов в поддержку» нет, список администратора не запрашивается', async () => {
  const { context, page, errors } = await openApp(env);
  const srv = await ready(context, page, NEW);
  await tab(page, 'profile');
  await page.locator('#pr-bell').click();
  await page.locator('#ntc-page').waitFor();
  assert.equal(await page.locator('#ntc-sup-admin').count(), 0);
  assert.equal(srv.calls('admin_support').length, 0);
  assert.deepEqual(realErrors(errors), []);
  await context.close();
});

for (const theme of ['dark', 'light']) {
  test(`320 px, очень крупный текст, ${theme === 'dark' ? 'тёмная' : 'светлая'} тема: кнопка, окно и обращения помещаются`, async () => {
    const { context, page, errors } = await openApp(env);
    await ready(context, page, NEW, answered);
    await page.evaluate(async (t) => { const s = await import('./js/store.js'); await s.saveSettings({ theme: t, textSize: 'xl' }); }, theme);
    await page.reload(); await page.waitForSelector('.screen');
    await page.setViewportSize({ width: 320, height: 640 });
    await openHelp(page);
    await page.locator('#sup-mine').waitFor();
    assert.ok(await fits(page));
    await shot(page, `support-help-${theme}-320-xl`);
    await page.locator('#help-q').fill('абракадабра непонятное');
    await page.waitForFunction(() => !document.querySelector('#sup-mine'));
    await page.locator('#sup-cta.none').waitFor();
    assert.ok(await fits(page), 'экран без прокрутки вбок');
    const b = await page.locator('#sup-write').boundingBox();
    assert.ok(b.x >= 0 && b.x + b.width <= 320, 'кнопка в ширину экрана');
    await shot(page, `support-cta-${theme}-320-xl`);
    await page.locator('#sup-write').click();
    await top(page).locator('#sup-text').waitFor();
    const s = await top(page).locator('#sup-send').boundingBox();
    assert.ok(s.x >= 0 && s.x + s.width <= 320);
    await shot(page, `support-write-${theme}-320-xl`);
    await top(page).locator('.sheet-head [data-close]').click();
    await page.locator('#help-q').fill('');
    await page.locator('#sup-mine').click();
    await page.locator('#sup-list').waitFor();
    assert.ok(await fits(page));
    for (const sel of ['.sup-msg.me', '.sup-msg.adm', '.sup-more', '.sup-del']) {
      const r = await box(page.locator(sel).first());
      assert.ok(r.x >= 0 && r.x + r.width <= 320, `${sel} в экране`);
    }
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, `support-list-${theme}-320-xl`);
    assert.deepEqual(realErrors(errors), []);
    await context.close();
  });
}
