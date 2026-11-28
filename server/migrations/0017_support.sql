-- CABINA, сервер, шаг 17 (2.44): «Написать в поддержку» (просьба Никиты 26.11.2026, решение 28.11.2026).
--
-- Человек с аккаунтом, не нашедший ответа в «Помощи и поддержке», пишет вопрос. Администратор видит его в колокольчике
-- («Вопросы в поддержку») и отвечает прямо в CABINA; ответ приходит человеку в колокольчик и в «Мои обращения».
-- Это обращение к разработчику и ответ, а не переписка между пользователями: обращение видят только автор и администратор.
-- Человек может дописать уточнение, пока обращение не закрыто.
--
-- Что добавляется на сервер:
--   public.support_tickets — обращение: чьё, когда, открыто / отвечено / закрыто, когда автор и администратор последний раз
--                            его открывали, версия и тип приложения (чтобы понять, о какой версии речь);
--   public.support_msgs    — сообщения обращения: текст до 1000 знаков, от автора или от администратора, время.
-- Администратор не видит почту и id автора (как у идей): чтобы ответить, они не нужны — ответ приходит в приложение.
-- Почты в обращении нет. Обращение стирается через support_keep_days (90) дней после последнего сообщения;
-- автор может стереть его сам в любой момент; удаление аккаунта стирает всё.
-- Лимиты: 3 новых обращения и 20 сообщений в день от человека, не больше 20 сообщений в одном обращении.
--
-- Кто что видит (RLS): обращение и его сообщения — только автор; администратор — через admin_support (без почты и id).
-- Писать в таблицы напрямую нельзя никому — только через функции ниже.
--
-- Новая редакция согласия privacy-7: в ней появились обращения в поддержку. Кто принимал privacy-6, приложение попросит
-- принять новую. Применять одновременно с выпуском приложения 2.44: регистрация в старом приложении (privacy-6)
-- после применения не пройдёт, а 2.44 без этой миграции работает как раньше («Поддержка на сервере ещё не включена»).
--
-- export_my_data и cleanup_logs не переписываются целиком: прежние версии переезжают в private (…_0016)
-- и вызываются из новых, к ним добавляются обращения.

update private.config set value = 'privacy-7' where key = 'consent_version';
insert into private.config (key, value) values
  ('support_per_day', '3'),     -- новых обращений в день от одного человека
  ('support_msgs_per_day', '20'), -- сообщений в день от одного человека (вместе с новыми обращениями)
  ('support_msgs_max', '20'),   -- сообщений в одном обращении
  ('support_keep_days', '90');  -- через сколько дней после последнего сообщения обращение стирается

-- ---------------------------------------------------------------- таблицы

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  state text not null default 'open' check (state in ('open', 'answered', 'closed')),
  platform text check (platform is null or platform in ('web', 'android', 'ios')),
  app_version text check (app_version is null or app_version ~ '^\d{1,3}\.\d{1,3}\.\d{1,3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  user_seen_at timestamptz not null default now(),
  admin_seen_at timestamptz
);
create index support_tickets_user on public.support_tickets (user_id);
create index support_tickets_updated on public.support_tickets (updated_at);

create table public.support_msgs (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  from_admin boolean not null default false,
  body text not null check (char_length(body) between 2 and 1000),
  created_at timestamptz not null default now()
);
create index support_msgs_ticket on public.support_msgs (ticket_id, created_at);

alter table public.support_tickets enable row level security;
alter table public.support_msgs enable row level security;
create policy "свои обращения" on public.support_tickets for select to authenticated using (user_id = auth.uid());
create policy "сообщения своих обращений" on public.support_msgs for select to authenticated
  using (exists (select 1 from public.support_tickets t where t.id = ticket_id and t.user_id = auth.uid()));
revoke all on public.support_tickets, public.support_msgs from anon, authenticated;
grant select on public.support_tickets, public.support_msgs to authenticated;

-- ---------------------------------------------------------------- служебное

