-- D-61 / TA5 standalone pilot: one scope per invited tester (prefix PILOT-Tn), each with its own committed-USD cap
-- (atomic, in the same locked reservation as the HTTP caps) and the tester's consent time. Additive; existing rows keep
-- max_usd null (no per-scope USD cap) and the global approval cap still applies to everyone.
alter table public.mentor_ai_scopes
  add column max_usd numeric check (max_usd is null or max_usd > 0),
  add column consented_at timestamptz;

-- Same state as before, plus this scope's committed USD.
create or replace function public.mentor_ai_state(p_prefix text, p_unit text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'requests', (select count(*) from public.mentor_ai_requests),
    'committed', (select coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0) from public.mentor_ai_requests r left join public.mentor_ai_usage u on u.request_id = r.id),
    'scope_committed', (select coalesce(sum(coalesce(u.cost_usd, r.reserved_usd)), 0) from public.mentor_ai_requests r left join public.mentor_ai_usage u on u.request_id = r.id
      where r.unit like p_prefix || '-%'),
    'scope_http', (select count(*) from public.mentor_ai_requests where unit like p_prefix || '-%'),
    'unit_http', (select count(*) from public.mentor_ai_requests where unit = p_unit),
    'scope_generations', (select count(*) from public.mentor_ai_requests where unit like p_prefix || '-%' and http = 'GENERATE'),
    'bound', (select run_id from public.mentor_ai_requests where unit like p_prefix || '-%' order by at, id limit 1),
    'enabled', coalesce((select enabled from public.mentor_ai_scopes where prefix = p_prefix), false));
$$;

-- Same reservation as before, plus the scope's USD cap (refusal 'SCOPE_COST'); a refusal writes nothing.
create or replace function public.mentor_ai_reserve(p_id uuid, p_http text, p_unit text, p_prefix text, p_run_id text, p_runner text, p_model text,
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
  if s.max_usd is not null and (st->>'scope_committed')::numeric + p_need_usd > s.max_usd then return 'SCOPE_COST'; end if;
  if st->>'bound' is not null and st->>'bound' <> p_run_id then return 'BOUND'; end if;
  if (st->>'scope_http')::int + 1 > s.scope_http then return 'SCOPE'; end if;
  flow_cap := (s.flow_http ->> split_part(substr(p_unit, length(p_prefix) + 2), '#', 1))::int;
  if flow_cap is null or (st->>'unit_http')::int + 1 > flow_cap then return 'FLOW'; end if;
  if p_http = 'GENERATE' and (st->>'scope_generations')::int + 1 > s.scope_generations then return 'SCOPE'; end if;
  insert into public.mentor_ai_requests (id, http, unit, run_id, runner, model, reserved_usd, detail)
  values (p_id, p_http, p_unit, p_run_id, p_runner, p_model, p_reserved, coalesce(p_detail, '{}'::jsonb));
  return 'OK';
end $$;

revoke execute on function public.mentor_ai_state, public.mentor_ai_reserve from public, anon, authenticated;
grant execute on function public.mentor_ai_state, public.mentor_ai_reserve to service_role;

-- Retention baseline (SECURITY-AND-OPERATIONS): drafts 24 h, sent images 30 days, by the existing idempotent function.
-- Hourly; it skips images of an active turn. Only where pg_cron exists (Supabase local/cloud; not the PGlite unit DB).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    execute $q$select cron.schedule('mentor-expire-attachments', '17 * * * *', 'select public.mentor_expire_attachments()')$q$;
  end if;
end $$;
