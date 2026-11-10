-- Package A (docs/phases/BETA-A.md, design 383e6b7): an invited beta with per-account quotas, a monthly ceiling over every
-- spending path (OpenAI and Brave), and ledger rows that carry their account. Additive: old rows, old functions and the
-- OWNER-PRODUCTION scope are untouched; nothing here enables spending (no BETA scope row, no ceiling row, no account).

-- Ledger: new rows name their account, provider and action. Old rows keep null (owner_id/action_id) and 'openai'.
-- owner_id has no FK on purpose: the ledger outlives a deleted conversation or account.
alter table public.mentor_ai_requests add column if not exists owner_id uuid;
alter table public.mentor_ai_requests add column if not exists provider text not null default 'openai';
alter table public.mentor_ai_requests add column if not exists action_id uuid;
alter table public.mentor_ai_requests drop constraint if exists mentor_ai_requests_http_check;
alter table public.mentor_ai_requests add constraint mentor_ai_requests_http_check check (http in ('COUNT', 'GENERATE', 'SEARCH'));
create index if not exists mentor_ai_requests_owner_at on public.mentor_ai_requests (owner_id, at);
create index if not exists mentor_ai_requests_at on public.mentor_ai_requests (at);

-- Beta kill switch and optional end. The BETA scope row is created only at activation (owner decision).
alter table public.mentor_ai_scopes add column if not exists beta_ends_at timestamptz;

-- Monthly ceiling over all ledger rows of the month (UTC), every scope and provider. No row = no ceiling (old behaviour);
-- the beta path refuses without a row.
create table if not exists public.mentor_spend_ceiling (
  id boolean primary key default true check (id),
  month_cap_usd numeric not null check (month_cap_usd > 0),
  enabled boolean not null default true
);

-- Invited accounts (owner + supervisor + at most 5 new: 7 active), added by a reviewed admin step.
create table if not exists public.mentor_beta_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused')),
  added_at timestamptz not null default now(),
  note text not null default ''
);
create table if not exists public.mentor_beta_consents (
  user_id uuid primary key references auth.users (id) on delete cascade,
  consented_at timestamptz not null default now()
);

-- One user action per turn and kind (TEXT, IMAGE, SEARCH). No FK to the turn or conversation: deleting a conversation does
-- not give quota back. An action is consumed once a paid reservation (GENERATE or SEARCH) is recorded for it, whether or
-- not the HTTP is proven sent; a free COUNT alone does not consume it.
create table if not exists public.mentor_beta_actions (
  id uuid primary key default gen_random_uuid(),
  turn_id uuid not null,
  user_id uuid not null,
  kind text not null check (kind in ('TEXT', 'IMAGE', 'SEARCH')),
  claimed_at timestamptz not null default now(),
  unique (turn_id, kind)
);
create index if not exists mentor_beta_actions_user on public.mentor_beta_actions (user_id, kind, claimed_at);

alter table public.mentor_spend_ceiling enable row level security;
alter table public.mentor_beta_accounts enable row level security;
alter table public.mentor_beta_consents enable row level security;
alter table public.mentor_beta_actions enable row level security;
revoke all on public.mentor_spend_ceiling, public.mentor_beta_accounts, public.mentor_beta_consents, public.mentor_beta_actions
  from public, anon, authenticated;
grant select on public.mentor_spend_ceiling, public.mentor_beta_accounts, public.mentor_beta_consents, public.mentor_beta_actions to service_role;

-- Spent this month (UTC): measured cost, or the reservation while the cost is unknown (an empty cost is never zero).
create or replace function public.mentor_month_spend() returns numeric
language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0)
    from public.mentor_ai_requests r left join public.mentor_ai_usage u on u.request_id = r.id
   where r.at >= (date_trunc('month', now() at time zone 'utc') at time zone 'utc');
$$;

-- The ceiling holds for every insert path (old functions included), under the same lock as every ledger writer.
-- Imported rows (admin history import) are counted but never refused.
create or replace function public.mentor_ceiling_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare c public.mentor_spend_ceiling;
begin
  if new.imported then return new; end if;
  perform pg_advisory_xact_lock(hashtext('mentor_ai_budget'));
  select * into c from public.mentor_spend_ceiling where id;
  if found and c.enabled and public.mentor_month_spend() + new.reserved_usd > c.month_cap_usd then
    raise exception 'mentor_spend_ceiling' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists mentor_ceiling_guard on public.mentor_ai_requests;
create trigger mentor_ceiling_guard before insert on public.mentor_ai_requests for each row execute function public.mentor_ceiling_guard();

