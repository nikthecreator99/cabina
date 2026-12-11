// Сервер, шаг 21: «Предложить новость» (решения Никиты 11.12.2026).
// Главные вопросы: кто может предлагать (режим off / admin / on и Плюс)? Видит ли кто-то чужие предложения, почту или id автора?
// Имя — только если автор сам подписал; карточка — только если его можно найти. Всё ли стирается? Тексты и люди — выдуманные.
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
const mode = (m) => q(`update private.config set value = '${m}' where key = 'news_suggest'`);

let n = 0;
function account({ admin = false, plus = false, card = null } = {}) {
  const code = `SUG${++n}`.padEnd(10, 'X');
  q(`insert into private.invites (code_hash) values (private.hash_code('${code}'))`);
  const r = db.sql(`insert into auth.users (email, raw_user_meta_data)
    values ('s${n}@example.test', '{"consent":"privacy-9","invite":"${code}","platform":"web","version":"2.55.0"}'::jsonb) returning id`, 'auth');
  assert.ok(r.ok, r.err);
  const id = r.rows[0];
  if (admin) q(`update public.profiles set role = 'admin' where id = '${id}'`);
  if (plus) q(`insert into private.plus (user_id, until) values ('${id}', now() + interval '30 days')`);
  if (card) q(`insert into public.cards (user_id, name, role, depot, searchable) values ('${id}', ${lit(card.name)}, 'driver', ${lit(card.depot)}, ${card.find ? 'true' : 'false'})`);
  return id;
}
const suggest = (who, { title = 'Новое в депо', body = 'Текст предложения', link = null, photo = null, sign = false, name = null } = {}) =>
  q(`select public.news_suggest(${lit(title)}, ${lit(body)}, ${lit(link)}, ${lit(photo)}, ${sign}, ${lit(name)})`, who)[0];
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1996, 5)]).toString('base64');

test('режим «только администратор» (по умолчанию): предлагает только он, подписчик Плюса — нет', () => {
  assert.equal(q(`select value from private.config where key = 'news_suggest'`)[0], 'admin');
  const adm = account({ admin: true });
  const plus = account({ plus: true });
  const me = account();
  assert.equal(q('select public.news_suggest_state()', adm)[0], 'on');
  assert.equal(q('select public.news_suggest_state()', plus)[0], 'off');
  assert.equal(q('select public.news_suggest_state()', me)[0], 'off');
  fails(`select public.news_suggest('Заголовок', 'Текст')`, plus, /suggest off/);
  fails(`select public.news_suggest('Заголовок', 'Текст')`, 'anon', /permission denied/);
  assert.ok(suggest(adm));
  mode('off');
  assert.equal(q('select public.news_suggest_state()', adm)[0], 'off');
  fails(`select public.news_suggest('Заголовок', 'Текст')`, adm, /suggest off/);
  mode('admin');
});

test('режим «on»: подписчик Плюса — да, без Плюса — «нужен Плюс»; лимиты; имя — только с подписью', () => {
  mode('on');
  try {
    const plus = account({ plus: true });
    const me = account();
    assert.equal(q('select public.news_suggest_state()', plus)[0], 'on');
    assert.equal(q('select public.news_suggest_state()', me)[0], 'plus');
    fails(`select public.news_suggest('Заголовок', 'Текст')`, me, /plus required/);
    fails(`select public.news_suggest('Заголовок', 'Текст', null, null, true, null)`, plus, /cabina: name/);
    fails(`select public.news_suggest('Заголовок', 'Текст', null, 'не фото')`, plus, /bad photo/);
    const id = suggest(plus, { sign: false, name: 'Пётр' });
    const mine = json('select public.my_news_suggestions()', plus).list;
    assert.equal(mine.length, 1);
    assert.equal(mine[0].name, null, 'без подписи имя не хранится');
    assert.equal(mine[0].state, 'new');
    suggest(plus, { sign: true, name: '  Пётр   С.  ' });
    assert.equal(json('select public.my_news_suggestions()', plus).list[0].name, 'Пётр С.');
    const empty = suggest(plus, { title: '' }); // 2.55.1: заголовок необязателен
    assert.equal(json('select public.my_news_suggestions()', plus).list.find((x) => x.id === empty).title, '');
    fails(`select public.news_suggest('Четвёртое', 'Текст')`, plus, /limit/, 'не больше 3 в сутки');
    assert.equal(json('select public.my_news_suggestions()', me).list.length, 0, 'чужие не видны');
    q(`select public.news_suggest_delete('${id}')`, me);
    assert.equal(json('select public.my_news_suggestions()', plus).list.length, 3, 'чужой не может отозвать');
    q(`select public.news_suggest_delete('${id}')`, plus);
    assert.equal(json('select public.my_news_suggestions()', plus).list.length, 2);
  } finally { mode('admin'); }
});

