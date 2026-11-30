-- D-99 (docs/phases/MARKET-SCENARIOS.md). Additive. Nothing here enables the feature (MENTOR_MARKET_ENABLED stays off),
-- adds an account or an admin, or changes the OpenAI/Brave ledger, ceiling, beta quotas or the old admin SQL.

-- 1. Shared cache of PUBLIC market data: candles keyed provider:symbol:timeframe, quotes provider:symbol:Q (own expiry each).
-- No owner, no conversation.
create table if not exists public.mentor_market_cache (
  key text primary key check (key ~ '^(twelvedata|binance):[A-Z/]{6,10}:(M15|H1|H4|D1|Q)$'),
  payload jsonb not null,
  fetched_at timestamptz not null,
  expires_at timestamptz not null
);
alter table public.mentor_market_cache enable row level security;
revoke all on public.mentor_market_cache from public, anon, authenticated, service_role;
grant select, insert, update on public.mentor_market_cache to service_role; -- this public-data table only

-- 2. Provider credits per minute and per UTC day, plus a cool-down after 429/418. Separate from mentor_ai_requests (USD).
create table if not exists public.mentor_market_usage (
  provider text not null check (provider in ('twelvedata', 'binance')),
  win text not null check (win in ('minute', 'day')),
  started_at timestamptz not null,
  used int not null default 0 check (used >= 0),
  primary key (provider, win, started_at)
);
create table if not exists public.mentor_market_blocks (
  provider text primary key check (provider in ('twelvedata', 'binance')),
  blocked_until timestamptz not null
);
alter table public.mentor_market_usage enable row level security;
alter table public.mentor_market_blocks enable row level security;
revoke all on public.mentor_market_usage, public.mentor_market_blocks from public, anon, authenticated, service_role;
-- Like the other ledgers: security-invoker RPCs, service_role holds exactly what they need on these two counter tables.
grant select, insert, update, delete on public.mentor_market_usage to service_role;
grant select, insert, update on public.mentor_market_blocks to service_role;

-- One atomic take of p_credits in both windows, or a refusal (BLOCKED, MINUTE, DAY, INVALID) without counting anything.
create or replace function public.mentor_market_take(p_provider text, p_credits int, p_minute_cap int, p_day_cap int) returns text
language plpgsql security invoker set search_path = '' as $$
declare m0 timestamptz := date_trunc('minute', now()); d0 timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc'; um int; ud int;
begin
  if p_provider is null or p_provider not in ('twelvedata', 'binance') or p_credits is null or p_credits < 1 or p_credits > 100
    or p_minute_cap is null or p_minute_cap < 0 or p_day_cap is null or p_day_cap < 0 then return 'INVALID'; end if;
  perform pg_advisory_xact_lock(hashtext('mentor_market_' || p_provider));
  if exists (select 1 from public.mentor_market_blocks where provider = p_provider and blocked_until > now()) then return 'BLOCKED'; end if;
  select coalesce((select used from public.mentor_market_usage where provider = p_provider and win = 'minute' and started_at = m0), 0) into um;
  select coalesce((select used from public.mentor_market_usage where provider = p_provider and win = 'day' and started_at = d0), 0) into ud;
  if um + p_credits > p_minute_cap then return 'MINUTE'; end if;
  if ud + p_credits > p_day_cap then return 'DAY'; end if;
  insert into public.mentor_market_usage as u values (p_provider, 'minute', m0, p_credits) on conflict (provider, win, started_at) do update set used = u.used + p_credits;
  insert into public.mentor_market_usage as u values (p_provider, 'day', d0, p_credits) on conflict (provider, win, started_at) do update set used = u.used + p_credits;
  delete from public.mentor_market_usage where provider = p_provider and started_at < now() - interval '3 days';
  return 'OK';
end $$;
create or replace function public.mentor_market_block(p_provider text, p_seconds int) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  if p_provider is null or p_provider not in ('twelvedata', 'binance') or p_seconds is null or p_seconds < 1 or p_seconds > 3600 then return 'INVALID'; end if;
  insert into public.mentor_market_blocks as b values (p_provider, now() + make_interval(secs => p_seconds))
    on conflict (provider) do update set blocked_until = greatest(b.blocked_until, excluded.blocked_until);
  return 'OK';
end $$;