-- Usage of one account this month and today (UTC) and the shared month. `uncertain` = reservations without a usage row:
-- the HTTP may or may not have been sent; they stay counted (cost = reservation, action consumed) and are never released.
create or replace function public.mentor_beta_state(p_user uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with month as (select date_trunc('month', now() at time zone 'utc') at time zone 'utc' m,
                        date_trunc('day', now() at time zone 'utc') at time zone 'utc' d),
  consumed as (
    select a.kind, a.claimed_at from public.mentor_beta_actions a
     where a.user_id = p_user and a.claimed_at >= (select m from month)
       and exists (select 1 from public.mentor_ai_requests r where r.action_id = a.id and r.http in ('GENERATE', 'SEARCH')))
  select jsonb_build_object(
    'member', exists (select 1 from public.mentor_beta_accounts b where b.user_id = p_user and b.status = 'active'),
    'consented_at', (select c.consented_at from public.mentor_beta_consents c where c.user_id = p_user),
    'enabled', coalesce((select s.enabled and (s.beta_ends_at is null or s.beta_ends_at > now()) from public.mentor_ai_scopes s where s.prefix = 'BETA'), false),
    'ends_at', (select s.beta_ends_at from public.mentor_ai_scopes s where s.prefix = 'BETA'),
    'ceiling_usd', (select c.month_cap_usd from public.mentor_spend_ceiling c where c.id and c.enabled),
    'month_spend', public.mentor_month_spend(),
    'account_month_usd', (select coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0) from public.mentor_ai_requests r
       left join public.mentor_ai_usage u on u.request_id = r.id where r.owner_id = p_user and r.at >= (select m from month)),
    'actions', jsonb_build_object(
      'TEXT', jsonb_build_object('day', (select count(*) from consumed where kind = 'TEXT' and claimed_at >= (select d from month)), 'month', (select count(*) from consumed where kind = 'TEXT')),
      'IMAGE', jsonb_build_object('day', (select count(*) from consumed where kind = 'IMAGE' and claimed_at >= (select d from month)), 'month', (select count(*) from consumed where kind = 'IMAGE')),
      'SEARCH', jsonb_build_object('day', (select count(*) from consumed where kind = 'SEARCH' and claimed_at >= (select d from month)), 'month', (select count(*) from consumed where kind = 'SEARCH'))),
    'uncertain', (select count(*) from public.mentor_ai_requests r where r.owner_id = p_user
       and not exists (select 1 from public.mentor_ai_usage u where u.request_id = r.id)));
$$;

