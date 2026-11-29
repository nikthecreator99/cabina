// Аудит безопасности 28.11.2026, пункт 11 (XSS): во всех местах, где на экран попадает текст человека — свои записи
// и то, что приходит с сервера от других людей (имена коллег, депо, станции статуса, группы, заметки о локомотивах,
// идеи, обращения в поддержку), — подкладываем разметку. Ни одна её часть не должна стать элементом страницы.
// Сервер подменён (mock-colleagues.js), все люди и данные выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startEnv, openApp, seed, waitNoLayers } from './helpers.js';
import { ME, ANNA, OLEG, ready, CUR } from './mock-colleagues.js';

let env;
before(async () => { env = await startEnv(); });
after(async () => { await env?.stop(); });

// «Злой» текст: закрывает кавычки атрибута и вставляет свои элементы (короткий — чтобы пролезть в любые пределы длины)
const P = `"'><i class=xp></i><img src=x data-xp>`;
const top = (page) => page.locator('#layers .layer:not(.closing)').last();
const tab = (page, name) => page.locator(`.tab[data-tab=${name}]`).click();
// закрыть все окна (кнопкой «закрыть» или «Назад» в окне) и вернуться на экран ниже
async function closeAll(page) {
  for (let i = 0; i < 5 && await page.locator('#layers .layer:not(.closing)').count(); i++) {
    const x = top(page).locator('button[data-close], [data-act=back]').first();
    if (await x.count()) await x.click(); else await page.keyboard.press('Escape');
    await page.waitForTimeout(250);
  }
}
async function back(page) { await closeAll(page); await page.locator('.screen .page-head [data-act=back]').last().click(); await page.waitForTimeout(250); }
async function clean(page, where) {
  await page.waitForTimeout(150);
  const n = await page.evaluate(() => document.querySelectorAll('.xp, [data-xp], img[src="x"]').length);
  assert.equal(n, 0, `разметка из текста стала элементом страницы: ${where}`);
}
const G1 = 'bbbbbbbb-0000-4000-8000-000000000001';
const N1 = 'dddddddd-0000-4000-8000-000000000001';
const T1 = 'eeeeeeee-0000-4000-8000-000000000001';
const AT = '2026-10-19T09:00:00Z';

test('свои записи с разметкой: главная, поиск, заметки, телефоны, участки, профиль', async () => {
  const { context, page, errors } = await openApp(env);
  await seed(page, {
    routes: [{ id: 'r1', from: P, to: `Б${P}`, stations: [`С${P}`], distanceKm: 100 }],
    trips: [{ id: 't1', start: '2026-10-19T08:00', end: '2026-10-19T16:00', routeId: 'r1', routeLabel: P, locoType: P, locoNumber: P, routeNo: P }],
    absences: [{ id: 'ab1', type: 'other', name: P, norm: false, start: '2026-10-12', end: '2026-10-12' }], // 2.47: «Другое» со своим названием
  });
  await page.evaluate(async (p) => {
    const s = await import('./js/store.js');
    await s.saveNote({ id: 'n1', type: p, number: p, text: p, createdAt: Date.now() });
    await s.saveContact({ id: 'c1', group: p, name: p, who: p, phones: ['+7 900 000-00-01'], note: p });
    await s.saveProfile({ name: p, depot: p, phone: p });
    await s.saveSettings({ houses: { [p]: { name: p, minRest: 240 } } });
  }, P);
  await page.reload(); await page.waitForSelector('.screen');
  await clean(page, 'главная');
  await page.locator('.trip').first().click(); await clean(page, 'форма поездки');
  await closeAll(page);
  await page.locator('[data-act=go][data-page=search]').click();
  await page.locator('.screen[data-page=search] input').fill('Б');
  await clean(page, 'поиск поездок');
  await back(page);
  await tab(page, 'extra');
  await page.locator('[data-act=extra-notes]').click(); await clean(page, 'заметки');
  await page.locator('#notes-q').fill('xp'); await clean(page, 'поиск по заметкам');
  await page.locator('[data-act=extra-back]').click();
  await page.locator('[data-act=extra-phones]').click(); await clean(page, 'телефоны');
  await tab(page, 'home');
  await page.locator('[data-act=absences]').click(); await clean(page, 'отвлечения: «Другое» со своим названием');
  await closeAll(page);
  await page.locator('.hero[data-act=stats]').first().click(); await clean(page, 'статистика: отвлечения и режим труда и отдыха');
  await back(page);
    await tab(page, 'profile'); await clean(page, 'профиль');
  assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
  await context.close();
});