-- 3. Minimal beta admin: add a verified account, pause, resume. The admin list is owner SQL only (no app path writes it);
-- mentor_beta_add_account stays closed. The caller is auth.uid() of the user's own verified JWT (no identity parameter):
-- only `authenticated` may execute, the server calls with the admin's session, and service_role cannot act as anyone.
-- The ONLY two security-definer mentor functions (D-99): an invoker version would need INSERT/UPDATE on
-- mentor_beta_accounts and SELECT on auth.users for an app role, the broad write D-97 removed. They run as the owner with
-- search_path '', check the admin table, the verified e-mail and the 7-account cap under the accounts lock, and audit every
-- admin call (refusals too). A non-admin is refused before any write, so it cannot fill the audit table.
create table if not exists public.mentor_beta_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
create table if not exists public.mentor_beta_admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  admin_id uuid not null,
  op text not null,
  target_id uuid,
  outcome text not null
);
alter table public.mentor_beta_admins enable row level security;
alter table public.mentor_beta_admin_audit enable row level security;
revoke all on public.mentor_beta_admins, public.mentor_beta_admin_audit from public, anon, authenticated, service_role;

create or replace function public.mentor_beta_admin_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p_admin uuid := auth.uid();
begin
  if p_admin is null or not exists (select 1 from public.mentor_beta_admins where user_id = p_admin) then return jsonb_build_object('outcome', 'FORBIDDEN'); end if;
  return jsonb_build_object('outcome', 'OK', 'cap', 7,
    'active', (select count(*) from public.mentor_beta_accounts where status = 'active'),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('user_id', b.user_id, 'email', u.email, 'status', b.status, 'added_at', b.added_at,
        'consented', c.user_id is not null) order by b.added_at)
      from public.mentor_beta_accounts b join auth.users u on u.id = b.user_id left join public.mentor_beta_consents c on c.user_id = b.user_id), '[]'::jsonb));
end $$;

create or replace function public.mentor_beta_admin_apply(p_op text, p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare p_admin uuid := auth.uid(); target uuid; result text;
begin
  if p_admin is null or not exists (select 1 from public.mentor_beta_admins where user_id = p_admin) then return 'FORBIDDEN'; end if;
  perform pg_advisory_xact_lock(hashtext('mentor_beta_accounts'));
  if p_op is null or p_op not in ('ADD', 'PAUSE', 'RESUME') or p_email is null or length(p_email) > 254 then
    result := 'INVALID';
  else
    select id into target from auth.users where lower(email) = lower(trim(p_email)) and email_confirmed_at is not null;
    if target is null then result := 'NOT_VERIFIED';
    elsif p_op = 'ADD' then
      if exists (select 1 from public.mentor_beta_accounts where user_id = target) then result := 'EXISTS';
      elsif (select count(*) from public.mentor_beta_accounts where status = 'active') >= 7 then result := 'FULL';
      else insert into public.mentor_beta_accounts (user_id, note) values (target, 'admin:' || p_admin); result := 'OK'; end if;
    elsif p_op = 'PAUSE' then
      update public.mentor_beta_accounts set status = 'paused' where user_id = target and status = 'active';
      result := case when found then 'OK' else 'NOT_ACTIVE' end;
    else
      if not exists (select 1 from public.mentor_beta_accounts where user_id = target and status = 'paused') then result := 'NOT_PAUSED';
      elsif (select count(*) from public.mentor_beta_accounts where status = 'active') >= 7 then result := 'FULL';
      else update public.mentor_beta_accounts set status = 'active' where user_id = target; result := 'OK'; end if;
    end if;
  end if;
  insert into public.mentor_beta_admin_audit (admin_id, op, target_id, outcome)
    values (p_admin, coalesce(left(p_op, 16), 'NULL'), target, result);
  return result;
end $$;

revoke execute on function public.mentor_market_take(text, int, int, int), public.mentor_market_block(text, int)
  from public, anon, authenticated;
grant execute on function public.mentor_market_take(text, int, int, int), public.mentor_market_block(text, int) to service_role;
revoke execute on function public.mentor_beta_admin_list(), public.mentor_beta_admin_apply(text, text) from public, anon, service_role;
grant execute on function public.mentor_beta_admin_list(), public.mentor_beta_admin_apply(text, text) to authenticated;
