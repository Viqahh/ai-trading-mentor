-- Gate 4 prep (D-97): Supabase's default privileges left service_role with ALL on the four beta tables
-- (20261108000001 only revoked public, anon, authenticated). The app reaches them only through the security-invoker RPCs;
-- service_role keeps exactly what those need. Accounts and the ceiling stay admin SQL (postgres, the owner).
revoke all on public.mentor_spend_ceiling, public.mentor_beta_accounts, public.mentor_beta_consents, public.mentor_beta_actions
  from service_role;
grant select on public.mentor_spend_ceiling, public.mentor_beta_accounts, public.mentor_beta_consents, public.mentor_beta_actions
  to service_role;
grant insert on public.mentor_beta_consents, public.mentor_beta_actions to service_role; -- mentor_beta_consent, mentor_beta_reserve
grant update (claimed_at) on public.mentor_beta_actions to service_role; -- mentor_beta_reserve: an unconsumed action takes its place again