-- One reservation of the beta path, after checking the worker, the action and every limit, in one transaction.
-- p_limits (from the server's BETA approval): {"TEXT":{"day":n,"month":n},"IMAGE":{...},"SEARCH":{...},"account_month_usd":x,
-- "month_usd":x}. The first paid-or-free reservation of a kind claims its action (quota checked then); later reservations of
-- the same action check only cost. Pending actions of live turns count against quota so parallel requests cannot both pass.
create or replace function public.mentor_beta_reserve(p_owner uuid, p_turn uuid, p_attempt_token uuid, p_kind text,
  p_id uuid, p_http text, p_provider text, p_unit text, p_model text, p_reserved numeric, p_need_usd numeric,
  p_limits jsonb, p_detail jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  t public.mentor_turns;
  act public.mentor_beta_actions;
  st jsonb;
  day0 timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  month0 timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  used_day int; used_month int;
  cap_month numeric;
begin
  perform pg_advisory_xact_lock(hashtext('mentor_ai_budget'));
  if p_kind is null or p_kind not in ('TEXT', 'IMAGE', 'SEARCH') or p_http is null or p_http not in ('COUNT', 'GENERATE', 'SEARCH')
    or (p_kind = 'SEARCH') <> (p_http = 'SEARCH') or (p_http = 'SEARCH') <> (p_provider = 'brave')
    or (p_http <> 'SEARCH' and p_provider is distinct from 'openai') or p_unit is distinct from 'BETA-' || p_kind || '#1'
    or p_reserved is null or p_reserved < 0 or p_need_usd is null or p_need_usd < p_reserved
    or p_limits is null or (p_limits->p_kind->>'day') is null or (p_limits->p_kind->>'month') is null
    or (p_limits->>'account_month_usd') is null or (p_limits->>'month_usd') is null then return 'INVALID'; end if;
  if exists (select 1 from public.mentor_ai_requests where id = p_id) then return 'DUPLICATE'; end if;

  -- The worker: this account's turn, still PENDING, with this attempt token and a live lease. A worker whose turn was taken
  -- over by a newer attempt (new token) or whose lease ran out is refused before any HTTP.
  select * into t from public.mentor_turns where id = p_turn and owner_id = p_owner;
  if not found then return 'OWNER'; end if;
  if t.status <> 'PENDING' or t.attempt_token is distinct from p_attempt_token or t.lease_expires_at is null or t.lease_expires_at <= now() then
    return 'STALE_ATTEMPT'; end if;

  st := public.mentor_beta_state(p_owner);
  if not (st->>'enabled')::boolean then return 'DISABLED'; end if;
  if not (st->>'member')::boolean then return 'MEMBER'; end if;
  if st->>'consented_at' is null then return 'CONSENT'; end if;
  if st->>'ceiling_usd' is null then return 'CEILING_UNSET'; end if;
  cap_month := least((st->>'ceiling_usd')::numeric, (p_limits->>'month_usd')::numeric);
  if (st->>'month_spend')::numeric + p_need_usd > cap_month then return 'CEILING'; end if;
  if (st->>'account_month_usd')::numeric + p_need_usd > (p_limits->>'account_month_usd')::numeric then return 'ACCOUNT_COST'; end if;

  select * into act from public.mentor_beta_actions where turn_id = p_turn and kind = p_kind;
  if found and act.user_id <> p_owner then return 'OWNER'; end if;
  -- An action already consumed (a paid reservation recorded) continues without new quota, in its own day and month.
  -- A new action, or one not consumed yet, takes its place now: its place may have been released while its lease was
  -- dead and taken by another action, so the quota is checked again, in today's window, without counting itself.
  if not found or not exists (select 1 from public.mentor_ai_requests r where r.action_id = act.id and r.http in ('GENERATE', 'SEARCH')) then
    -- consumed actions of this kind, plus pending ones whose turn still holds a live lease (in flight)
    select count(*) filter (where a.claimed_at >= day0), count(*) into used_day, used_month
      from public.mentor_beta_actions a left join public.mentor_turns x on x.id = a.turn_id
     where a.user_id = p_owner and a.kind = p_kind and a.claimed_at >= month0 and a.id is distinct from act.id
       and (exists (select 1 from public.mentor_ai_requests r where r.action_id = a.id and r.http in ('GENERATE', 'SEARCH'))
            or (x.status = 'PENDING' and x.lease_expires_at > now()));
    if used_day + 1 > (p_limits->p_kind->>'day')::int then return 'QUOTA_DAY'; end if;
    if used_month + 1 > (p_limits->p_kind->>'month')::int then return 'QUOTA_MONTH'; end if;
    if act.id is null then
      insert into public.mentor_beta_actions (turn_id, user_id, kind) values (p_turn, p_owner, p_kind) returning * into act;
    else
      update public.mentor_beta_actions set claimed_at = now() where id = act.id returning * into act;
    end if;
  end if;

  insert into public.mentor_ai_requests (id, http, unit, run_id, runner, model, reserved_usd, detail, owner_id, provider, action_id)
    values (p_id, p_http, p_unit, t.conversation_id::text, 'beta', p_model, p_reserved, coalesce(p_detail, '{}'::jsonb), p_owner, p_provider, act.id);
  return 'OK';
end $$;

-- Consent of one active member, for this account only.
create or replace function public.mentor_beta_consent(p_owner uuid) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.mentor_beta_accounts where user_id = p_owner and status = 'active') then return 'MEMBER'; end if;
  insert into public.mentor_beta_consents (user_id) values (p_owner) on conflict (user_id) do nothing;
  return 'OK';
end $$;

-- Reviewed admin step: one verified account, at most 7 active.
create or replace function public.mentor_beta_add_account(p_user uuid, p_note text) returns text
language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('mentor_beta_accounts'));
  if not exists (select 1 from auth.users where id = p_user and email_confirmed_at is not null) then return 'NOT_VERIFIED'; end if;
  if exists (select 1 from public.mentor_beta_accounts where user_id = p_user) then return 'EXISTS'; end if;
  if (select count(*) from public.mentor_beta_accounts where status = 'active') >= 7 then return 'FULL'; end if;
  insert into public.mentor_beta_accounts (user_id, note) values (p_user, coalesce(p_note, ''));
  return 'OK';
end $$;

revoke execute on function public.mentor_month_spend(), public.mentor_beta_state(uuid), public.mentor_beta_consent(uuid),
  public.mentor_beta_add_account(uuid, text),
  public.mentor_beta_reserve(uuid, uuid, uuid, text, uuid, text, text, text, text, numeric, numeric, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.mentor_month_spend(), public.mentor_beta_state(uuid), public.mentor_beta_consent(uuid),
  public.mentor_beta_reserve(uuid, uuid, uuid, text, uuid, text, text, text, text, numeric, numeric, jsonb, jsonb)
  to service_role;
