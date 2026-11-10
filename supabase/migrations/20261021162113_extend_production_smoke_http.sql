-- Owner approved 21 October 2026: smoke HTTP 40 -> 60 within the existing aggregate.
-- Only the per-smoke HTTP ceiling changes; USD1 smoke, USD5/250/125 total and all scope data stay unchanged.
create or replace function public.mentor_production_reserve(p_owner uuid, p_id uuid, p_http text, p_unit text,
  p_run_id uuid, p_phase text, p_model text, p_reserved numeric, p_need_requests int, p_need_usd numeric,
  p_max_requests int, p_max_generations int, p_max_cost numeric, p_smoke_requests int, p_smoke_cost numeric, p_detail jsonb)
returns text language plpgsql security invoker set search_path = '' as $$
declare st jsonb;
begin
  -- Same lock as every other AI ledger writer; the total includes all conversations/functions/restarts.
  perform pg_advisory_xact_lock(hashtext('mentor_ai_budget'));
  if p_http is null or p_http not in ('COUNT', 'GENERATE') or p_need_requests is null or p_need_requests not in (1, 2)
    or p_reserved is null or p_reserved < 0 or p_reserved > 5 or p_need_usd is null or p_need_usd < p_reserved or p_need_usd > 5
    or p_max_requests is null or p_max_requests not between 1 and 250
    or p_max_generations is null or p_max_generations not between 1 and 125
    or p_max_cost is null or p_max_cost <= 0 or p_max_cost > 5
    or p_smoke_requests is null or p_smoke_requests not between 1 and 60
    or p_smoke_cost is null or p_smoke_cost <= 0 or p_smoke_cost > 1 then return 'INVALID'; end if;
  if exists (select 1 from public.mentor_ai_requests where id = p_id) then return 'DUPLICATE'; end if;
  if not exists (select 1 from public.mentor_conversations where id = p_run_id and owner_id = p_owner) then return 'OWNER'; end if;
  st := public.mentor_production_state(p_owner);
  if st is null or not coalesce((st->>'enabled')::boolean, false) then return 'DISABLED'; end if;
  if st->>'consented_at' is null then return 'CONSENT'; end if;
  if p_phase is null or p_phase not in ('smoke', 'owner') or st->>'phase' is distinct from p_phase then return 'PHASE'; end if;
  if p_unit is null or p_unit not in ('OWNER-PRODUCTION-TEXT#1', 'OWNER-PRODUCTION-CHART#1',
    'OWNER-PRODUCTION-IMAGE#1', 'OWNER-PRODUCTION-CONFIRM#1') then return 'UNIT'; end if;
  if (st->>'http')::int + p_need_requests > least(p_max_requests, (st->>'max_http')::int) then return 'REQUESTS'; end if;
  if (st->>'committed')::numeric + p_need_usd > least(p_max_cost, (st->>'max_usd')::numeric) then return 'COST'; end if;
  if (st->>'generations')::int + (case when p_http = 'GENERATE' or p_need_requests = 2 then 1 else 0 end)
    > least(p_max_generations, (st->>'max_generations')::int) then return 'GENERATIONS'; end if;
  if p_phase = 'smoke' and ((st->>'smoke_http')::int + p_need_requests > p_smoke_requests
    or (st->>'smoke_committed')::numeric + p_need_usd > p_smoke_cost) then return 'SMOKE'; end if;
  insert into public.mentor_ai_requests (id, http, unit, run_id, runner, model, reserved_usd, detail)
    values (p_id, p_http, p_unit, p_run_id::text, case when p_phase = 'smoke' then 'production-smoke' else 'production' end,
      p_model, p_reserved, coalesce(p_detail, '{}'::jsonb));
  return 'OK';
end $$;
