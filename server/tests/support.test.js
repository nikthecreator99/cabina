// Сервер, шаг 17: «Написать в поддержку».
// Главные вопросы: видит ли чужой моё обращение? Может ли кто-то, кроме администратора, читать и отвечать?
// Видит ли администратор почту или id автора? Стирается ли всё? Все имена и тексты — выдуманные.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startDb } from './db.js';

let db;
before(async () => { db = await startDb(); });
after(async () => { await db?.stop(); });

const q = (text, who) => {
  const r = db.sql(text, who);
  assert.ok(r.ok, `ожидался успех: ${r.err}\n${text}`);
  return r.rows;
};
const fails = (text, who, re) => {
  const r = db.sql(text, who);
  assert.ok(!r.ok, `ожидался отказ:\n${text}`);
  assert.match(r.err, re);
};
const json = (text, who) => JSON.parse(q(text, who)[0]);
const lit = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const count = (sql, who) => Number(q(sql, who)[0]);

let n = 0;
function account({ consent = 'privacy-7', admin = false } = {}) {
  const code = `SUP${++n}`.padEnd(10, 'X');
  q(`insert into private.invites (code_hash) values (private.hash_code('${code}'))`);
  const r = db.sql(`insert into auth.users (email, raw_user_meta_data)
    values ('s${n}@example.test', '{"consent":"${consent}","invite":"${code}","platform":"web","version":"2.44.0"}'::jsonb) returning id`, 'auth');
  assert.ok(r.ok, r.err);
  const id = r.rows[0];
  if (admin) q(`update public.profiles set role = 'admin' where id = '${id}'`);
  return id;
}
const askSup = (who, body, plat = 'web', ver = '2.44.0') =>
  q(`select public.support_ask(${lit(body)}, ${lit(plat)}, ${lit(ver)})`, who)[0];
const mine = (who) => json('select public.my_support()', who);
const adminList = (who) => json('select public.admin_support()', who);

test('редакция согласия privacy-7: со старой написать нельзя, свои обращения видны всегда', () => {
  assert.equal(q(`select value from private.config where key = 'consent_version'`)[0], 'privacy-7');
  const me = account();
  const t = askSup(me, 'Как перенести записи на новый телефон?');
  q(`update public.consents set document = 'privacy-6' where user_id = '${me}'`);
  fails(`select public.support_ask('Ещё вопрос по отдыху', null, null)`, me, /consent required/);
  fails(`select public.support_reply('${t}', 'Уточняю вопрос')`, me, /consent required/);
  assert.equal(mine(me).length, 1, 'своё обращение видно и без новой редакции');
  q(`select public.support_delete('${t}')`, me);
  assert.equal(mine(me).length, 0, 'стереть можно и без новой редакции');
});

test('обращение видит только автор; писать в таблицы напрямую нельзя никому', () => {
  const a = account();
  const b = account();
  const t = askSup(a, 'Не считается переотдых в Сумском Посаде');
  assert.equal(count('select count(*) from public.support_tickets', a), 1);
  assert.equal(count('select count(*) from public.support_msgs', a), 1);
  assert.equal(count('select count(*) from public.support_tickets', b), 0, 'чужой не видит обращение');
  assert.equal(count('select count(*) from public.support_msgs', b), 0, 'чужой не видит сообщения');
  assert.equal(mine(b).length, 0);
  fails('select count(*) from public.support_tickets', 'anon', /permission denied/);
  fails('select count(*) from public.support_msgs', 'anon', /permission denied/);
  fails(`select public.support_ask('Вопрос без входа', null, null)`, 'anon', /permission denied/);
  fails('select public.my_support()', 'anon', /permission denied/);
  fails(`insert into public.support_tickets (user_id) values ('${b}')`, b, /permission denied/);
  fails(`insert into public.support_msgs (ticket_id, body) values ('${t}', 'Подлог')`, b, /permission denied/);
  fails(`insert into public.support_msgs (ticket_id, body, from_admin) values ('${t}', 'Подлог', true)`, a, /permission denied/);
  fails(`update public.support_tickets set state = 'closed' where id = '${t}'`, a, /permission denied/);
  fails(`delete from public.support_msgs where ticket_id = '${t}'`, a, /permission denied/);
  // чужой не может дописать, стереть или ответить
  fails(`select public.support_reply('${t}', 'Я тоже так думаю')`, b, /not found/);
  q(`select public.support_delete('${t}')`, b);
  assert.equal(mine(a).length, 1, 'чужой не стёр моё обращение');
  fails(`select public.admin_support()`, a, /forbidden/);
  fails(`select public.admin_support_answer('${t}', 'Ответ не от администратора')`, b, /forbidden/);
  fails(`select public.admin_support_seen()`, a, /forbidden/);
  // в своём обращении нет id автора и почты
  const s = mine(a)[0];
  assert.deepEqual(Object.keys(s).sort(), ['created_at', 'id', 'msgs', 'state', 'unseen', 'updated_at']);
  assert.deepEqual(s.msgs.map((m) => [m.admin, m.body]), [[false, 'Не считается переотдых в Сумском Посаде']]);
});

test('текст чистится, пустое и мусорная версия не проходят', () => {
  const me = account();
  fails(`select public.support_ask('  ', null, null)`, me, /empty/);
  fails(`select public.support_ask('а', null, null)`, me, /empty/);
  const t = q(`select public.support_ask(${lit('  Как   считается\n\nполный отдых?  ')}, 'windows', '<b>1</b>')`, me)[0];
  assert.deepEqual(q(`select platform, app_version from public.support_tickets where id = '${t}'`, me), ['|']);
  assert.equal(mine(me)[0].msgs[0].body, 'Как считается полный отдых?');
  q(`select public.support_reply('${t}', ${lit('x'.repeat(1500))})`, me);
  assert.equal(mine(me)[0].msgs[1].body.length, 1000, 'длинный текст обрезается до 1000');
});

