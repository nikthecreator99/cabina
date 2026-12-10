-- CABINA, сервер, шаг 19: «CABINA Плюс» — оплата через ЮKassa и срок подписки на сервере (готовилось 07.12.2026).
--
-- Сервер сам знает, до какого числа у человека Плюс: в приложении это «включить» нельзя (условие проверок 28.11 и 02.12).
-- Деньги принимает ЮKassa (ООО НКО «ЮМани»), карты CABINA не видит и не хранит. Платёж создаёт сервис оплаты
-- (server/pay, контейнер «pay»), он же принимает уведомления ЮKassa и, перепроверив платёж у ЮKassa, отмечает оплату здесь.
--
-- Что добавляется на сервер:
--   private.plus_terms  — сроки и цены (30 / 90 / 180 / 365 дней — 149 / 399 / 699 / 1 190 ₽, как в оферте);
--   private.plus_orders — заказы: чей, срок, сумма, состояние, номер платежа ЮKassa, редакция оферты, даты, ссылка на чек;
--   private.plus        — до какого времени у человека Плюс.
-- Почты, имени, данных карты здесь нет. Администратор видит заказы без почты и id покупателя.
-- Удаление аккаунта стирает срок Плюса, а оплаченные заказы остаются без связи с человеком (дата, срок, сумма, номер
-- платежа, ссылка на чек) — это учёт доходов самозанятого; через 3 года стираются. Неоплаченные — через 30 дней.
--
-- Кто что видит: таблицы в схеме private — напрямую их не видит никто (ни anon, ни authenticated).
-- Человек — свои заказы и срок через my_plus. Сервис оплаты — отдельная роль cabina_pay (свой ключ, не service_role):
-- ей можно только вызывать pay_* ниже, к другим данным доступа нет.
--
-- Премиум-персонажи: save_card теперь снимает премиум-детали с карточки для коллег, если у человека нет Плюса
-- (администратору можно — как и раньше в приложении).
--
-- Согласие не меняется: покупка — исполнение договора (п. 5 ч. 1 ст. 6 152-ФЗ). Политику и оферту обновить в выпуске,
-- который включает оплату, и после изменения уведомления в Роскомнадзор (получатель — ООО НКО «ЮМани»).

insert into private.config (key, value) values
  ('plus_orders_per_day', '10'),   -- новых заказов в день от одного человека
  ('plus_offer', '2026-12-10'),    -- редакция оферты, на которой оформляется заказ (data/oferta.html)
  ('plus_open', 'off')             -- 'on' — платить могут все; до этого — только администратор (и в настоящем магазине)
on conflict (key) do nothing;

-- ---------------------------------------------------------------- роль сервиса оплаты

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cabina_pay') then
    create role cabina_pay nologin;
  end if;
  -- PostgREST (authenticator) переключается в эту роль по её ключу; в тестовой базе authenticator нет
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    grant cabina_pay to authenticator;
  end if;
end $$;
grant usage on schema public to cabina_pay;

-- ---------------------------------------------------------------- таблицы

create table private.plus_terms (
  days integer primary key check (days > 0),
  amount integer not null check (amount > 0),          -- рубли, целые
  title text not null                                   -- так называется в ЮKassa и в чеке
);
insert into private.plus_terms (days, amount, title) values
  (30, 149, 'CABINA Плюс на 1 месяц'),
  (90, 399, 'CABINA Плюс на 3 месяца'),
  (180, 699, 'CABINA Плюс на 6 месяцев'),
  (365, 1190, 'CABINA Плюс на 1 год');

create table private.plus_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  days integer not null,
  amount integer not null,
  status text not null default 'new' check (status in ('new', 'pending', 'paid', 'canceled', 'refunded')),
  test boolean not null default false,                  -- тестовый магазин ЮKassa: деньги не настоящие
  payment text unique check (payment is null or payment ~ '^[0-9a-f-]{20,40}$'),
  offer text not null,
  created_at timestamptz not null default now(),
  created_on date not null default private.today(),
  paid_at timestamptz,
  until_after timestamptz,                              -- до какого времени стал Плюс после этой оплаты
  refunded_at timestamptz,
  receipt text,                                         -- ссылка на чек из «Мой налог»
  receipt_at timestamptz
);
create index plus_orders_user on private.plus_orders (user_id);

