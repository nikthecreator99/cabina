-- Шаг 22 (2.55.1, 11.12.2026, просьба Никиты: «сделай возможность публиковать без заголовка»): заголовок новости необязателен.
-- Пустой заголовок хранится как '' (не null), поэтому лента, поиск и выгрузка работают как раньше. Текст — по-прежнему от 2 знаков.
-- Новых данных о людях нет, согласие не меняется.

alter table public.news drop constraint news_title_check;
alter table public.news add constraint news_title_check check (char_length(title) <= 120);
alter table public.news alter column title set default '';
alter table public.news_suggestions drop constraint news_suggestions_title_check;
alter table public.news_suggestions add constraint news_suggestions_title_check check (char_length(title) <= 120);
alter table public.news_suggestions alter column title set default '';

create or replace function public.news_post(p_title text, p_body text, p_link text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  t text := coalesce(private.clean(p_title, 120), '');
  b text := private.clean_body(p_body, 2000);
  i uuid;
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  insert into public.news (title, body, link) values (t, b, private.clean_link(p_link)) returning id into i;
  return i;
end $$;

create or replace function public.news_edit(p_id uuid, p_title text, p_body text, p_link text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t text := coalesce(private.clean(p_title, 120), '');
  b text := private.clean_body(p_body, 2000);
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  update public.news set title = t, body = b, link = private.clean_link(p_link), updated_at = now() where id = p_id;
  if not found then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
end $$;

create or replace function public.news_suggest(p_title text, p_body text, p_link text default null, p_photo text default null,
  p_sign boolean default false, p_name text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.me();
  t text := coalesce(private.clean(p_title, 120), '');
  b text := private.clean_body(p_body, 2000);
  nm text := case when coalesce(p_sign, false) then private.clean(p_name, 40) end;
  i uuid;
begin
  if private.can_suggest(u) = 'off' then raise exception 'cabina: suggest off' using errcode = 'P0001'; end if;
  if private.can_suggest(u) = 'plus' then raise exception 'cabina: plus required' using errcode = 'P0001'; end if;
  if b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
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

-- Администратор публикует предложенную: прислал поправленный текст (p_body) — заголовок берётся из его формы, пустой — без заголовка
create or replace function public.admin_news_decide(p_id uuid, p_ok boolean, p_title text default null, p_body text default null,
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
  t := case when p_body is null and p_title is null then s.title else coalesce(private.clean(p_title, 120), '') end;
  b := coalesce(private.clean_body(p_body, 2000), s.body);
  if char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  insert into public.news (title, body, link, suggested)
    values (t, b, case when p_title is null and p_body is null and p_link is null then s.link else private.clean_link(p_link) end, true)
    returning id into i;
  if coalesce(p_photo, true) and s.photo is not null then insert into public.news_photos (news_id, data) values (i, s.photo); end if;
  insert into public.news_authors (news_id, user_id, name) values (i, s.user_id, case when s.sign then s.name end);
  update public.news_suggestions set state = 'published', news_id = i, photo = null, decided_at = now() where id = p_id;
  return i;
end $$;