test('чужой текст с сервера с разметкой: коллеги, статус, группы, заметки, идеи, поддержка, колокольчик', async () => {
  const { context, page, errors } = await openApp(env);
  await ready(context, page, { consents: [{ document: CUR, withdrawn_at: null }], role: 'admin' }, (db) => {
    db.cards[ANNA].name = `Анна${P}`; db.cards[ANNA].depot = P;
    db.cards[OLEG].name = `Олег${P}`;
    db.links = [{ from_id: ME, to_id: ANNA, state: 'accepted' }, { from_id: OLEG, to_id: ME, state: 'pending' }];
    db.statuses = { [ANNA]: { kind: 'trip', place: P, dest: P, part: 'morning', note: null, until_at: null, after_kind: null, updated_at: '2026-10-20T08:50:00Z' } };
    db.access = [{ user_id: ANNA, item: 'status', viewer_id: ME }, { user_id: ANNA, item: 'place', viewer_id: ME }];
    db.groups = [{ id: G1, name: `Бригада${P}`.slice(0, 30), listed: false, open: false }];
    db.members = [{ group_id: G1, user_id: ME, role: 'admin', show_status: true, show_place: true, joined_at: AT },
      { group_id: G1, user_id: ANNA, role: 'member', show_status: true, show_place: true, joined_at: AT }];
    db.colNotes = [{ id: N1, user_id: ANNA, loco_type: '2ЭС5К', loco_num: '405', body: `Обогрев${P}`, month: '2026-10-01', useful: 1 }];
    db.ideas = [{ id: 'aaaaaaaa-0000-4000-8000-000000000777', body: `Идея${P}`, state: 'accepted', created_at: AT, answered_at: AT, admin_note: `Ответ${P}`, seen_at: null }];
    db.tickets = [{ id: T1, state: 'answered', created_at: AT, updated_at: AT, user_seen_at: null, admin_seen_at: AT, platform: 'web', version: '2.44.0',
      msgs: [{ admin: false, body: `Вопрос${P}`, at: AT }, { admin: true, body: `Ответ${P}`, at: AT }] }];
  });
  await tab(page, 'profile');
  await page.locator('#col-entry').click();
  await page.locator('#col-sec').waitFor();
  await clean(page, 'мои коллеги и предложения');
  await page.locator('.screen [data-id]', { hasText: 'Анна' }).first().click().catch(() => {});
  await clean(page, 'окно коллеги');
  await closeAll(page);
  await back(page);
  if (await page.locator('#grp-entry').count()) {
    await page.locator('#grp-entry').click(); await clean(page, 'группы');
    await page.locator('#grp-q').fill('Бри'); await clean(page, 'поиск групп');
    await page.locator('#grp-q').fill('');
    await page.locator('[data-act=grp-open]').first().click().catch(() => {});
    await page.waitForTimeout(300); await clean(page, 'группа');
    await back(page);
    await back(page);
  }
  await page.locator('#pr-bell').click();
  await page.locator('.screen[data-page=notices]').waitFor();
  await clean(page, 'колокольчик');
  for (const sel of ['#ntc-sup-admin', '#ntc-admin-ideas', '[data-act=ntc-admin]']) {
    if (await page.locator(sel).count()) { await page.locator(sel).first().click(); await clean(page, `администратор: ${sel}`); await closeAll(page); }
  }
  await page.locator('.screen[data-page=notices] [data-page=support]').first().click().catch(() => {});
  await clean(page, 'мои обращения');
  // заметки коллег: на экране заметок и в поездке по номеру локомотива
  await page.evaluate(async () => { const c = await import('./js/colleagues.js'); c.colNotesFor('2ЭС5К', '405'); });
  await tab(page, 'extra');
  await page.locator('[data-act=extra-notes]').click(); await clean(page, 'заметки коллег');
  assert.deepEqual(errors.filter((e) => !/Failed to load resource|Content Security Policy/.test(e)), []);
  await context.close();
});

test('разметка в ответе CABINA AI и в источниках не становится элементами', async () => {
  const { context, page } = await openApp(env);
  const html = await page.evaluate(async (p) => {
    const ai = await import('./js/ai.js');
    const d = document.createElement('div');
    d.innerHTML = ai.answerHtml(`Ответ [1] ${p}`);
    return d.querySelectorAll('.xp, [data-xp], img').length;
  }, P);
  assert.equal(html, 0);
  await context.close();
});