create table private.plus (
  user_id uuid primary key references auth.users (id) on delete cascade,
  until timestamptz not null
);

alter table private.plus_terms enable row level security;
alter table private.plus_orders enable row level security;
alter table private.plus enable row level security;
-- правил нет: напрямую — запрещено всем, только через функции ниже
revoke all on private.plus_terms, private.plus_orders, private.plus from public, anon, authenticated, cabina_pay;

-- ---------------------------------------------------------------- общее

create function private.has_plus(u uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.plus p where p.user_id = u and p.until > now())
$$;

create function private.plus_order_json(o private.plus_orders) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'no', upper(left(o.id::text, 8)), 'days', o.days, 'amount', o.amount,
    'status', o.status, 'test', o.test, 'created_at', o.created_at, 'paid_at', o.paid_at, 'until', o.until_after,
    'refunded_at', o.refunded_at, 'receipt', o.receipt)
$$;

-- ---------------------------------------------------------------- человек

-- Новый заказ. p_test — тестовый магазин ЮKassa: только администратор. Настоящий — всем только при plus_open = 'on'. Без вызова сервиса оплаты заказ так и останется
-- «new» (платежа нет) и сотрётся через 30 дней. Согласие не проверяем: покупка — по договору, а не по согласию.
create function public.plus_order_new(p_days integer, p_test boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  t private.plus_terms;
  o private.plus_orders;
begin
  if u is null then raise exception 'cabina: not signed in' using errcode = '42501'; end if;
  if coalesce(p_test, false) and not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  -- Пока оплата не открыта для всех (после изменения уведомления в РКН), настоящий заказ может создать только администратор —
  -- даже если кто-то обратится к сервису оплаты в обход страницы (PAY_LIVE в приложении — только кнопка).
  if not coalesce(p_test, false) and private.conf('plus_open') is distinct from 'on' and not private.is_admin() then
    raise exception 'cabina: forbidden' using errcode = '42501';
  end if;
  select * into t from private.plus_terms where days = p_days;
  if not found then raise exception 'cabina: bad term' using errcode = 'P0001'; end if;
  if (select count(*) from private.plus_orders where user_id = u and created_on = private.today())
     >= private.conf('plus_orders_per_day')::int then
    raise exception 'cabina: limit' using errcode = 'P0001';
  end if;
  insert into private.plus_orders (user_id, days, amount, test, offer)
  values (u, t.days, t.amount, coalesce(p_test, false), private.conf('plus_offer')) returning * into o;
  return jsonb_build_object('id', o.id, 'no', upper(left(o.id::text, 8)), 'days', o.days, 'amount', o.amount, 'title', t.title);
end $$;

-- Свой заказ (сервис оплаты проверяет, что заказ мой, перед тем как спросить ЮKassa о платеже)
create function public.plus_order_mine(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'status', o.status, 'payment', o.payment, 'test', o.test)
  from private.plus_orders o where o.id = p_order and o.user_id = auth.uid() and auth.uid() is not null
$$;

-- Мой Плюс: до какого времени и мои оплаты (неоплаченные — только за последние сутки)
create function public.my_plus() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'until', (select p.until from private.plus p where p.user_id = auth.uid()),
    'active', private.has_plus(auth.uid()),
    'orders', coalesce((select jsonb_agg(private.plus_order_json(o) order by o.created_at desc)
      from private.plus_orders o where o.user_id = auth.uid()
        and (o.status in ('paid', 'refunded') or o.created_at > now() - interval '1 day')), '[]'::jsonb))
  where auth.uid() is not null
$$;

-- ---------------------------------------------------------------- сервис оплаты (роль cabina_pay)

create function public.pay_order(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'status', o.status, 'payment', o.payment, 'amount', o.amount, 'days', o.days,
    'test', o.test, 'title', t.title)
  from private.plus_orders o join private.plus_terms t on t.days = o.days where o.id = p_order
