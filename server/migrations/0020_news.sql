-- CABINA, сервер, шаг 20 (2.55): «Новости CABINA» (просьба Никиты 10.12.2026).
--
-- Лента новостей от имени CABINA: публикует только администратор (пара новостей в день: индексация, изменения
-- в законах о труде, новое в приложении). Люди с аккаунтом ставят реакции (один значок из пяти на новость, можно
-- снять или поменять). Комментариев, ответов и переписки нет: пользователи ничего не пишут друг другу (149-ФЗ).
--
--   public.news           — новость: заголовок (до 120 знаков), текст (до 2000, абзацы сохраняются), ссылка на
--                           открытый источник (только https), даты. Автор не хранится: все новости — от «CABINA».
--   public.news_reactions — чья реакция и какая на какую новость, время. Одна на человека и новость.
--   public.news_photos    — фото к новости (одно, 11.12.2026 — просьба Никиты): JPEG до 200 КБ. Телефон администратора
--                           перерисовывает снимок заново (без EXIF — без места съёмки и модели телефона), сервер проверяет,
--                           что это JPEG. Отдаётся функцией news_photo (без аккаунта), отдельно от ленты — лента остаётся лёгкой.
--
-- Кто что видит. Новости читают все, даже без аккаунта (в них нет персональных данных): функции news_feed и news_one
-- открыты для anon. Реакции — только числами по каждому значку; кто поставил, не видит никто, в том числе
-- администратор. Человек видит свою реакцию (поле mine). В таблицы напрямую не читает и не пишет никто.
--
-- Удаление: реакция стирается, когда человек её снимает, когда удаляется новость и когда удаляется аккаунт
-- (внешние ключи on delete cascade).
--
-- Реакции — новая цель обработки, поэтому новая редакция согласия privacy-9. Читать новости и видеть свою реакцию
-- можно и без неё; поставить реакцию — только с ней. Применять вместе с выпуском приложения 2.55 и только после того,
-- как в Роскомнадзор подано уведомление об изменениях с целью «учёт реакций на публикации CABINA».

update private.config set value = 'privacy-9' where key = 'consent_version';

-- ---------------------------------------------------------------- таблицы

create table public.news (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  body text not null check (char_length(body) between 2 and 2000),
  link text check (link is null or (char_length(link) <= 300 and link ~ '^https://[^\s<>"''`\\]+$')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index news_created on public.news (created_at desc);

create table public.news_reactions (
  news_id uuid not null references public.news (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('like', 'heart', 'fire', 'wow', 'sad')),
  created_at timestamptz not null default now(),
  primary key (news_id, user_id)
);
create index news_reactions_user on public.news_reactions (user_id);

create table public.news_photos (
  news_id uuid primary key references public.news (id) on delete cascade,
  data bytea not null check (octet_length(data) between 1000 and 200000),
  updated_at timestamptz not null default now()
);
alter table public.news_photos enable row level security;

alter table public.news enable row level security;
alter table public.news_reactions enable row level security;
-- правил нет — значит, напрямую нельзя ничего; всё через функции ниже
revoke all on public.news, public.news_reactions, public.news_photos from public, anon, authenticated;

-- ---------------------------------------------------------------- служебное

-- Текст новости: без служебных символов, абзацы (переводы строк) сохраняются, не больше двух пустых строк подряд
create function private.clean_body(s text, max int) returns text
language sql immutable set search_path = '' as $$
  select nullif(btrim(left(btrim(x, E' \n'), max), E' \n'), '')
  from (select regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      replace(coalesce(s, ''), E'\r\n', E'\n'),
      '[\u0001-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\r]+', ' ', 'g'),
      '[ ]{2,}', ' ', 'g'),
      '[ ]*\n[ ]*', E'\n', 'g'),
      E'\n{3,}', E'\n\n', 'g') as x) t
$$;

-- Ссылка на источник: только https, без пробелов и кавычек; иначе — нет ссылки
create function private.clean_link(s text) returns text
language sql immutable set search_path = '' as $$
  select case when btrim(coalesce(s, '')) ~ '^https://[^\s<>"''`\\]+$' and char_length(btrim(s)) <= 300 then btrim(s) end
$$;

-- Новость так, как её видит человек u (u может быть null — без аккаунта): числа реакций и своя реакция
create function private.news_json(n public.news, u uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'link', n.link,
    'at', n.created_at, 'edited', n.updated_at > n.created_at + interval '1 minute',
    'counts', (select coalesce(jsonb_object_agg(r.kind, r.c), '{}'::jsonb)
               from (select kind, count(*)::int c from public.news_reactions where news_id = n.id group by kind) r),
    'mine', (select kind from public.news_reactions where news_id = n.id and user_id = u),
    -- есть фото — номер его версии (меняется при замене фото: телефон не покажет старое из памяти)
    'photo', (select floor(extract(epoch from p.updated_at) * 1000)::bigint from public.news_photos p where p.news_id = n.id))
$$;

-- ---------------------------------------------------------------- для всех (и без аккаунта)

-- Лента: новые сверху, по 30; p_before — дата последней показанной новости (для «Показать ещё»)
create function public.news_feed(p_before timestamptz default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.news_json(n, auth.uid()) order by n.created_at desc), '[]'::jsonb)
  from (select * from public.news where p_before is null or created_at < p_before order by created_at desc limit 30) n
$$;

