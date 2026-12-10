// Сервер, шаг 18: «Семья». Главный вопрос: может ли кто-то, кроме телефона, к которому «приросла» ссылка,
// увидеть статус человека? И хранится ли о близком что-нибудь, кроме хеша ключа? Ответы — нет и нет.
// Все имена — выдуманные.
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
const lit = (s) => (s == null ? 'null' : `'${String(s).replace(/'/g, "''")}'`);
const count = (sql, who) => Number(q(sql, who)[0]);
const json = (sql, who) => JSON.parse(q(sql, who)[0]);

let n = 0;
function account({ name = 'Сергей', consent = 'privacy-9' } = {}) {
  const code = `FAM${++n}`.padEnd(10, 'X');
  q(`insert into private.invites (code_hash) values (private.hash_code('${code}'))`);
  const r = db.sql(`insert into auth.users (email, raw_user_meta_data)
    values ('f${n}@example.test', '{"consent":"${consent}","invite":"${code}","platform":"web","version":"2.50.0"}'::jsonb) returning id`, 'auth');
  assert.ok(r.ok, r.err);
  const id = r.rows[0];
  if (name) q(`select public.save_card(${lit(name)}, 'driver', null, '{"sex":"m"}'::jsonb, false)`, id);
  return id;
}
const dev = (k) => `device-${k}-`.padEnd(43, 'a');
const invite = (who) => json('select public.family_invite()', who);
const claim = (code, d, who = 'anon') => json(`select public.family_claim(${lit(code)}, ${lit(d)})`, who);
const view = (d, who = 'anon') => json(`select public.family_view(${lit(d)})`, who);
const status = (who, kind = 'trip', place = 'Коноша', dest = 'Няндома') =>
  q(`select public.set_status(${lit(kind)}, ${lit(place)}, ${lit(dest)}, 'morning', null, null)`, who);
const stored = (who) => count(`select count(*) from public.statuses where user_id = '${who}'`);

test('таблицы «Семьи»: RLS включён, без входа ничего не видно и ничего не записать', () => {
  assert.deepEqual(q("select relrowsecurity from pg_class where oid = 'public.family'::regclass"), ['t']);
  assert.deepEqual(q("select relrowsecurity from pg_class where oid = 'private.family_keys'::regclass"), ['t']);
  fails('select * from public.family', 'anon', /permission denied/);
  fails('select * from private.family_keys', 'anon', /permission denied/);
  const a = account();
  fails('select * from private.family_keys', a, /permission denied/);
  fails('select public.family_invite()', 'anon', /permission denied/);
  fails(`insert into public.family (owner, expires_at) values ('${a}', now() + interval '1 day')`, a, /permission denied/);
  fails(`update public.family set show_place = true where owner = '${a}'`, a, /permission denied/);
});

test('пригласить можно только с согласием privacy-9 и именем; не больше трёх', () => {
  const old = account();
  q(`update public.consents set document = 'privacy-7' where user_id = '${old}'`);
  fails('select public.family_invite()', old, /consent required/);
  const noname = account({ name: null });
  fails('select public.family_invite()', noname, /name required/);
  const a = account();
  const one = invite(a);
  assert.match(one.code, /^[0-9A-F]{20}$/);
  invite(a); invite(a);
  fails('select public.family_invite()', a, /family full/);
  q(`select public.family_remove('${one.id}')`, a);
  invite(a);
  assert.equal(count(`select count(*) from public.family where owner = '${a}'`), 3);
  // на сервере — только хеш кода
  assert.equal(count(`select count(*) from private.family_keys where code_hash = ${lit(one.code)}`), 0);
});

test('чужой не видит мою «Семью»; я вижу только свою', () => {
  const a = account();
  const b = account({ name: 'Олег' });
  invite(a);
  assert.equal(count('select count(*) from public.family', b), 0);
  assert.equal(count('select count(*) from public.family', a), 1);
});

test('ссылка прирастает к одному телефону: второй раз и на другом телефоне не открывается', () => {
  const a = account({ name: 'Сергей' });
  const { code } = invite(a);
  assert.equal(json(`select public.family_peek(${lit(code)})`, 'anon').name, 'Сергей');
  assert.equal(q(`select public.family_peek('NOPE000000')`, 'anon')[0] ?? '', '', 'неверный код — пусто');
  const me = claim(code, dev('anya'));
  assert.equal(me.name, 'Сергей');
  assert.equal(q(`select public.family_peek(${lit(code)})`, 'anon')[0] ?? '', '', 'принятый код больше ничего не показывает');
  fails(`select public.family_claim(${lit(code)}, ${lit(dev('other'))})`, 'anon', /not found/);
  assert.deepEqual(view(dev('other')), [], 'чужой телефон ничего не видит');
  assert.equal(view(dev('anya')).length, 1);
  // ключ хранится только хешем
  assert.equal(count(`select count(*) from private.family_keys where device_hash = ${lit(dev('anya'))}`), 0);
  fails(`select public.family_view('short')`, 'anon', /bad device/);
});

