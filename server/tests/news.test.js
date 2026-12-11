// Сервер, шаг 20: «Новости CABINA».
// Главные вопросы: может ли кто-то, кроме администратора, публиковать? Видно ли, кто поставил реакцию?
// Можно ли читать без аккаунта и ставить реакцию без согласия? Стираются ли реакции? Тексты — выдуманные.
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

let n = 0;
function account({ consent = 'privacy-9', admin = false } = {}) {
  const code = `NEW${++n}`.padEnd(10, 'X');
  q(`insert into private.invites (code_hash) values (private.hash_code('${code}'))`);
  const r = db.sql(`insert into auth.users (email, raw_user_meta_data)
    values ('n${n}@example.test', '{"consent":"${consent}","invite":"${code}","platform":"web","version":"2.55.0"}'::jsonb) returning id`, 'auth');
  assert.ok(r.ok, r.err);
  const id = r.rows[0];
  if (admin) q(`update public.profiles set role = 'admin' where id = '${id}'`);
  return id;
}
const post = (who, title, body, link = null) => q(`select public.news_post(${lit(title)}, ${lit(body)}, ${lit(link)})`, who)[0];
const feed = (who) => json('select public.news_feed()', who);
const react = (who, id, kind) => json(`select public.news_react('${id}', ${lit(kind)})`, who);

test('редакция согласия privacy-9; публикует только администратор', () => {
  assert.equal(q(`select value from private.config where key = 'consent_version'`)[0], 'privacy-9');
  const adm = account({ admin: true });
  const me = account();
  fails(`select public.news_post('Индексация зарплаты', 'Текст новости')`, me, /forbidden/);
  fails(`select public.news_post('Индексация зарплаты', 'Текст новости')`, 'anon', /permission denied/);
  const id = post(adm, 'Индексация с 1 января', 'Первый абзац.\r\n\r\n\r\n\r\nВторой абзац.  \nТретья строка', 'https://example.test/doc');
  const one = json(`select public.news_one('${id}')`, 'anon');
  assert.equal(one.title, 'Индексация с 1 января');
  assert.equal(one.body, 'Первый абзац.\n\nВторой абзац.\nТретья строка', 'абзацы сохраняются, лишние пустые строки — нет');
  assert.equal(one.link, 'https://example.test/doc');
  assert.equal(one.mine, null);
  // ссылка не https или с кавычками — без ссылки
  const id2 = post(adm, 'Новость без ссылки', 'Текст', 'javascript:alert(1)');
  assert.equal(json(`select public.news_one('${id2}')`, adm).link, null);
  const id3 = post(adm, 'Ещё новость', 'Текст', 'https://example.test/"><b>');
  assert.equal(json(`select public.news_one('${id3}')`, adm).link, null);
  fails(`select public.news_post('Заголовок', 'Т')`, adm, /empty/);
  fails(`select public.news_post(null, '   ')`, adm, /empty/);
  // 2.55.1 (шаг 22): заголовок необязателен — пустой хранится как ''
  const noTitle = post(adm, '   ', 'Новость без заголовка');
  assert.equal(json(`select public.news_one('${noTitle}')`, 'anon').title, '');
  const noTitle2 = post(adm, null, 'Ещё без заголовка');
  assert.equal(json(`select public.news_one('${noTitle2}')`, 'anon').title, '');
  q(`select public.news_edit('${noTitle2}', null, 'Правка без заголовка')`, adm);
  assert.equal(json(`select public.news_one('${noTitle2}')`, 'anon').body, 'Правка без заголовка');
  q(`select public.news_delete('${noTitle}')`, adm);
  q(`select public.news_delete('${noTitle2}')`, adm);
  fails(`select public.news_edit('${id}', 'Изменённый заголовок', 'Текст')`, me, /forbidden/);
  fails(`select public.news_delete('${id}')`, me, /forbidden/);
  q(`select public.news_edit('${id}', 'Индексация с 1 января 2027', 'Новый текст')`, adm);
  assert.equal(json(`select public.news_one('${id}')`, me).title, 'Индексация с 1 января 2027');
  q(`select public.news_delete('${id2}'), public.news_delete('${id3}')`, adm);
});

test('таблицы напрямую закрыты для всех', () => {
  const me = account();
  for (const who of ['anon', me]) {
    fails('select count(*) from public.news', who, /permission denied/);
    fails('select count(*) from public.news_reactions', who, /permission denied/);
    fails(`insert into public.news (title, body) values ('Подлог', 'Текст')`, who, /permission denied/);
  }
  const id = feed(me)[0].id;
  fails(`insert into public.news_reactions (news_id, user_id, kind) values ('${id}', '${me}', 'like')`, me, /permission denied/);
});