-- Одна новость (страница пересланной новости)
create function public.news_one(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.news_json(n, auth.uid()) from public.news n where n.id = p_id
$$;

-- Поиск по заголовку и тексту (от 2 знаков): новые сверху, до 30. «ё» и «е» — одно и то же, регистр не важен
-- (lower по правилам ICU — русские буквы при любой локали базы; новостей немного, поэтому без индекса).
create function public.news_search(p_q text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (select replace(lower(private.clean(p_q, 60) collate "und-x-icu"), 'ё', 'е') as s),
       q as (select replace(replace(replace(r.s, '\', '\\'), '%', '\%'), '_', '\_') as s, char_length(r.s) as len from r)
  select coalesce(jsonb_agg(private.news_json(n, auth.uid()) order by n.created_at desc), '[]'::jsonb)
  from (select x.* from public.news x, q
        where q.len >= 2
          and (replace(lower(x.title collate "und-x-icu"), 'ё', 'е') like '%' || q.s || '%'
               or replace(lower(x.body collate "und-x-icu"), 'ё', 'е') like '%' || q.s || '%')
        order by x.created_at desc limit 30) n
$$;

-- Фото новости: JPEG в base64 или null
create function public.news_photo(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select translate(encode(data, 'base64'), E'\n', '') from public.news_photos where news_id = p_id
$$;

-- ---------------------------------------------------------------- реакции (с аккаунтом и согласием)

-- Поставить, поменять (p_kind — значок) или снять (p_kind = null) свою реакцию. Возвращает новость с новыми числами.
create function public.news_react(p_id uuid, p_kind text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.me();
  n public.news;
begin
  select * into n from public.news where id = p_id;
  if n.id is null then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  if p_kind is null then
    delete from public.news_reactions where news_id = p_id and user_id = u;
  elsif p_kind in ('like', 'heart', 'fire', 'wow', 'sad') then
    insert into public.news_reactions (news_id, user_id, kind) values (p_id, u, p_kind)
      on conflict (news_id, user_id) do update set kind = excluded.kind, created_at = now();
  else
    raise exception 'cabina: bad kind' using errcode = 'P0001';
  end if;
  return private.news_json(n, u);
end $$;

-- ---------------------------------------------------------------- для администратора

create function public.news_post(p_title text, p_body text, p_link text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t text := private.clean(p_title, 120);
  b text := private.clean_body(p_body, 2000);
  i uuid;
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if t is null or char_length(t) < 3 or b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  insert into public.news (title, body, link) values (t, b, private.clean_link(p_link)) returning id into i;
  return i;
end $$;

create function public.news_edit(p_id uuid, p_title text, p_body text, p_link text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text := private.clean(p_title, 120);
  b text := private.clean_body(p_body, 2000);
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if t is null or char_length(t) < 3 or b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  update public.news set title = t, body = b, link = private.clean_link(p_link), updated_at = now() where id = p_id;
  if not found then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
end $$;

-- Поставить (p_photo — JPEG в base64) или убрать (null) фото новости
create function public.news_set_photo(p_id uuid, p_photo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d bytea;
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.news where id = p_id) then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  if p_photo is null then
    delete from public.news_photos where news_id = p_id;
  else
    if char_length(p_photo) > 270000 or p_photo !~ '^[A-Za-z0-9+/\s]+=*$' then raise exception 'cabina: bad photo' using errcode = 'P0001'; end if;
    d := decode(p_photo, 'base64');
    if octet_length(d) not between 1000 and 200000 or substring(d from 1 for 3) <> '\xffd8ff'::bytea then
      raise exception 'cabina: bad photo' using errcode = 'P0001';
    end if;
    insert into public.news_photos (news_id, data) values (p_id, d)
      on conflict (news_id) do update set data = excluded.data, updated_at = now();
  end if;
  update public.news set updated_at = now() where id = p_id and created_at < now() - interval '10 minutes';
end $$;

-- Удалить новость — вместе со всеми реакциями на неё
create function public.news_delete(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  delete from public.news where id = p_id;
end $$;

-- ---------------------------------------------------------------- что сервер знает о человеке

alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_0019;
revoke all on function private.export_my_data_0019() from public, anon, authenticated;

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_my_data_0019() || jsonb_build_object('news_reactions',
    (select coalesce(jsonb_agg(jsonb_build_object('news', n.title, 'reaction', r.kind, 'at', r.created_at) order by r.created_at), '[]'::jsonb)
     from public.news_reactions r join public.news n on n.id = r.news_id where r.user_id = auth.uid()))
  where auth.uid() is not null
$$;

-- ---------------------------------------------------------------- права на функции

revoke all on function private.clean_body(text, int), private.clean_link(text), private.news_json(public.news, uuid)
  from public, anon, authenticated;
revoke all on function public.news_feed(timestamptz), public.news_one(uuid), public.news_photo(uuid), public.news_search(text),
  public.news_set_photo(uuid, text), public.news_react(uuid, text),
  public.news_post(text, text, text), public.news_edit(uuid, text, text, text), public.news_delete(uuid),
  public.export_my_data() from public, anon, authenticated;
-- читать новости можно без аккаунта: в них нет персональных данных, своя реакция без входа — всегда null
grant execute on function public.news_feed(timestamptz), public.news_one(uuid), public.news_photo(uuid), public.news_search(text) to anon, authenticated;
grant execute on function public.news_set_photo(uuid, text), public.news_react(uuid, text), public.news_post(text, text, text),
  public.news_edit(uuid, text, text, text), public.news_delete(uuid), public.export_my_data() to authenticated;

notify pgrst, 'reload schema';