$$;

-- Платёж в ЮKassa создан: запомнить его номер (один раз)
create function public.pay_attach(p_order uuid, p_payment text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.plus_orders set payment = p_payment, status = 'pending'
    where id = p_order and status = 'new' and payment is null;
  if not found then raise exception 'cabina: bad order' using errcode = 'P0001'; end if;
end $$;

-- ЮKassa подтвердила оплату (сервис уже перепроверил платёж запросом к ЮKassa). Повтор уведомления — ничего не меняет.
create function public.pay_paid(p_order uuid, p_payment text, p_amount numeric, p_test boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o private.plus_orders;
  till timestamptz;
begin
  select * into o from private.plus_orders where id = p_order for update;
  if not found then raise exception 'cabina: bad order' using errcode = 'P0001'; end if;
  if o.payment is distinct from p_payment then raise exception 'cabina: payment mismatch' using errcode = 'P0001'; end if;
  if o.amount::numeric <> p_amount or o.test <> coalesce(p_test, false) then
    raise exception 'cabina: amount mismatch' using errcode = 'P0001';
  end if;
  if o.status in ('paid', 'refunded') then return jsonb_build_object('already', true, 'until', o.until_after); end if;
  if o.status = 'canceled' then raise exception 'cabina: bad order' using errcode = 'P0001'; end if;
  if o.user_id is null then
    -- аккаунт удалён, пока шла оплата: деньги вернуть вручную (видно администратору)
    update private.plus_orders set status = 'paid', paid_at = now() where id = p_order;
    return jsonb_build_object('orphan', true);
  end if;
  insert into private.plus as p (user_id, until) values (o.user_id, now() + make_interval(days => o.days))
  on conflict (user_id) do update set until = greatest(p.until, now()) + make_interval(days => o.days)
  returning until into till;
  update private.plus_orders set status = 'paid', paid_at = now(), until_after = till where id = p_order;
  return jsonb_build_object('until', till);
end $$;

-- Платёж отменён (человек не оплатил, банк отказал, истёк срок)
create function public.pay_canceled(p_order uuid, p_payment text) returns void
language sql security definer set search_path = '' as $$
  update private.plus_orders set status = 'canceled'
    where id = p_order and payment = p_payment and status in ('new', 'pending')
$$;

-- Возврат прошёл (делает Никита в кабинете ЮKassa). По оферте доступ к Плюсу прекращается.
create function public.pay_refunded(p_payment text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o private.plus_orders;
begin
  update private.plus_orders set status = 'refunded', refunded_at = now()
    where payment = p_payment and status = 'paid' returning * into o;
  if found and o.user_id is not null then
    update private.plus set until = least(until, now()) where user_id = o.user_id;
  end if;
end $$;

-- ---------------------------------------------------------------- администратор

-- Оплаты: без почты и id покупателя. Суммы за месяц и год — для лимита самозанятого (2,4 млн ₽ в год).
create function public.admin_plus_orders() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(private.plus_order_json(o) || jsonb_build_object('orphan', o.user_id is null)
        order by o.paid_at desc)
      from (select * from private.plus_orders where status in ('paid', 'refunded') order by paid_at desc limit 300) o), '[]'::jsonb),
    'month', (select coalesce(sum(amount), 0) from private.plus_orders
      where status = 'paid' and not test and paid_at >= date_trunc('month', now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow'),
    'year', (select coalesce(sum(amount), 0) from private.plus_orders
      where status = 'paid' and not test and paid_at >= date_trunc('year', now() at time zone 'Europe/Moscow') at time zone 'Europe/Moscow'),
    'no_receipt', (select count(*) from private.plus_orders where status = 'paid' and not test and receipt is null));
end $$;

-- Ссылка на чек из «Мой налог» (lknpd.nalog.ru): человек увидит её у своей оплаты. Пусто — убрать.
create function public.admin_plus_receipt(p_order uuid, p_url text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  if not private.is_admin() then raise exception 'cabina: forbidden' using errcode = '42501'; end if;
  if url is not null and url !~ '^https://lknpd\.nalog\.ru/api/v1/receipt/[0-9]{10,12}/[A-Za-z0-9]{4,40}/print$' then
    raise exception 'cabina: bad receipt' using errcode = 'P0001';
  end if;
  update private.plus_orders set receipt = url, receipt_at = case when url is null then null else now() end
    where id = p_order and status in ('paid', 'refunded');
  if not found then raise exception 'cabina: bad order' using errcode = 'P0001'; end if;
end $$;

-- ---------------------------------------------------------------- премиум-персонаж в карточке — только с Плюсом

alter function public.save_card(text, text, text, jsonb, boolean) set schema private;
alter function private.save_card(text, text, text, jsonb, boolean) rename to save_card_0018;
revoke all on function private.save_card_0018(text, text, text, jsonb, boolean) from public, anon, authenticated;

-- Те же премиум-детали, что PREMIUM в js/avatar.js: персонажи, фуражка, фоны «Океан» и «Депо», мазут
create function private.strip_premium(a jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when a is null or jsonb_typeof(a) <> 'object' then a else
    a - (case when a ->> 'sex' in ('robot', 'horse', 'skeleton') then 'sex' else '-' end)
      - (case when a ->> 'hat' = 'peaked' then 'hat' else '-' end)
      - (case when a ->> 'bg' in ('ocean', 'depot') then 'bg' else '-' end)
      - 'mazut'
  end
$$;

create function public.save_card(p_name text, p_role text, p_depot text, p_avatar jsonb, p_searchable boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (private.has_plus(auth.uid()) or private.is_admin()) then p_avatar := private.strip_premium(p_avatar); end if;
  perform private.save_card_0018(p_name, p_role, p_depot, p_avatar, p_searchable);
end $$;

-- ---------------------------------------------------------------- выгрузка и очистка

alter function public.export_my_data() set schema private;
alter function private.export_my_data() rename to export_my_data_0018;
revoke all on function private.export_my_data_0018() from public, anon, authenticated;

create function public.export_my_data() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.export_my_data_0018() || jsonb_build_object('plus', public.my_plus() - 'orders' || jsonb_build_object('orders',
    (select coalesce(jsonb_agg(private.plus_order_json(o) || jsonb_build_object('offer', o.offer) order by o.created_at), '[]'::jsonb)
     from private.plus_orders o where o.user_id = auth.uid())))
  where auth.uid() is not null
$$;

alter function private.cleanup_logs() rename to cleanup_logs_0018;
create function private.cleanup_logs() returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.cleanup_logs_0018();
  delete from private.plus_orders where status in ('new', 'pending', 'canceled') and created_at < now() - interval '30 days';
  delete from private.plus_orders where user_id is null and coalesce(paid_at, created_at) < now() - interval '3 years';
end $$;

-- ---------------------------------------------------------------- права на функции

revoke all on function private.has_plus(uuid), private.plus_order_json(private.plus_orders), private.strip_premium(jsonb),
  private.cleanup_logs(), private.cleanup_logs_0018() from public, anon, authenticated;
revoke all on function public.plus_order_new(integer, boolean), public.plus_order_mine(uuid), public.my_plus(),
  public.pay_order(uuid), public.pay_attach(uuid, text), public.pay_paid(uuid, text, numeric, boolean),
  public.pay_canceled(uuid, text), public.pay_refunded(text), public.admin_plus_orders(), public.admin_plus_receipt(uuid, text),
  public.save_card(text, text, text, jsonb, boolean), public.export_my_data() from public, anon, authenticated;
grant execute on function public.plus_order_new(integer, boolean), public.plus_order_mine(uuid), public.my_plus(),
  public.admin_plus_orders(), public.admin_plus_receipt(uuid, text),
  public.save_card(text, text, text, jsonb, boolean), public.export_my_data() to authenticated;
grant execute on function public.pay_order(uuid), public.pay_attach(uuid, text), public.pay_paid(uuid, text, numeric, boolean),
  public.pay_canceled(uuid, text), public.pay_refunded(text) to cabina_pay;

notify pgrst, 'reload schema';
