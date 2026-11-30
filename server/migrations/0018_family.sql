-- CABINA, сервер, шаг 18: «Семья» (решения Никиты 29.11.2026).
--
-- Машинист приглашает близкого (жену, маму) — до трёх человек. Близкий открывает ссылку в отдельном приложении
-- «CABINA Семья» и видит ТОЛЬКО статус пригласившего: то же, что коллеги («В пути · А → Б · с утра», «На отдыхе ·
-- дом · до 14:30», «Между поездками», «обновлено в …»). Часов, заработка, поездок, номера поезда у близкого нет.
--
-- Аккаунта у близкого нет (вариант, который советовали Никите): ссылка «прирастает» к его телефону.
-- Телефон при первом открытии придумывает свой случайный ключ, сервер хранит только хеш этого ключа.
-- Пересланная ссылка на другом телефоне уже не откроется: код приглашения погашен. О близком сервер не знает
-- ничего — ни почты, ни имени, ни устройства (имя «Аня» машинист пишет у себя в телефоне).
--
--   public.family        — кого машинист пригласил: когда, принято ли, показывать ли статус и «где я» (видит только он);
--   private.family_keys  — хеш кода приглашения (пока ждёт) или хеш ключа телефона близкого (после принятия).
--
-- Новых сведений о машинисте нет: статус и так собирается по согласию. Новое — кому он показывается.
-- Поэтому новая редакция согласия privacy-8. Включает только сам человек, выключает одним переключателем;
-- выключил всем — статус на сервере больше не хранится (если его не видят и коллеги).
--
-- Применять вместе с выпуском приложения, где CONSENT_VERSION = 'privacy-8', и только после того,
-- как в Роскомнадзор подано уведомление об изменениях (решение Никиты: не выпускать до юриста и уведомления).

insert into private.config (key, value) values
  ('family_max', '3'),            -- близких у одного человека (вместе с неотвеченными приглашениями)
  ('family_invite_days', '14'),   -- сколько ждёт приглашение
  ('family_watch_max', '5')       -- за сколькими людьми может следить один телефон близкого
on conflict (key) do nothing;
update private.config set value = 'privacy-8' where key = 'consent_version';

-- ---------------------------------------------------------------- таблицы

create table public.family (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,   -- кто показывает свой статус
  created_at timestamptz not null default now(),
  expires_at timestamptz,                                             -- приглашение ждёт до; после принятия — пусто
  joined_at timestamptz,                                              -- когда близкий открыл ссылку
  show_status boolean not null default true,                          -- показывать статус этому близкому
  show_place boolean not null default false,                          -- и станции / дом отдыха (только вместе со статусом)
  check ((joined_at is null) = (expires_at is not null)),
  check (show_status or not show_place)
);
create index family_owner on public.family (owner);

create table private.family_keys (
  family_id uuid primary key references public.family (id) on delete cascade,
  code_hash text unique,          -- пока приглашение ждёт
  device_hash text,               -- после принятия: хеш ключа телефона близкого
  check ((code_hash is null) <> (device_hash is null))
);
create index family_keys_device on private.family_keys (device_hash);

alter table public.family enable row level security;
alter table private.family_keys enable row level security;   -- в private и так ничего не видно; RLS — на всякий случай

create policy "моя семья" on public.family for select to authenticated using (owner = auth.uid());

revoke all on public.family, private.family_keys from anon, authenticated;
grant select on public.family to authenticated;

-- ---------------------------------------------------------------- служебное