-- Сколько сообщений человек написал сегодня (по Москве) — для лимита; новые обращения считаются тоже
create function private.support_today(u uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.support_msgs m join public.support_tickets t on t.id = m.ticket_id
  where t.user_id = u and not m.from_admin and (m.created_at at time zone 'Europe/Moscow')::date = private.today()
$$;

-- Обращения одного человека — как их видит он сам (без id автора)
create function private.support_json(u uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'state', t.state, 'created_at', t.created_at, 'updated_at', t.updated_at,
      'unseen', exists (select 1 from public.support_msgs m where m.ticket_id = t.id and m.from_admin and m.created_at > t.user_seen_at),
      'msgs', (select coalesce(jsonb_agg(jsonb_build_object('admin', m.from_admin, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]'::jsonb)
               from public.support_msgs m where m.ticket_id = t.id))
    order by t.updated_at desc), '[]'::jsonb)
  from public.support_tickets t where t.user_id = u
$$;

-- ---------------------------------------------------------------- для приложения (rpc)

-- Новое обращение: только текст, без служебных символов; версия и тип приложения — только известного вида
create function public.support_ask(p_body text, p_platform text default null, p_version text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.me();
  b text := private.clean(p_body, 1000);
  i uuid;
begin
  if b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  if (select count(*) from public.support_tickets where user_id = u
      and (created_at at time zone 'Europe/Moscow')::date = private.today()) >= private.conf('support_per_day')::int
     or private.support_today(u) >= private.conf('support_msgs_per_day')::int then
    raise exception 'cabina: limit' using errcode = 'P0001';
  end if;
  insert into public.support_tickets (user_id, platform, app_version)
    values (u, case when p_platform in ('web', 'android', 'ios') then p_platform end,
               case when p_version ~ '^\d{1,3}\.\d{1,3}\.\d{1,3}$' then p_version end)
    returning id into i;
  insert into public.support_msgs (ticket_id, body) values (i, b);
  return i;
end $$;

-- Дописать уточнение к своему незакрытому обращению
create function public.support_reply(p_ticket uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.me();
  b text := private.clean(p_body, 1000);
begin
  if b is null or char_length(b) < 2 then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.support_tickets where id = p_ticket and user_id = u) then
    raise exception 'cabina: not found' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.support_tickets where id = p_ticket and state = 'closed') then
    raise exception 'cabina: closed' using errcode = 'P0001';
  end if;
  if private.support_today(u) >= private.conf('support_msgs_per_day')::int
     or (select count(*) from public.support_msgs where ticket_id = p_ticket) >= private.conf('support_msgs_max')::int then
    raise exception 'cabina: limit' using errcode = 'P0001';
  end if;
  insert into public.support_msgs (ticket_id, body) values (p_ticket, b);
  update public.support_tickets set state = 'open', updated_at = now(), user_seen_at = now() where id = p_ticket;
end $$;

-- Мои обращения с сообщениями. Согласие не проверяем: свои данные человек видит всегда.
create function public.my_support() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  return private.support_json(auth.uid());
end $$;

-- Автор открыл ответы: все его обращения прочитаны
create function public.support_seen() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  update public.support_tickets set user_seen_at = now() where user_id = auth.uid();
end $$;

-- Стереть своё обращение (в любой момент) — вместе с ответами
create function public.support_delete(p_ticket uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  delete from public.support_tickets where id = p_ticket and user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------- для администратора

-- Обращения — без почты и id автора; «новое» — последнее сообщение от автора и администратор его ещё не открывал
create function public.admin_support() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'state', t.state, 'platform', t.platform, 'version', t.app_version,
      'created_at', t.created_at, 'updated_at', t.updated_at,
      'unseen', t.state = 'open' and (t.admin_seen_at is null or t.admin_seen_at < t.updated_at),
      'msgs', (select coalesce(jsonb_agg(jsonb_build_object('admin', m.from_admin, 'body', m.body, 'at', m.created_at) order by m.created_at), '[]'::jsonb)
               from public.support_msgs m where m.ticket_id = t.id))
    order by t.state = 'open' desc, t.updated_at desc)
    from (select * from public.support_tickets order by updated_at desc limit 300) t), '[]'::jsonb);
end $$;

-- Ответ администратора (p_body не пусто) и/или закрыть обращение (p_close); ответ снова делает обращение «непрочитанным» для автора
create function public.admin_support_answer(p_ticket uuid, p_body text default null, p_close boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare
  b text := case when p_body is null then null else private.clean(p_body, 1000) end;
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if (b is null or char_length(b) < 2) and not coalesce(p_close, false) then raise exception 'cabina: empty' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.support_tickets where id = p_ticket) then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  if b is not null and char_length(b) >= 2 then
    if (select count(*) from public.support_msgs where ticket_id = p_ticket) >= private.conf('support_msgs_max')::int * 2 then
      raise exception 'cabina: limit' using errcode = 'P0001';
    end if;
    insert into public.support_msgs (ticket_id, from_admin, body) values (p_ticket, true, b);
  end if;
  update public.support_tickets set
      state = case when coalesce(p_close, false) then 'closed' else 'answered' end,
      updated_at = now(), admin_seen_at = now()
    where id = p_ticket;
end $$;

-- Администратор открыл вопросы: все прочитаны
create function public.admin_support_seen() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  update public.support_tickets set admin_seen_at = now() where state = 'open';
end $$;

-- ---------------------------------------------------------------- что сервер знает о человеке и очистка

-- Прежние версии — в private, новые вызывают их и добавляют обращения
alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_0016;
revoke all on function private.export_my_data_0016() from public, anon, authenticated;

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_my_data_0016() || jsonb_build_object('support',
    (select coalesce(jsonb_agg(x - 'id' - 'unseen'), '[]'::jsonb) from jsonb_array_elements(private.support_json(auth.uid())) x))
  where auth.uid() is not null
$$;

alter function private.cleanup_logs() rename to cleanup_logs_0016;
create function private.cleanup_logs() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.cleanup_logs_0016();
  delete from public.support_tickets where updated_at < now() - make_interval(days => private.conf('support_keep_days')::int);
end $$;

-- ---------------------------------------------------------------- права на функции

revoke all on function private.support_today(uuid), private.support_json(uuid), private.cleanup_logs(),
  private.cleanup_logs_0016() from public, anon, authenticated;
revoke all on function public.support_ask(text, text, text), public.support_reply(uuid, text), public.my_support(),
  public.support_seen(), public.support_delete(uuid), public.admin_support(), public.admin_support_answer(uuid, text, boolean),
  public.admin_support_seen(), public.export_my_data() from public, anon;
grant execute on function public.support_ask(text, text, text), public.support_reply(uuid, text), public.my_support(),
  public.support_seen(), public.support_delete(uuid), public.admin_support(), public.admin_support_answer(uuid, text, boolean),
  public.admin_support_seen(), public.export_my_data() to authenticated;

notify pgrst, 'reload schema';
