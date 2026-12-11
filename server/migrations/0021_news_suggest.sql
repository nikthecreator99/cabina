-- CABINA, сервер, шаг 21 (2.56): «Предложить новость» (решения Никиты 11.12.2026).
--
-- Подписчик «CABINA Плюс» предлагает новость: заголовок, текст, ссылку на открытый источник и одно фото. Предложение видят
-- только автор и администратор. Публикуется оно только после одобрения администратора (тот может поправить текст) — от имени
-- «CABINA» со строкой «Предложил пользователь». Имя автора показывается, только если он сам отметил «Подписать моим именем»
-- (152-ФЗ, ст. 10.1: распространение — только по действию самого человека); подпись он пишет сам. Нажать на имя и открыть
-- карточку автора можно, только если его самого можно найти («Меня можно найти») и только тем, кто вошёл в аккаунт.
-- Комментариев, ответов и переписки по-прежнему нет: администратор только одобряет или отклоняет.
--
--   public.news_suggestions — предложение: автор, тексты, фото (JPEG до 200 КБ), подписывать ли и подпись, состояние
--                             new / rejected / published, номер опубликованной новости, даты.
--   public.news            + suggested: новость предложена пользователем (строка «Предложил пользователь» остаётся,
--                             даже если автор удалил аккаунт).
--   public.news_authors    — автор опубликованной новости и подпись (только если подписал). Стирается с аккаунтом и с новостью.
--
-- Настройка private.config news_suggest: 'off' — никто; 'admin' — только администратор (так с 11.12.2026: Никита проверяет,
-- как это работает, данных других людей нет); 'on' — подписчики Плюса. 'on' — только после того, как в Роскомнадзор подано
-- уведомление об изменениях с целью «приём предложений новостей от пользователей, их проверка и публикация» (на 11.12.2026
-- не подано), вместе с новой редакцией согласия (privacy-10, отдельной миграцией) и открытием оплаты для всех.
--
-- Сроки: отклонённое — 30 дней (потом стирается само), опубликованное — пока есть новость или аккаунт; удалил аккаунт —
-- стирается всё, в том числе подпись у опубликованной новости. Лимиты: 3 предложения в сутки, не больше 5 на проверке.

insert into private.config (key, value) values ('news_suggest', 'admin') on conflict (key) do nothing;

-- ---------------------------------------------------------------- таблицы

alter table public.news add column suggested boolean not null default false;

create table public.news_suggestions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  body text not null check (char_length(body) between 2 and 2000),
  link text check (link is null or (char_length(link) <= 300 and link ~ '^https://[^\s<>"''`\\]+$')),
  photo bytea check (photo is null or octet_length(photo) between 1000 and 200000),
  sign boolean not null default false,
  name text check (name is null or char_length(name) between 2 and 40),
  state text not null default 'new' check (state in ('new', 'rejected', 'published')),
  news_id uuid references public.news (id) on delete cascade,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  seen_at timestamptz,
  check (sign = (name is not null))
);
create index news_suggestions_user on public.news_suggestions (user_id, created_at desc);
create index news_suggestions_new on public.news_suggestions (created_at) where state = 'new';