test('реакции: одна на новость, видны только числа, без аккаунта и без согласия — нельзя', () => {
  const adm = account({ admin: true });
  const a = account();
  const b = account();
  const old = account();
  q(`update public.consents set document = 'privacy-8' where user_id = '${old}'`);
  const id = post(adm, 'Новый курс ПТЭ', 'В обучении появился модуль 18');
  fails(`select public.news_react('${id}', 'like')`, 'anon', /permission denied/);
  fails(`select public.news_react('${id}', 'like')`, old, /consent required/);
  assert.ok(feed(old).some((x) => x.id === id), 'читать можно и со старой редакцией');
  fails(`select public.news_react('${id}', 'angry')`, a, /bad kind/);
  fails(`select public.news_react(gen_random_uuid(), 'like')`, a, /not found/);
  let r = react(a, id, 'like');
  assert.deepEqual(r.counts, { like: 1 });
  assert.equal(r.mine, 'like');
  r = react(a, id, 'fire');
  assert.deepEqual(r.counts, { fire: 1 }, 'поменять, а не добавить вторую');
  react(b, id, 'fire');
  const seenB = feed(b).find((x) => x.id === id);
  assert.deepEqual(seenB.counts, { fire: 2 });
  assert.equal(seenB.mine, 'fire');
  const seenAnon = json(`select public.news_one('${id}')`, 'anon');
  assert.equal(seenAnon.mine, null, 'без входа своей реакции нет');
  const text = JSON.stringify(feed(adm)) + JSON.stringify(seenAnon);
  assert.ok(!text.includes(a) && !text.includes(b), 'ни в ленте, ни у администратора нет id тех, кто поставил');
  assert.ok(!/@example\.test/.test(text), 'и почты нет');
  r = react(a, id, null);
  assert.deepEqual(r.counts, { fire: 1 });
  assert.equal(r.mine, null);
  // выгрузка своих данных
  const mine = json('select public.export_my_data()', b).news_reactions;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].reaction, 'fire');
  assert.equal(mine[0].news, 'Новый курс ПТЭ');
  assert.equal(json('select public.export_my_data()', a).news_reactions.length, 0);
});

test('реакции стираются вместе с новостью и с аккаунтом', () => {
  const adm = account({ admin: true });
  const a = account();
  const id1 = post(adm, 'Первая новость', 'Текст');
  const id2 = post(adm, 'Вторая новость', 'Текст');
  react(a, id1, 'heart');
  react(a, id2, 'wow');
  q(`select public.news_delete('${id1}')`, adm);
  assert.equal(Number(q(`select count(*) from public.news_reactions where news_id = '${id1}'`)[0]), 0);
  q('select public.delete_my_account()', a);
  assert.equal(Number(q(`select count(*) from public.news_reactions where user_id = '${a}'`)[0]), 0);
  assert.deepEqual(json(`select public.news_one('${id2}')`, adm).counts, {});
});

test('лента: новые сверху, по 30, «показать ещё» по дате', () => {
  const adm = account({ admin: true });
  q(`insert into public.news (title, body, created_at) select 'Новость ' || i, 'Текст', now() - make_interval(days => 10 + i) from generate_series(1, 40) i`);
  const first = feed('anon');
  assert.equal(first.length, 30);
  for (let i = 1; i < first.length; i++) assert.ok(first[i - 1].at >= first[i].at);
  const more = json(`select public.news_feed(${lit(first.at(-1).at)})`, 'anon');
  assert.ok(more.length > 0 && more.every((x) => x.at < first.at(-1).at));
  assert.ok(adm);
});

test('фото новости: ставит только администратор, только JPEG до 200 КБ, читать можно без аккаунта, стирается с новостью', () => {
  const adm = account({ admin: true });
  const me = account();
  const id = post(adm, 'Новость с фото', 'Текст');
  // выдуманный «JPEG»: метка начала FF D8 FF и 2000 байт
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1996, 7)]).toString('base64');
  fails(`select public.news_set_photo('${id}', '${jpeg}')`, me, /forbidden/);
  fails(`select public.news_set_photo('${id}', '${jpeg}')`, 'anon', /permission denied/);
  fails(`select public.news_set_photo('${id}', '${Buffer.alloc(2000, 1).toString('base64')}')`, adm, /bad photo/);
  fails(`select public.news_set_photo('${id}', '${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(210000)]).toString('base64')}')`, adm, /bad photo/);
  fails(`select public.news_set_photo('${id}', 'не base64 <svg>')`, adm, /bad photo/);
  fails(`select public.news_set_photo(gen_random_uuid(), '${jpeg}')`, adm, /not found/);
  assert.equal(json(`select public.news_one('${id}')`, 'anon').photo, null);
  q(`select public.news_set_photo('${id}', '${jpeg}')`, adm);
  const one = json(`select public.news_one('${id}')`, 'anon');
  assert.ok(Number.isInteger(one.photo) && one.photo > 0, 'в новости — номер версии фото');
  assert.equal(one.edited, false, 'фото сразу после публикации — не «изменено»');
  assert.equal(q(`select public.news_photo('${id}')`, 'anon')[0].replace(/\s/g, ''), jpeg);
  fails('select count(*) from public.news_photos', me, /permission denied/);
  q(`select public.news_set_photo('${id}', null)`, adm);
  assert.equal(json(`select public.news_one('${id}')`, me).photo, null);
  q(`select public.news_set_photo('${id}', '${jpeg}')`, adm);
  q(`select public.news_delete('${id}')`, adm);
  assert.equal(Number(q(`select count(*) from public.news_photos where news_id = '${id}'`)[0]), 0);
});

test('поиск: по заголовку и тексту, без учёта регистра и «ё», % и _ — буквально, от 2 знаков, без аккаунта', () => {
  const adm = account({ admin: true });
  post(adm, 'Ёлка в депо Сосновка', 'Праздник для детей работников');
  post(adm, 'Индексация 100% ставок', 'Текст про индексацию');
  const s = (x) => json(`select public.news_search(${lit(x)})`, 'anon').map((n) => n.title);
  assert.ok(s('ЕЛКА').includes('Ёлка в депо Сосновка'));
  assert.ok(s('детей').includes('Ёлка в депо Сосновка'), 'и по тексту');
  assert.deepEqual(s('100%'), ['Индексация 100% ставок']);
  assert.deepEqual(s('%'), [], 'один знак — ничего');
  assert.deepEqual(s('_%'), [], '«_» и «%» — буквально');
  assert.deepEqual(s('нет такого'), []);
});
