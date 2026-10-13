-- D-61 hosted preview: durable, append-only AI request/usage ledger in Postgres with atomic reservation, so the
-- request/USD caps hold across concurrent functions, cold starts and redeploys (the file ledger cannot on serverless).
-- Rows mirror evals/openai-usage.jsonl (same ids); historical lines are imported idempotently. Server (service_role) only.

create table public.mentor_ai_requests (
  id uuid primary key,
  at timestamptz not null default now(),
  http text not null check (http in ('COUNT', 'GENERATE')),
  unit text not null,
  run_id text not null,
  runner text not null,
  model text not null,
  reserved_usd numeric not null check (reserved_usd >= 0),
  detail jsonb not null default '{}'::jsonb,
  imported boolean not null default false
);
create index mentor_ai_requests_unit on public.mentor_ai_requests (unit, at);

create table public.mentor_ai_usage (
  request_id uuid primary key references public.mentor_ai_requests (id),
  at timestamptz not null default now(),
  outcome text not null,
  cost_usd numeric check (cost_usd is null or cost_usd >= 0), -- null = unknown: the reservation stays committed
  detail jsonb not null default '{}'::jsonb,
  imported boolean not null default false
);

-- One row per live scope (unit prefix). enabled = kill switch; limits per scope and per flow (HTTP incl. COUNT).
create table public.mentor_ai_scopes (
  prefix text primary key,
  enabled boolean not null default false,
  scope_http int not null check (scope_http > 0),
  scope_generations int not null check (scope_generations > 0),
  flow_http jsonb not null
);

alter table public.mentor_ai_requests enable row level security;
alter table public.mentor_ai_usage enable row level security;
alter table public.mentor_ai_scopes enable row level security;
revoke all on public.mentor_ai_requests, public.mentor_ai_usage, public.mentor_ai_scopes from public, anon, authenticated;

-- Reads the state a permit checks before claim (no lock; the reservation below re-checks under the lock).
create function public.mentor_ai_state(p_prefix text, p_unit text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'requests', (select count(*) from public.mentor_ai_requests),
    'committed', (select coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0) from public.mentor_ai_requests r left join public.mentor_ai_usage u on u.request_id = r.id),
    'scope_http', (select count(*) from public.mentor_ai_requests where unit like p_prefix || '-%'),
    'unit_http', (select count(*) from public.mentor_ai_requests where unit = p_unit),
    'scope_generations', (select count(*) from public.mentor_ai_requests where unit like p_prefix || '-%' and http = 'GENERATE'),
    'bound', (select run_id from public.mentor_ai_requests where unit like p_prefix || '-%' order by at, id limit 1),
    'enabled', coalesce((select enabled from public.mentor_ai_scopes where prefix = p_prefix), false));
$$;

-- Atomic reservation: one transaction-scoped lock serializes all reservations; the request row is written only when
-- every limit holds, before the HTTP call. Outcome OK or the refusal reason; a refusal writes nothing.
create function public.mentor_ai_reserve(p_id uuid, p_http text, p_unit text, p_prefix text, p_run_id text, p_runner text, p_model text,
  p_reserved numeric, p_need_requests int, p_need_usd numeric, p_max_requests int, p_max_cost numeric, p_detail jsonb)
returns text language plpgsql as $$
declare
  s public.mentor_ai_scopes;
  st jsonb;
  flow_cap int;
begin
  perform pg_advisory_xact_lock(hashtext('mentor_ai_budget'));
  if exists (select 1 from public.mentor_ai_requests where id = p_id) then return 'DUPLICATE'; end if;
  select * into s from public.mentor_ai_scopes where prefix = p_prefix;
  if not found or not s.enabled then return 'DISABLED'; end if;
  if p_unit not like p_prefix || '-%' then return 'UNIT'; end if;
  st := public.mentor_ai_state(p_prefix, p_unit);
  if (st->>'requests')::int + p_need_requests > p_max_requests then return 'REQUESTS'; end if;
  if (st->>'committed')::numeric + p_need_usd > p_max_cost then return 'COST'; end if;
  if st->>'bound' is not null and st->>'bound' <> p_run_id then return 'BOUND'; end if;
  if (st->>'scope_http')::int + 1 > s.scope_http then return 'SCOPE'; end if;
  flow_cap := (s.flow_http ->> split_part(substr(p_unit, length(p_prefix) + 2), '#', 1))::int;
  if flow_cap is null or (st->>'unit_http')::int + 1 > flow_cap then return 'FLOW'; end if;
  if p_http = 'GENERATE' and (st->>'scope_generations')::int + 1 > s.scope_generations then return 'SCOPE'; end if;
  insert into public.mentor_ai_requests (id, http, unit, run_id, runner, model, reserved_usd, detail)
  values (p_id, p_http, p_unit, p_run_id, p_runner, p_model, p_reserved, coalesce(p_detail, '{}'::jsonb));
  return 'OK';
end $$;

-- Usage after the HTTP call; append-only (a second write for the same request is ignored).
create function public.mentor_ai_record_usage(p_id uuid, p_outcome text, p_cost numeric, p_detail jsonb) returns void language sql as $$
  insert into public.mentor_ai_usage (request_id, outcome, cost_usd, detail) values (p_id, p_outcome, p_cost, coalesce(p_detail, '{}'::jsonb))
  on conflict (request_id) do nothing;
$$;

-- Idempotent import of historical ledger lines with their original ids (never counted twice).
create function public.mentor_ai_import(p_requests jsonb, p_usage jsonb) returns jsonb language plpgsql as $$
declare
  nr int;
  nu int;
begin
  perform pg_advisory_xact_lock(hashtext('mentor_ai_budget'));
  insert into public.mentor_ai_requests (id, at, http, unit, run_id, runner, model, reserved_usd, detail, imported)
  select (x->>'id')::uuid, coalesce((x->>'at')::timestamptz, now()), coalesce(x->>'http', 'GENERATE'), coalesce(x->>'unit', ''), coalesce(x->>'run_id', ''), coalesce(x->>'runner', ''),
    coalesce(x->>'model', ''), coalesce((x->>'reserved_usd')::numeric, 0), x, true
  from jsonb_array_elements(p_requests) x
  on conflict (id) do nothing;
  get diagnostics nr = row_count;
  insert into public.mentor_ai_usage (request_id, at, outcome, cost_usd, detail, imported)
  select (x->>'id')::uuid, coalesce((x->>'at')::timestamptz, now()), coalesce(x->>'outcome', 'UNKNOWN'), (x->>'cost_usd')::numeric, x, true
  from jsonb_array_elements(p_usage) x
  on conflict (request_id) do nothing;
  get diagnostics nu = row_count;
  return jsonb_build_object('requests_inserted', nr, 'usage_inserted', nu);
end $$;

revoke execute on function public.mentor_ai_state, public.mentor_ai_reserve, public.mentor_ai_record_usage, public.mentor_ai_import from public, anon, authenticated;
grant execute on function public.mentor_ai_state, public.mentor_ai_reserve, public.mentor_ai_record_usage, public.mentor_ai_import to service_role;
grant select, insert on public.mentor_ai_requests, public.mentor_ai_usage to service_role;
grant select, insert, update on public.mentor_ai_scopes to service_role;
