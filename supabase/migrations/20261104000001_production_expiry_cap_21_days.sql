-- D-95 (owner decision 4 November 2026): the Production period may reach 21 days from activation instead of 14. Only the
-- interval in mentor_production_state changes. No expiry, activation, budget, ledger, membership, consent or switch row is
-- touched here, and nothing extends by itself: production_expires_at stays a separate, explicit owner decision.
create or replace function public.mentor_production_state(p_owner uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'enabled', s.enabled and s.production_activated_at <= now() and s.production_expires_at > now()
      and s.production_expires_at <= s.production_activated_at + interval '21 days',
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