create table public.news_authors (
  news_id uuid primary key references public.news (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text check (name is null or char_length(name) between 2 and 40)
);
create index news_authors_user on public.news_authors (user_id);

alter table public.news_suggestions enable row level security;
alter table public.news_authors enable row level security;
revoke all on public.news_suggestions, public.news_authors from public, anon, authenticated;

-- ---------------------------------------------------------------- служебное

-- Фото из base64 (как в news_set_photo): только JPEG от 1 до 200 КБ, иначе ошибка
create function private.news_jpeg(p text) returns bytea
language plpgsql immutable set search_path = '' as $$
declare d bytea;
begin
  if p is null then return null; end if;
  if char_length(p) > 270000 or p !~ '^[A-Za-z0-9+/\s]+=*$' then raise exception 'cabina: bad photo' using errcode = 'P0001'; end if;
  d := decode(p, 'base64');
  if octet_length(d) not between 1000 and 200000 or substring(d from 1 for 3) <> '\xffd8ff'::bytea then
    raise exception 'cabina: bad photo' using errcode = 'P0001';
  end if;
  return d;
end $$;

-- Новость так, как её видит человек u: + «Предложил …» и карточка автора (только если подписал, его можно найти и u вошёл)
create or replace function private.news_json(n public.news, u uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body, 'link', n.link,
    'at', n.created_at, 'edited', n.updated_at > n.created_at + interval '1 minute',
    'counts', (select coalesce(jsonb_object_agg(r.kind, r.c), '{}'::jsonb)
               from (select kind, count(*)::int c from public.news_reactions where news_id = n.id group by kind) r),
    'mine', (select kind from public.news_reactions where news_id = n.id and user_id = u),
    'photo', (select floor(extract(epoch from p.updated_at) * 1000)::bigint from public.news_photos p where p.news_id = n.id))
  || case when not n.suggested then '{}'::jsonb else jsonb_build_object('by', jsonb_build_object(
    'name', (select a.name from public.news_authors a where a.news_id = n.id),
    'card', (select jsonb_build_object('id', c.user_id, 'name', c.name, 'role', c.role, 'depot', c.depot, 'avatar', c.avatar)
             from public.news_authors a join public.cards c on c.user_id = a.user_id
             where a.news_id = n.id and a.name is not null and c.searchable and u is not null and c.user_id <> u))) end
$$;

create function private.suggestion_json(s public.news_suggestions) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'title', s.title, 'body', s.body, 'link', s.link, 'photo', s.photo is not null,
    'sign', s.sign, 'name', s.name, 'state', s.state, 'news', s.news_id, 'at', s.created_at, 'decided', s.decided_at)
$$;

-- ---------------------------------------------------------------- для автора (подписчик Плюса)

-- Можно ли мне предлагать: 'on' — да; 'plus' — нужен Плюс; 'off' — пока выключено (или старый сервер)
create function private.can_suggest(u uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when private.is_admin() and private.conf('news_suggest') in ('admin', 'on') then 'on'
              when private.conf('news_suggest') is distinct from 'on' then 'off'
              when private.has_plus(u) then 'on' else 'plus' end
$$;
create function public.news_suggest_state() returns text
language sql stable security definer set search_path = '' as $$
  select private.can_suggest(auth.uid()) where auth.uid() is not null
$$;

create function public.news_suggest(p_title text, p_body text, p_link text default null, p_photo text default null,
  p_sign boolean default false, p_name text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.me();
  t text := private.clean(p_title, 120);
  b text := private.clean_body(p_body, 2000);
  nm text := case when coalesce(p_sign, false) then private.clean(p_name, 40) end;
  i uuid;
begin
  if private.can_suggest(u) = 'off' then raise exception 'cabina: suggest off' using errcode = 'P0001'; end if;
  if private.can_suggest(u) = 'plus' then raise exception 'cabina: plus required' using errcode = 'P0001'; end if;
  if t is null or char_length(t) < 3 or b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  if coalesce(p_sign, false) and (nm is null or char_length(nm) < 2) then raise exception 'cabina: name' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('news_suggest:' || u::text));
  if (select count(*) from public.news_suggestions where user_id = u and created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.news_suggestions where user_id = u and state = 'new') >= 5 then
    raise exception 'cabina: limit' using errcode = 'P0001';
  end if;
  insert into public.news_suggestions (user_id, title, body, link, photo, sign, name)
    values (u, t, b, private.clean_link(p_link), private.news_jpeg(p_photo), nm is not null, nm) returning id into i;
  return i;
end $$;

-- Мои предложения (без фото — только отметка, есть ли); unseen — сколько решений я ещё не видел
create function public.my_news_suggestions() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('list', coalesce(jsonb_agg(private.suggestion_json(s) order by s.created_at desc), '[]'::jsonb),
    'unseen', count(*) filter (where s.state <> 'new' and s.seen_at is null))
  from public.news_suggestions s where s.user_id = auth.uid()
$$;

create function public.news_suggestions_seen() returns void
language sql security definer set search_path = '' as $$
  update public.news_suggestions set seen_at = now() where user_id = auth.uid() and state <> 'new' and seen_at is null
$$;

-- Отозвать (на проверке) или стереть (отклонённое) своё предложение. Опубликованное убирает только администратор.
create function public.news_suggest_delete(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.news_suggestions where id = p_id and user_id = auth.uid() and state <> 'published'
$$;

-- ---------------------------------------------------------------- для администратора

-- Предложения на проверке: без почты и id автора — только подпись, если подписал
create function public.admin_news_suggestions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(private.suggestion_json(s) - 'news' - 'decided' order by s.created_at), '[]'::jsonb)
          from public.news_suggestions s where s.state = 'new');