test('администратор отвечает: без почты и id автора; ответ приходит автору непрочитанным', () => {
  const adm = account({ admin: true });
  const a = account();
  const t = askSup(a, 'Можно ли выгрузить поездки в таблицу?', 'android', '2.44.0');
  let list = adminList(adm);
  const it = list.find((x) => x.id === t);
  assert.ok(it);
  assert.deepEqual(Object.keys(it).sort(), ['created_at', 'id', 'msgs', 'platform', 'state', 'unseen', 'updated_at', 'version']);
  assert.equal(it.unseen, true);
  assert.equal(it.platform, 'android');
  const raw = JSON.stringify(list);
  assert.ok(!raw.includes('example.test'), 'нет почты');
  assert.ok(!raw.includes(a), 'нет id автора');
  q('select public.admin_support_seen()', adm);
  assert.equal(adminList(adm).find((x) => x.id === t).unseen, false);
  assert.equal(mine(a)[0].unseen, false, 'ответа ещё нет');
  q(`select public.admin_support_answer('${t}', 'Да: Настройки → Данные → Таблица.')`, adm);
  let s = mine(a)[0];
  assert.equal(s.state, 'answered');
  assert.equal(s.unseen, true, 'ответ — новый для автора');
  assert.deepEqual(s.msgs.map((m) => m.admin), [false, true]);
  q('select public.support_seen()', a);
  assert.equal(mine(a)[0].unseen, false);
  // автор дописал — снова «открыто» и новое для администратора
  q(`select public.support_reply('${t}', 'Спасибо, а в Excel откроется?')`, a);
  list = adminList(adm);
  assert.equal(list.find((x) => x.id === t).state, 'open');
  assert.equal(list.find((x) => x.id === t).unseen, true);
  assert.equal(list[0].id, t, 'открытые — выше');
  fails(`select public.admin_support_answer('${t}', ' ')`, adm, /empty/);
  fails(`select public.admin_support_answer(gen_random_uuid(), 'Ответ')`, adm, /not found/);
  // закрыть: автор больше не может дописать
  q(`select public.admin_support_answer('${t}', 'Откроется.', true)`, adm);
  assert.equal(mine(a)[0].state, 'closed');
  fails(`select public.support_reply('${t}', 'Ещё вопрос')`, a, /closed/);
  q(`select public.admin_support_answer('${t}', null, true)`, adm);
  assert.equal(mine(a)[0].msgs.length, 4, 'закрыть без текста — сообщение не добавляется');
});

test('лимиты: 3 обращения и 20 сообщений в день, 20 в одном обращении', () => {
  const me = account();
  const ts = [1, 2, 3].map((i) => askSup(me, `Вопрос номер ${i}`));
  fails(`select public.support_ask('Четвёртый вопрос', null, null)`, me, /limit/);
  for (let i = 0; i < 17; i++) q(`select public.support_reply('${ts[0]}', 'Уточнение ${i}')`, me);
  fails(`select public.support_reply('${ts[1]}', 'Уже двадцать первое')`, me, /limit/);
  // на следующий день — снова можно, но в первом обращении уже 18 сообщений
  q(`update public.support_msgs set created_at = created_at - interval '1 day'`);
  q(`update public.support_tickets set created_at = created_at - interval '1 day'`);
  askSup(me, 'Новый день — новый вопрос');
  q(`select public.support_reply('${ts[0]}', 'Девятнадцатое')`, me);
  q(`select public.support_reply('${ts[0]}', 'Двадцатое')`, me);
  fails(`select public.support_reply('${ts[0]}', 'Двадцать первое')`, me, /limit/);
});

test('стереть обращение, удалить аккаунт, очистка через 90 дней, «что сервер знает»', () => {
  const adm = account({ admin: true });
  const a = account();
  const t1 = askSup(a, 'Первое обращение');
  const t2 = askSup(a, 'Второе обращение');
  q(`select public.admin_support_answer('${t2}', 'Ответ на второе')`, adm);
  const data = json('select public.export_my_data()', a);
  assert.ok(Array.isArray(data.support));
  assert.equal(data.support.length, 2);
  assert.ok(data.support.every((x) => !('id' in x) && !('unseen' in x)));
  assert.match(data.email, /example.test/, 'прежняя часть выгрузки на месте');
  q(`select public.support_delete('${t1}')`, a);
  assert.equal(count(`select count(*) from public.support_msgs where ticket_id = '${t1}'`), 0, 'сообщения стёрты вместе с обращением');
  // очистка: старше 90 дней от последнего сообщения
  q(`update public.support_tickets set updated_at = now() - interval '91 days' where id = '${t2}'`);
  q('select private.cleanup_logs()');
  assert.equal(count(`select count(*) from public.support_tickets where id = '${t2}'`), 0);
  assert.equal(count(`select count(*) from public.support_msgs where ticket_id = '${t2}'`), 0);
  // удаление аккаунта стирает всё
  const b = account();
  const t3 = askSup(b, 'Удалю аккаунт после вопроса');
  q('select public.delete_my_account()', b);
  assert.equal(count(`select count(*) from public.support_tickets where id = '${t3}'`), 0);
  assert.equal(count(`select count(*) from public.support_msgs where ticket_id = '${t3}'`), 0);
  fails('select private.cleanup_logs()', a, /permission denied/);
  fails('select private.export_my_data_0016()', a, /permission denied/);
});
