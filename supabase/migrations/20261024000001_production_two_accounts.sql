-- D-85 (owner decision 24 October 2026): owner + supervisor share the existing Production scope and its whole ledger
-- (USD5 / 250 HTTP / 125 generation, activation, expiry, kill switch, earlier usage included). The smoke sub-cap
-- (40/60/80 HTTP, USD1) is retired; no amendment to 86 HTTP/USD1.20. Additive: no ledger row, activation or expiry changes.
-- Rollout-compatible (review of 726c9a0): the deployment built before this change (572d93d) keeps working against this
-- schema during rollout and after a rollback — its reserve signature stays as a wrapper over the same total-only policy,
-- and state still carries `phase`, reported as 'owner' so that client no longer applies the retired smoke sub-cap.
-- Re-runnable (if not exists / create or replace) so an environment that saw an earlier draft converges.

-- Members besides production_owner_id, by verified Auth UUID. The app checks the same list from server env; a mismatch
-- between the two denies (both must name an account).
alter table public.mentor_ai_scopes add column if not exists production_member_ids uuid[] not null default '{}';

-- Consent is per account: the owner's earlier consent is the owner's own record and is not inherited by anyone else.
create table if not exists public.mentor_production_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  consented_at timestamptz not null default now()
);
alter table public.mentor_production_consents enable row level security;
revoke all on table public.mentor_production_consents from public, anon, authenticated;
grant select, insert on table public.mentor_production_consents to service_role;
insert into public.mentor_production_consents (user_id, consented_at)
  select production_owner_id, consented_at from public.mentor_ai_scopes
  where prefix = 'OWNER-PRODUCTION' and production_owner_id is not null and consented_at is not null
  on conflict (user_id) do nothing;

-- Totals cover every OWNER-PRODUCTION request of every member (unchanged); access and consent are per caller.
create or replace function public.mentor_production_state(p_owner uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'enabled', s.enabled and s.production_activated_at <= now() and s.production_expires_at > now()
      and s.production_expires_at <= s.production_activated_at + interval '14 days',
    'consented_at', (select c.consented_at from public.mentor_production_consents c where c.user_id = p_owner),
    'expires_at', s.production_expires_at,
    -- compatibility for the pre-D-85 client: it requires phase in (smoke, owner) and applies its smoke sub-cap only for
    -- 'smoke'; 'owner' means "totals only", which is now the single policy (production_phase is no longer read)
    'phase', 'owner',
    'max_http', least(s.scope_http, 250), 'max_generations', least(s.scope_generations, 125), 'max_usd', least(s.max_usd, 5),
    'http', count(r.id), 'generations', count(r.id) filter (where r.http = 'GENERATE'),
    'committed', coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0)
  ) from public.mentor_ai_scopes s
    left join public.mentor_ai_requests r on r.unit like 'OWNER-PRODUCTION-%'
    left join public.mentor_ai_usage u on u.request_id = r.id
  where s.prefix = 'OWNER-PRODUCTION' and s.max_usd is not null
    and (s.production_owner_id = p_owner or p_owner = any (s.production_member_ids))
  group by s.prefix;
$$;