end $$;

create function public.admin_news_suggestion_photo(p_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  return (select translate(encode(photo, 'base64'), E'\n', '') from public.news_suggestions where id = p_id and state = 'new');
end $$;

-- Одобрить (можно поправить заголовок, текст и ссылку; p_photo = false — без фото) или отклонить. Одобрение — сразу новость.
create function public.admin_news_decide(p_id uuid, p_ok boolean, p_title text default null, p_body text default null,
  p_link text default null, p_photo boolean default true) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  s public.news_suggestions;
  t text;
  b text;
  i uuid;
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  select * into s from public.news_suggestions where id = p_id and state = 'new' for update;
  if s.id is null then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  if not coalesce(p_ok, false) then
    update public.news_suggestions set state = 'rejected', photo = null, decided_at = now() where id = p_id;
    return null;
  end if;
  t := coalesce(private.clean(p_title, 120), s.title);
  b := coalesce(private.clean_body(p_body, 2000), s.body);
  if char_length(t) < 3 or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  insert into public.news (title, body, link, suggested)
    values (t, b, case when p_title is null and p_body is null and p_link is null then s.link else private.clean_link(p_link) end, true)
    returning id into i;
  if coalesce(p_photo, true) and s.photo is not null then insert into public.news_photos (news_id, data) values (i, s.photo); end if;
  insert into public.news_authors (news_id, user_id, name) values (i, s.user_id, case when s.sign then s.name end);
  update public.news_suggestions set state = 'published', news_id = i, photo = null, decided_at = now() where id = p_id;
  return i;
end $$;

-- Сколько предложений ждёт проверки (точка у администратора)
create function public.admin_news_pending() returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then return 0; end if;
  return (select count(*)::int from public.news_suggestions where state = 'new');
end $$;

-- ---------------------------------------------------------------- что сервер знает о человеке, очистка

alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_0020;
revoke all on function private.export_my_data_0020() from public, anon, authenticated;

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_my_data_0020() || jsonb_build_object('news_suggestions',
    (select coalesce(jsonb_agg(private.suggestion_json(s) order by s.created_at), '[]'::jsonb)
     from public.news_suggestions s where s.user_id = auth.uid()))
  where auth.uid() is not null
$$;

alter function private.cleanup_logs() rename to cleanup_logs_0020;
create function private.cleanup_logs() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.cleanup_logs_0020();
  delete from public.news_suggestions where state = 'rejected' and decided_at < now() - interval '30 days';
end $$;

-- ---------------------------------------------------------------- права на функции

revoke all on function private.can_suggest(uuid), private.news_jpeg(text), private.suggestion_json(public.news_suggestions), private.cleanup_logs(),
  private.cleanup_logs_0020() from public, anon, authenticated;
revoke all on function public.news_suggest_state(), public.news_suggest(text, text, text, text, boolean, text),
  public.my_news_suggestions(), public.news_suggestions_seen(), public.news_suggest_delete(uuid),
  public.admin_news_suggestions(), public.admin_news_suggestion_photo(uuid),
  public.admin_news_decide(uuid, boolean, text, text, text, boolean), public.admin_news_pending(), public.export_my_data()
  from public, anon, authenticated;
grant execute on function public.news_suggest_state(), public.news_suggest(text, text, text, text, boolean, text),
  public.my_news_suggestions(), public.news_suggestions_seen(), public.news_suggest_delete(uuid),
  public.admin_news_suggestions(), public.admin_news_suggestion_photo(uuid),
  public.admin_news_decide(uuid, boolean, text, text, text, boolean), public.admin_news_pending(), public.export_my_data()
  to authenticated;

notify pgrst, 'reload schema';