-- Показывает ли человек кому-нибудь это: как в шаге 11, плюс близкие из «Семьи» (только статус и «где я»)
create or replace function private.shares(u uuid, what text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (exists (select 1 from public.links l where l.state = 'accepted' and u in (l.from_id, l.to_id))
          and exists (select 1 from public.access a where a.user_id = u and a.item = what))
    or (what in ('status', 'place')
        and exists (select 1 from public.group_members m
                    where m.user_id = u and (case when what = 'place' then m.show_place else m.show_status end)
                      and exists (select 1 from public.group_members x where x.group_id = m.group_id and x.user_id <> u)))
    or (what in ('status', 'place')
        and exists (select 1 from public.family f
                    where f.owner = u and f.joined_at is not null and f.show_status and (what = 'status' or f.show_place)))
$$;

-- Как в шаге 13, плюс: карточка (имя и персонаж) нужна, пока есть близкие в «Семье»
create or replace function private.tidy(u uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.cards c where c.user_id = u and not c.searchable
    and not exists (select 1 from public.links l where l.state <> 'declined' and u in (l.from_id, l.to_id))
    and not exists (select 1 from public.group_members m where m.user_id = u)
    and not exists (select 1 from public.group_invites i where u in (i.user_id, i.invited_by))
    and not exists (select 1 from public.group_requests r where r.user_id = u and r.state = 'pending')
    and not exists (select 1 from public.family f where f.owner = u);
  delete from public.statuses s where s.user_id = u and not private.shares(u, 'status');
  delete from public.status_places p where p.user_id = u and not private.shares(u, 'place');
  delete from public.hours h where h.user_id = u and not private.shares(u, 'hours');
$$;

-- Ключ телефона близкого: только длинная случайная строка (телефон делает 32 случайных байта)
create function private.family_device(p_device text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_device is null or p_device !~ '^[A-Za-z0-9_-]{32,128}$' then raise exception 'cabina: bad device' using errcode = 'P0001'; end if;
  return encode(sha256(convert_to('family:' || p_device, 'UTF8')), 'hex');
end $$;

-- Что видит близкий: имя и персонаж (из карточки) и статус — в том объёме, который выбрал человек
create function private.family_json(f public.family) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', f.id,
    'name', c.name,
    'avatar', c.avatar,
    'shown', f.show_status,
    'status', case when f.show_status and s.user_id is not null then jsonb_build_object(
      'kind', s.kind, 'part', s.part, 'note', s.note, 'until_at', s.until_at, 'after_kind', s.after_kind, 'updated_at', s.updated_at,
      'place', case when f.show_place then p.place end, 'dest', case when f.show_place then p.dest end) end)
  from (select 1) one
  left join public.cards c on c.user_id = f.owner
  left join public.statuses s on s.user_id = f.owner and s.expires_at > now()
  left join public.status_places p on p.user_id = f.owner
$$;

-- ---------------------------------------------------------------- для машиниста (вошёл в аккаунт)

-- Пригласить близкого: код показывается один раз, на сервере — только хеш. Нужны согласие и имя (по нему близкий узнает).
create function public.family_invite() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.me();
  code text := upper(substr(replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''), 1, 20));
  fid uuid;
begin
  perform private.need_card(u);
  delete from public.family where owner = u and joined_at is null and expires_at <= now();
  if (select count(*) from public.family where owner = u) >= private.conf('family_max')::int then
    raise exception 'cabina: family full' using errcode = 'P0001';
  end if;
  insert into public.family (owner, expires_at)
    values (u, now() + make_interval(days => private.conf('family_invite_days')::int)) returning id into fid;
  insert into private.family_keys (family_id, code_hash) values (fid, private.hash_code(code));
  return jsonb_build_object('id', fid, 'code', code);
end $$;

-- Что видит этот близкий. Включить — только с согласием; выключить можно всегда.
create function public.family_set(p_id uuid, p_status boolean, p_place boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
begin
  if u is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  if coalesce(p_status, false) then perform private.me(); end if;
  update public.family set show_status = coalesce(p_status, false), show_place = coalesce(p_status, false) and coalesce(p_place, false)
    where id = p_id and owner = u;
  if not found then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  perform private.tidy(u);
end $$;

-- Большой переключатель «Показывать статус семье»: всем сразу
create function public.family_all(p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
begin
  if u is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  if coalesce(p_on, false) then perform private.me(); end if;
  update public.family set show_status = coalesce(p_on, false), show_place = show_place and coalesce(p_on, false) where owner = u;
  perform private.tidy(u);
end $$;

-- Убрать близкого или отменить приглашение: стирается сразу, вместе с ключом его телефона
create function public.family_remove(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
begin
  if u is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  delete from public.family where id = p_id and owner = u;
  perform private.tidy(u);
end $$;

-- ---------------------------------------------------------------- для телефона близкого (без аккаунта)

-- Кто приглашает: имя и персонаж — чтобы перед «Принять» было видно, от кого ссылка. Код живой — иначе пусто.
create function public.family_peek(p_code text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', c.name, 'avatar', c.avatar)
  from private.family_keys k
  join public.family f on f.id = k.family_id and f.joined_at is null and f.expires_at > now()
  left join public.cards c on c.user_id = f.owner
  where p_code is not null and length(p_code) between 6 and 64 and k.code_hash = private.hash_code(p_code)
$$;

-- Принять приглашение: код гасится, ссылка «прирастает» к этому телефону. Повторно и на другом телефоне — уже нельзя.
create function public.family_claim(p_code text, p_device text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  dev text := private.family_device(p_device);
  fid uuid;
  f public.family;
begin
  if p_code is null or length(p_code) not between 6 and 64 then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  select k.family_id into fid from private.family_keys k
    join public.family x on x.id = k.family_id and x.joined_at is null and x.expires_at > now()
    where k.code_hash = private.hash_code(p_code);
  if fid is null then raise exception 'cabina: not found' using errcode = 'P0001'; end if;
  if (select count(*) from private.family_keys where device_hash = dev) >= private.conf('family_watch_max')::int then
    raise exception 'cabina: limit' using errcode = 'P0001';
  end if;
  -- этот телефон уже видит этого человека — второе место не занимаем (приглашение остаётся: его можно отменить)
  if exists (select 1 from private.family_keys k join public.family x on x.id = k.family_id
             where k.device_hash = dev and x.owner = (select owner from public.family where id = fid)) then
    raise exception 'cabina: already' using errcode = 'P0001';
  end if;
  update private.family_keys set code_hash = null, device_hash = dev where family_id = fid;
  update public.family set joined_at = now(), expires_at = null where id = fid returning * into f;
  perform private.tidy(f.owner);
  return private.family_json(f);
end $$;

-- Что показать на экране близкого: все, кто пригласил этот телефон
create function public.family_view(p_device text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.family_json(f) order by f.joined_at), '[]'::jsonb)
  from private.family_keys k join public.family f on f.id = k.family_id
  where k.device_hash = private.family_device(p_device)
$$;

-- Близкий сам выходит из «Семьи» этого человека: стирается сразу
create function public.family_leave(p_device text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o uuid;
begin
  delete from public.family f using private.family_keys k
    where k.family_id = f.id and f.id = p_id and k.device_hash = private.family_device(p_device)
    returning f.owner into o;
  if o is not null then perform private.tidy(o); end if;
end $$;

-- ---------------------------------------------------------------- что сервер знает о человеке и очистка

alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_0017;
revoke all on function private.export_my_data_0017() from public, anon, authenticated;

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_my_data_0017() || jsonb_build_object('family',
    (select coalesce(jsonb_agg(jsonb_build_object('invited_at', f.created_at, 'waits_until', f.expires_at, 'joined_at', f.joined_at,
       'show_status', f.show_status, 'show_place', f.show_place) order by f.created_at), '[]'::jsonb)
     from public.family f where f.owner = auth.uid()))
  where auth.uid() is not null
$$;

alter function private.cleanup_logs() rename to cleanup_logs_0017;
create function private.cleanup_logs() returns void
language plpgsql security definer set search_path = '' as $$
declare
  o uuid;
begin
  perform private.cleanup_logs_0017();
  for o in delete from public.family where joined_at is null and expires_at <= now() returning owner loop
    perform private.tidy(o);
  end loop;
end $$;

-- ---------------------------------------------------------------- права на функции

revoke all on function private.family_device(text), private.family_json(public.family), private.cleanup_logs(),
  private.cleanup_logs_0017() from public, anon, authenticated;
revoke all on function public.family_invite(), public.family_set(uuid, boolean, boolean), public.family_all(boolean),
  public.family_remove(uuid), public.family_peek(text), public.family_claim(text, text), public.family_view(text),
  public.family_leave(text, uuid), public.export_my_data() from public, anon, authenticated;
grant execute on function public.family_invite(), public.family_set(uuid, boolean, boolean), public.family_all(boolean),
  public.family_remove(uuid), public.export_my_data() to authenticated;
-- телефон близкого — без аккаунта (роль anon); доступ — только по коду или ключу телефона
grant execute on function public.family_peek(text), public.family_claim(text, text), public.family_view(text),
  public.family_leave(text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