test('статус: хранится и виден близкому, только пока ему показывают; «где я» — отдельно', () => {
  const a = account();
  status(a);
  assert.equal(stored(a), 0, 'без коллег и семьи статус не хранится');
  const { code, id } = invite(a);
  status(a);
  assert.equal(stored(a), 0, 'приглашение ещё не принято — показывать некому');
  claim(code, dev('wife1'));
  status(a);
  assert.equal(stored(a), 1);
  let st = view(dev('wife1'))[0].status;
  assert.equal(st.kind, 'trip');
  assert.equal(st.part, 'morning');
  assert.equal(st.place, null, 'станции по умолчанию не видны');
  assert.equal(count(`select count(*) from public.status_places where user_id = '${a}'`), 0, 'и не хранятся');
  q(`select public.family_set('${id}', true, true)`, a);
  status(a);
  st = view(dev('wife1'))[0].status;
  assert.equal(st.place, 'Коноша');
  assert.equal(st.dest, 'Няндома');
  // выключил всем — статус стёрт, близкий видит «не показывается»
  q('select public.family_all(false)', a);
  assert.equal(stored(a), 0);
  const v = view(dev('wife1'))[0];
  assert.equal(v.shown, false);
  assert.equal(v.status, null);
  assert.equal(count(`select count(*) from public.family where id = '${id}' and show_place`), 0, 'выключил всё — и «где я» тоже');
  status(a);
  assert.equal(stored(a), 0, 'выключено — новый статус не сохраняется');
  q('select public.family_all(true)', a);
  status(a);
  assert.equal(view(dev('wife1'))[0].status.kind, 'trip');
  assert.equal(view(dev('wife1'))[0].status.place, null);
});

test('близкому не видно ничего лишнего: ни часов, ни почты, ни id', () => {
  const a = account();
  const { code } = invite(a);
  const v = claim(code, dev('wife2'));
  assert.deepEqual(Object.keys(v).sort(), ['avatar', 'id', 'name', 'shown', 'status']);
  status(a, 'rest', 'Коноша', null);
  const st = view(dev('wife2'))[0].status;
  assert.deepEqual(Object.keys(st).sort(), ['after_kind', 'dest', 'kind', 'note', 'part', 'place', 'until_at', 'updated_at']);
  assert.ok(!JSON.stringify(view(dev('wife2'))).includes(a), 'id человека не уходит');
  assert.ok(!JSON.stringify(view(dev('wife2'))).includes('@example.test'));
});

test('убрать близкого и выйти самому — стирается сразу вместе с ключом', () => {
  const a = account();
  const one = invite(a);
  claim(one.code, dev('wife3'));
  status(a);
  q(`select public.family_remove('${one.id}')`, a);
  assert.deepEqual(view(dev('wife3')), []);
  assert.equal(stored(a), 0, 'показывать больше некому — статус стёрт');
  assert.equal(count(`select count(*) from private.family_keys where family_id = '${one.id}'`), 0);
  assert.equal(count(`select count(*) from public.cards where user_id = '${a}'`), 0, 'близких нет — карточка тоже не хранится');
  // чужой не может убрать моего близкого
  q(`select public.save_card('Сергей', 'driver', null, null, false)`, a);
  const two = invite(a);
  const b = account({ name: 'Олег' });
  q(`select public.family_remove('${two.id}')`, b);
  assert.equal(count(`select count(*) from public.family where id = '${two.id}'`), 1);
  fails(`select public.family_set('${two.id}', true, true)`, b, /not found/);
  claim(two.code, dev('wife4'));
  // выйти можно только со своего телефона
  q(`select public.family_leave(${lit(dev('stranger'))}, '${two.id}')`, 'anon');
  assert.equal(view(dev('wife4')).length, 1);
  q(`select public.family_leave(${lit(dev('wife4'))}, '${two.id}')`, 'anon');
  assert.deepEqual(view(dev('wife4')), []);
  assert.equal(count(`select count(*) from public.family where owner = '${a}'`), 0);
});

test('один телефон: того же человека второй раз не добавить, не больше пяти человек', () => {
  const a = account();
  claim(invite(a).code, dev('mom'));
  const again = invite(a);
  fails(`select public.family_claim(${lit(again.code)}, ${lit(dev('mom'))})`, 'anon', /already/);
  assert.equal(count(`select count(*) from public.family where id = '${again.id}' and joined_at is null`), 1, 'приглашение осталось ждать — его можно отменить');
  for (let i = 0; i < 4; i++) claim(invite(account({ name: `Сын ${i}` })).code, dev('mom'));
  fails(`select public.family_claim(${lit(invite(account()).code)}, ${lit(dev('mom'))})`, 'anon', /limit/);
});

test('приглашение без ответа стирается через 14 дней; выход из «Коллег» «Семью» не трогает', () => {
  const a = account();
  const old = invite(a);
  q(`update public.family set expires_at = now() - interval '1 minute' where id = '${old.id}'`);
  fails(`select public.family_claim(${lit(old.code)}, ${lit(dev('late'))})`, 'anon', /not found/);
  q('select private.cleanup_logs()');
  assert.equal(count(`select count(*) from public.family where id = '${old.id}'`), 0);
  const b = account();
  claim(invite(b).code, dev('stay'));
  q('select public.leave_colleagues()', b);
  assert.equal(view(dev('stay')).length, 1);
});

test('«Мои данные» показывают «Семью» без кодов и ключей; удаление аккаунта стирает всё', () => {
  const a = account();
  const one = invite(a);
  claim(one.code, dev('del'));
  const data = json('select public.export_my_data()', a);
  assert.equal(data.family.length, 1);
  assert.deepEqual(Object.keys(data.family[0]).sort(), ['invited_at', 'joined_at', 'show_place', 'show_status', 'waits_until']);
  assert.ok(Array.isArray(data.support), 'прежние разделы на месте');
  q('select public.delete_my_account()', a);
  assert.equal(count(`select count(*) from public.family where id = '${one.id}'`), 0);
  assert.equal(count(`select count(*) from private.family_keys where family_id = '${one.id}'`), 0);
  assert.deepEqual(view(dev('del')), []);
});