test('администратор: видит без почты и id, одобряет с правкой (фото переходит) или отклоняет; автор видит решение', () => {
  mode('on');
  try {
    const adm = account({ admin: true });
    const a = account({ plus: true, card: { name: 'Анна Выдуманная', depot: 'ТЧ-99', find: true } });
    const b = account({ plus: true, card: { name: 'Борис Выдуманный', depot: 'ТЧ-98', find: false } });
    const reader = account();
    fails('select public.admin_news_suggestions()', a, /forbidden/);
    fails(`select public.admin_news_decide(gen_random_uuid(), true)`, a, /forbidden/);
    fails('select count(*) from public.news_suggestions', a, /permission denied/);
    const s1 = suggest(a, { title: 'Ёлка в депо', body: 'Праздник', link: 'https://example.test/e', photo: jpeg, sign: true, name: 'Анна В.' });
    const s2 = suggest(b, { title: 'Без подписи', body: 'Текст', sign: false });
    const s3 = suggest(b, { title: 'Не подойдёт', body: 'Слухи' });
    const list = json('select public.admin_news_suggestions()', adm);
    const text = JSON.stringify(list);
    assert.ok(!text.includes(a) && !text.includes(b) && !/@example\.test/.test(text), 'ни id, ни почты');
    assert.deepEqual(list.filter((x) => [s1, s2, s3].includes(x.id)).map((x) => [x.title, x.photo, x.name]),
      [['Ёлка в депо', true, 'Анна В.'], ['Без подписи', false, null], ['Не подойдёт', false, null]]);
    assert.equal(q(`select public.admin_news_suggestion_photo('${s1}')`, adm)[0], jpeg);
    assert.ok(Number(q('select public.admin_news_pending()', adm)[0]) >= 3);
    assert.equal(Number(q('select public.admin_news_pending()', a)[0]), 0);
    // одобрить с правкой заголовка
    const n1 = q(`select public.admin_news_decide('${s1}', true, 'Ёлка в депо ТЧ-99', 'Праздник для детей', 'https://example.test/e')`, adm)[0];
    const n2 = q(`select public.admin_news_decide('${s2}', true)`, adm)[0];
    q(`select public.admin_news_decide('${s3}', false)`, adm);
    fails(`select public.admin_news_decide('${s3}', true)`, adm, /not found/, 'решённое второй раз не решить');
    const v1 = json(`select public.news_one('${n1}')`, reader);
    assert.equal(v1.title, 'Ёлка в депо ТЧ-99');
    assert.ok(v1.photo > 0, 'фото перешло в новость');
    assert.equal(v1.by.name, 'Анна В.');
    assert.equal(v1.by.card.name, 'Анна Выдуманная', 'автора можно найти — карточка');
    assert.equal(v1.by.card.id, a);
    assert.equal(json(`select public.news_one('${n1}')`, 'anon').by.card, null, 'без входа — без карточки');
    assert.equal(json(`select public.news_one('${n1}')`, a).by.card, null, 'себе — без карточки');
    const v2 = json(`select public.news_one('${n2}')`, reader);
    assert.deepEqual(v2.by, { name: null, card: null }, '«Предложил пользователь» — без имени и карточки');
    assert.equal(JSON.stringify(v2).includes(b), false);
    // новость администратора — без строки «Предложил»
    const own = q(`select public.news_post('Своя новость', 'Текст')`, adm)[0];
    assert.equal(json(`select public.news_one('${own}')`, reader).by, undefined);
    // автор видит решения
    const mineB = json('select public.my_news_suggestions()', b);
    assert.deepEqual(mineB.list.map((x) => x.state).sort(), ['published', 'rejected']);
    assert.equal(mineB.unseen, 2);
    q('select public.news_suggestions_seen()', b);
    assert.equal(json('select public.my_news_suggestions()', b).unseen, 0);
    assert.equal(json('select public.export_my_data()', b).news_suggestions.length, 2);
    // отклонённое стирается через 30 дней
    q(`update public.news_suggestions set decided_at = now() - interval '31 days' where id = '${s3}'`);
    q('select private.cleanup_logs()');
    assert.equal(Number(q(`select count(*) from public.news_suggestions where id = '${s3}'`)[0]), 0);
    // удалил аккаунт — подпись и связь стираются, новость остаётся «Предложил пользователь»
    q('select public.delete_my_account()', a);
    assert.deepEqual(json(`select public.news_one('${n1}')`, reader).by, { name: null, card: null });
    assert.equal(Number(q(`select count(*) from public.news_authors where news_id = '${n1}'`)[0]), 0);
    // удалили новость — пропадает и предложение автора
    q(`select public.news_delete('${n2}')`, adm);
    assert.equal(json('select public.my_news_suggestions()', b).list.length, 0);
  } finally { mode('admin'); }
});