-- One reservation policy: totals only.
create or replace function public.mentor_production_reserve(p_owner uuid, p_id uuid, p_http text, p_unit text,
  p_run_id uuid, p_model text, p_reserved numeric, p_need_requests int, p_need_usd numeric,
  p_max_requests int, p_max_generations int, p_max_cost numeric, p_detail jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare st jsonb;
begin
  -- Same lock as every other AI ledger writer: parallel accounts/conversations/functions cannot exceed the shared total.
  perform pg_advisory_xact_lock(hashtext('mentor_ai_budget'));
  if p_http is null or p_http not in ('COUNT', 'GENERATE') or p_need_requests is null or p_need_requests not in (1, 2)
    or p_reserved is null or p_reserved < 0 or p_reserved > 5 or p_need_usd is null or p_need_usd < p_reserved or p_need_usd > 5
    or p_max_requests is null or p_max_requests not between 1 and 250
    or p_max_generations is null or p_max_generations not between 1 and 125
    or p_max_cost is null or p_max_cost <= 0 or p_max_cost > 5 then return 'INVALID'; end if;
  if exists (select 1 from public.mentor_ai_requests where id = p_id) then return 'DUPLICATE'; end if;
  if not exists (select 1 from public.mentor_conversations where id = p_run_id and owner_id = p_owner) then return 'OWNER'; end if;
  st := public.mentor_production_state(p_owner);
  if st is null then return 'MEMBER'; end if;
  if not coalesce((st->>'enabled')::boolean, false) then return 'DISABLED'; end if;
  if st->>'consented_at' is null then return 'CONSENT'; end if;
  if p_unit is null or p_unit not in ('OWNER-PRODUCTION-TEXT#1', 'OWNER-PRODUCTION-CHART#1',
    'OWNER-PRODUCTION-IMAGE#1', 'OWNER-PRODUCTION-CONFIRM#1') then return 'UNIT'; end if;
  if (st->>'http')::int + p_need_requests > least(p_max_requests, (st->>'max_http')::int) then return 'REQUESTS'; end if;
  if (st->>'committed')::numeric + p_need_usd > least(p_max_cost, (st->>'max_usd')::numeric) then return 'COST'; end if;
  if (st->>'generations')::int + (case when p_http = 'GENERATE' or p_need_requests = 2 then 1 else 0 end)
    > least(p_max_generations, (st->>'max_generations')::int) then return 'GENERATIONS'; end if;
  insert into public.mentor_ai_requests (id, http, unit, run_id, runner, model, reserved_usd, detail)
    values (p_id, p_http, p_unit, p_run_id::text, 'production', p_model, p_reserved, coalesce(p_detail, '{}'::jsonb));
  return 'OK';
end $$;

-- Pre-D-85 client signature (572d93d): same call shape, delegated to the total-only policy above. p_phase and the smoke
-- limits are accepted and ignored, so neither a rollout nor a rollback revives the retired sub-cap; membership, consent,
-- activation/expiry/kill switch, totals, duplicate ids and the advisory lock all come from the delegate.
create or replace function public.mentor_production_reserve(p_owner uuid, p_id uuid, p_http text, p_unit text,
  p_run_id uuid, p_phase text, p_model text, p_reserved numeric, p_need_requests int, p_need_usd numeric,
  p_max_requests int, p_max_generations int, p_max_cost numeric, p_smoke_requests int, p_smoke_cost numeric, p_detail jsonb)
returns text language sql security invoker set search_path = '' as $$
  select public.mentor_production_reserve(p_owner, p_id, p_http, p_unit, p_run_id, p_model, p_reserved, p_need_requests,
    p_need_usd, p_max_requests, p_max_generations, p_max_cost, p_detail);
$$;

-- Consent of one member: only a member of an enabled scope; never on behalf of another account.
create or replace function public.mentor_production_consent(p_owner uuid) returns text
language plpgsql security invoker set search_path = '' as $$
declare st jsonb;
begin
  st := public.mentor_production_state(p_owner);
  if st is null then return 'MEMBER'; end if;
  if not coalesce((st->>'enabled')::boolean, false) then return 'DISABLED'; end if;
  insert into public.mentor_production_consents (user_id) values (p_owner) on conflict (user_id) do nothing;
  return 'OK';
end $$;

-- Overloaded name: every signature is listed explicitly (a bare name is ambiguous with two overloads).
revoke execute on function public.mentor_production_state(uuid), public.mentor_production_consent(uuid),
  public.mentor_production_reserve(uuid, uuid, text, text, uuid, text, numeric, int, numeric, int, int, numeric, jsonb),
  public.mentor_production_reserve(uuid, uuid, text, text, uuid, text, text, numeric, int, numeric, int, int, numeric, int, numeric, jsonb)
  from public, anon, authenticated;
grant execute on function public.mentor_production_state(uuid), public.mentor_production_consent(uuid),
  public.mentor_production_reserve(uuid, uuid, text, text, uuid, text, numeric, int, numeric, int, int, numeric, jsonb),
  public.mentor_production_reserve(uuid, uuid, text, text, uuid, text, text, numeric, int, numeric, int, int, numeric, int, numeric, jsonb)
  to service_role;
